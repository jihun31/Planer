import { getDocFromCache } from 'firebase/firestore';

// 타이머 기록을 저장한다. 약속은 서버가 받아야 끝나므로 오프라인에서는 연결될 때까지 끝나지 않는다.
// onQueued: 기록이 이 기기에 보관된 것을 확인하면 부른다. Firestore는 작업을 차례로 처리하므로 이 읽기는 쓰기를 기기에 넣은 뒤에 끝난다.
// 읽기가 실패하면 서버가 답할 때까지 잠시 뒤에 다시 읽는다(한 번 실패했다고 '저장 중'에 갇히지 않게).
export function commitTimer(batch, ref, onQueued) {
  let settled = false;
  const sent = batch.commit().finally(() => { settled = true; });
  const look = () => {
    if (!settled) getDocFromCache(ref).then(snap => { if (snap.metadata.hasPendingWrites) onQueued(); }, () => setTimeout(look, 4000));
  };
  if (onQueued) look();
  return sent;
}
