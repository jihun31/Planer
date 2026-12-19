import { collection, doc, getDocs, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { normalizeSeasonBoard } from './seasonModel.mjs';

export function subscribeSeasonBoard(uid, onNext, onError) {
  if (!uid) return () => {};
  return onSnapshot(
    doc(db, 'seasonBoards', uid),
    snap => onNext(snap.exists() ? normalizeSeasonBoard(snap.data()) : normalizeSeasonBoard(null)),
    onError,
  );
}

// 지난 시즌 결산을 최근 것부터 읽는다.
export async function fetchSeasonHistory(uid) {
  const snap = await getDocs(collection(db, 'seasonBoards', uid, 'history'));
  return snap.docs.map(d => d.data()).sort((a, b) => b.number - a.number);
}

// closedSeason을 주면 지난 시즌 기록도 함께 저장한다. 하나라도 실패하면 둘 다 저장되지 않는다.
// 기록을 보드 문서에 넣지 않는 이유: 옛 버전 앱이 보드 문서를 통째로 덮어써서 지울 수 있다.
export async function saveSeasonBoard(uid, board, closedSeason = null) {
  if (!uid) return;
  const clean = normalizeSeasonBoard(board);
  const batch = writeBatch(db);
  batch.set(doc(db, 'seasonBoards', uid), {
    season: clean.season,
    stats: clean.stats.slice(0, 30),
    skillBook: clean.skillBook,
    seasonPromotions: clean.seasonPromotions,
    activeQuests: clean.activeQuests.slice(0, 60),
    completedQuests: clean.completedQuests.slice(0, 100),
    vault: clean.vault.slice(0, 100),
    sharedQuestIds: clean.sharedQuestIds.slice(0, 30),
    updatedAt: serverTimestamp(),
  });
  if (closedSeason) {
    batch.set(doc(db, 'seasonBoards', uid, 'history', String(closedSeason.number)), { ...closedSeason, savedAt: serverTimestamp() });
  }
  await batch.commit();
}
