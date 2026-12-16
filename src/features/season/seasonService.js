import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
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

export async function saveSeasonBoard(uid, board) {
  if (!uid) return;
  const clean = normalizeSeasonBoard(board);
  await setDoc(doc(db, 'seasonBoards', uid), {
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
}
