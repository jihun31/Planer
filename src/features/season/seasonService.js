import { collection, doc, getDocFromCache, getDocs, onSnapshot, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { normalizeSeasonBoard, sameData } from './seasonModel.mjs';

// 서버가 이만큼 답하지 않으면 오프라인으로 본다.
const READ_TIMEOUT_MS = 5000;
// 나중에 다시 보내면 되는 오류. Firestore가 batch를 버리지 않고 다시 보내는 코드와 같고,
// 끊긴 채 로그인 토큰을 갱신하다 실패하면 auth 쪽 오류로 온다.
const RETRY_LATER = new Set(['cancelled', 'unknown', 'deadline-exceeded', 'resource-exhausted', 'internal', 'unavailable', 'unauthenticated',
  'auth/network-request-failed']);

const boardRef = uid => doc(db, 'seasonBoards', uid);

export function subscribeSeasonBoard(uid, onNext, onError) {
  if (!uid) return () => {};
  let latest = 0;
  // 캐시에 없던 보드가 서버에도 없다고 확인되는 것은 metadata만 바뀌는 일이라 includeMetadataChanges가 필요하다.
  return onSnapshot(boardRef(uid), { includeMetadataChanges: true }, snap => {
    const order = ++latest;
    if (snap.exists() || !snap.metadata.fromCache) {
      onNext(normalizeSeasonBoard(snap.data()));
      return;
    }
    // 오프라인에서 "없음"은 정말 없거나 이 기기가 아직 못 받은 것이다. 서버가 없다고 알려 준 적이 있을 때만 빈 보드로 본다.
    getDocFromCache(boardRef(uid)).then(() => { if (order === latest) onNext(normalizeSeasonBoard(null)); }, () => {});
  }, onError);
}

// 지난 시즌 결산을 최근 것부터 읽는다.
export async function fetchSeasonHistory(uid) {
  const snap = await getDocs(collection(db, 'seasonBoards', uid, 'history'));
  return snap.docs.map(d => d.data()).sort((a, b) => b.number - a.number);
}

function boardFields(board) {
  const clean = normalizeSeasonBoard(board);
  return {
    season: clean.season,
    stats: clean.stats.slice(0, 30),
    skillBook: clean.skillBook,
    seasonPromotions: clean.seasonPromotions,
    activeQuests: clean.activeQuests.slice(0, 60),
    completedQuests: clean.completedQuests.slice(0, 100),
    vault: clean.vault.slice(0, 100),
    sharedQuestIds: clean.sharedQuestIds.slice(0, 30),
  };
}

// 바꾼 뒤 저장할 필드. 바뀐 것이 없으면 null.
function changedFields(prev, change) {
  const next = change(prev);
  if (!next) return null;
  const fields = boardFields(next);
  return sameData(fields, boardFields(prev)) ? null : fields;
}

// closedSeason이 있으면 지난 시즌 기록도 함께 저장한다. 하나라도 실패하면 둘 다 저장되지 않는다.
// 기록을 보드 문서에 넣지 않는 이유: 옛 버전 앱이 보드 문서를 통째로 덮어써서 지울 수 있다.
function writeClosedSeason(writer, uid, closedSeason) {
  if (!closedSeason) return;
  writer.set(doc(db, 'seasonBoards', uid, 'history', String(closedSeason.number)), { ...closedSeason, savedAt: serverTimestamp() });
}

async function readLatest(transaction, ref) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject({ code: 'unavailable' }), READ_TIMEOUT_MS); });
  try {
    return await Promise.race([transaction.get(ref), timeout]);
  } catch (err) {
    // FirebaseError를 그대로 던지면 Firestore가 여러 번 더 시도하느라 오프라인 저장이 늦어진다.
    throw RETRY_LATER.has(err.code) ? Object.assign(new Error('season-board-unreachable'), { code: err.code }) : err;
  } finally {
    clearTimeout(timer);
  }
}

function saveOnServer(uid, change, toClosedSeason) {
  let written = null;
  return runTransaction(db, async transaction => {
    const ref = boardRef(uid);
    const prev = normalizeSeasonBoard((await readLatest(transaction, ref)).data());
    // 앞 시도가 저장됐는데 응답만 끊긴 경우. 다시 적용하면 XP나 퀘스트가 두 번 들어간다.
    if (written && sameData(boardFields(prev), written)) return prev;
    const fields = changedFields(prev, change);
    if (!fields) return prev;
    written = fields;
    transaction.set(ref, { ...fields, updatedAt: serverTimestamp() });
    writeClosedSeason(transaction, uid, toClosedSeason?.(prev));
    return fields;
  });
}

// 트랜잭션은 오프라인에서 실패하므로, 기기에 보관됐다가 연결되면 전송되는 batch로 저장한다(앱을 꺼도 남는다).
// 전송될 때 서버의 최신 보드를 다시 볼 수 없어서, 다른 기기의 변경을 덜 덮도록 바뀐 필드만 보낸다.
function saveOnDevice(uid, change, toClosedSeason, shown, cached) {
  const fields = changedFields(shown, change);
  if (!fields) return { board: shown };
  const batch = writeBatch(db);
  if (cached.exists()) {
    const stored = cached.data();
    const changed = Object.entries(fields).filter(([key, value]) => !sameData(value, stored[key]));
    batch.update(boardRef(uid), { ...Object.fromEntries(changed), updatedAt: serverTimestamp() });
  } else {
    batch.set(boardRef(uid), { ...fields, updatedAt: serverTimestamp() });
  }
  writeClosedSeason(batch, uid, toClosedSeason?.(shown));
  return { board: fields, sent: batch.commit() };
}

// change(최신 보드) → 바꾼 보드. 여러 번 불릴 수 있다. shown은 오프라인일 때 최신 보드 대신 쓸, 화면이 아는 마지막 보드다.
// 돌려주는 sent는 기기에만 저장했을 때 서버 전송이 끝나는(거절되면 실패하는) Promise다.
export async function saveSeasonBoard(uid, change, toClosedSeason, shown) {
  const cached = await getDocFromCache(boardRef(uid)).catch(() => null);
  // 아직 전송하지 못한 변경이 있으면 서버의 보드가 더 옛것이다. 그때는 같은 줄(batch)에 세워 순서를 지킨다.
  const canAskServer = globalThis.navigator?.onLine !== false && !cached?.metadata.hasPendingWrites;
  if (canAskServer || !cached) {
    try {
      return { board: await saveOnServer(uid, change, toClosedSeason) };
    } catch (err) {
      if (!cached || !RETRY_LATER.has(err.code)) throw err;
    }
  }
  return saveOnDevice(uid, change, toClosedSeason, shown, cached);
}
