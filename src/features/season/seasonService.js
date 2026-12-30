import { collection, doc, getDocs, onSnapshot, runTransaction, serverTimestamp, waitForPendingWrites } from 'firebase/firestore';
import { auth, db } from '../../firebase/config';
import { normalizeSeasonBoard, sameData } from './seasonModel.mjs';

// 나중에 다시 하면 되는 오류. Firestore가 일시 오류로 보는 코드와, 여러 기기가 동시에 저장해 밀린 경우,
// 끊긴 채 로그인 토큰을 갱신하다 실패한 경우다.
const RETRY_LATER = new Set(['cancelled', 'unknown', 'deadline-exceeded', 'resource-exhausted', 'internal', 'unavailable', 'unauthenticated',
  'aborted', 'failed-precondition', 'auth/network-request-failed']);

const boardRef = uid => doc(db, 'seasonBoards', uid);

// 보드가 저장된 순서를 비교하는 문자열. 모든 저장이 updatedAt을 서버 시각으로 쓴다. 문서가 없으면 가장 앞선다.
const stampOf = snap => String(snap.data({ serverTimestamps: 'previous' })?.updatedAt?.valueOf() ?? '');

// onNext(보드, { stamp, connected }). 보드가 null이면 이 기기가 아직 모르는 것이다(없는 것이 아니다).
// connected는 서버와 맞춰진 보드라는 뜻이다. 끊기거나 다시 이어지는 것은 metadata만 바뀌는 일이라 includeMetadataChanges가 필요하다.
export function subscribeSeasonBoard(uid, onNext, onError) {
  if (!uid) return () => {};
  return onSnapshot(boardRef(uid), { includeMetadataChanges: true }, snap => {
    const { fromCache, hasPendingWrites } = snap.metadata;
    onNext(snap.exists() || !fromCache ? normalizeSeasonBoard(snap.data()) : null, { stamp: stampOf(snap), connected: !fromCache && !hasPendingWrites });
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

// 서버의 최신 보드에 change를 적용해 저장한다. 바뀐 것이 없으면 쓰지 않는다. applied가 false면 대상이 없어 적용하지 못한 것이다.
// toClosedSeason을 주면 지난 시즌 기록도 함께 저장한다(둘 다 저장되거나 둘 다 안 된다). 이미 있는 기록은 덮지 않는다.
// 기록을 보드 문서에 넣지 않는 이유: 옛 버전 앱이 보드 문서를 통째로 덮어써서 지울 수 있다.
// 할 일을 체크해서 만든 작업(taskId)은 할 일 저장이 서버에서 끝나기를 기다렸다가, 할 일도 그 상태일 때만 적용한다. 할 일이 거절되면 목표도 그대로다.
// 실패하면 오류에 retryLater(다시 하면 된다)와 maybeSaved(저장됐는데 응답만 못 받았을 수 있다)를 붙인다.
export async function saveSeasonBoard(uid, change, toClosedSeason) {
  const { taskId, done } = change.args ?? {};
  let maybeSaved = false;
  try {
    if (taskId) await waitForPendingWrites(db);
    return await runTransaction(db, async transaction => {
      // 읽기부터 안 되면 바로 끝낸다. FirebaseError를 그대로 던지면 Firestore가 여러 번 더 시도하느라 늦어진다.
      const read = ref => transaction.get(ref).catch(err => { throw Object.assign(new Error(err.message), { code: err.code }); });
      const snap = await read(boardRef(uid));
      const prev = normalizeSeasonBoard(snap.data());
      // 없는 할 일은 규칙이 읽기를 거절한다.
      const task = taskId && await read(doc(db, 'tasks', taskId)).catch(err => { if (err.code !== 'permission-denied') throw err; });
      const next = taskId && task?.data()?.completed !== done ? null : change(prev);
      const fields = next && boardFields(next);
      if (!fields || sameData(fields, boardFields(prev))) return { board: prev, stamp: stampOf(snap), applied: Boolean(next), taskGone: Boolean(taskId) && !task?.exists() };
      const closed = toClosedSeason?.(prev);
      const historyRef = closed && doc(db, 'seasonBoards', uid, 'history', String(closed.number));
      const recorded = historyRef && (await read(historyRef)).exists();
      maybeSaved = true;
      transaction.set(boardRef(uid), { ...fields, updatedAt: serverTimestamp() });
      if (historyRef && !recorded) transaction.set(historyRef, { ...closed, savedAt: serverTimestamp() });
      // 저장된 시각은 아직 모르지만, 방금 읽은 보드의 바로 다음이다. '!'는 숫자보다 앞서서 그 뒤의 어떤 보드보다도 앞선다.
      return { board: fields, stamp: `${stampOf(snap)}!`, applied: true };
    });
  } catch (err) {
    const signedOut = auth.currentUser === null;
    throw Object.assign(err, { retryLater: signedOut || RETRY_LATER.has(err.code), maybeSaved });
  }
}
