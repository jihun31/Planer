import { getDocFromCache } from 'firebase/firestore';

// 타이머 기록을 저장한다. 약속은 서버가 받아야 끝나므로 오프라인에서는 연결될 때까지 끝나지 않는다.
// onQueued: 기록이 이 기기에 보관된 것을 확인하면 부른다. Firestore는 작업을 차례로 처리하므로 이 읽기는 쓰기를 기기에 넣은 뒤에 끝난다.
export function commitTimer(batch, ref, onQueued) {
  const sent = batch.commit();
  if (onQueued) getDocFromCache(ref).then(snap => { if (snap.metadata.hasPendingWrites) onQueued(); }, () => {});
  return sent;
}
