import { useEffect, useState } from 'react';
import { clockLabel } from '../../features/planner/scheduleTime.mjs';
import { discardTimerSave, releaseTimerSaves, sendTimerRecord, useTimerSaves } from '../../features/planner/timerSaves';

function RejectedSave({ item }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { startTs, segments, metadata } = item.data;
  const minutes = segments.reduce((sum, segment) => sum + segment.endMin - segment.startMin, 0);
  const retry = async () => {
    setBusy(true); setFailed(false);
    try { await sendTimerRecord(item.uid, item.data, item.save); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  };
  return <div className="update-banner timer-save-alert" role="alert">
    <span>⚠️ {metadata.activityName || metadata.customName} 기록({clockLabel(startTs)} 시작, {minutes}분)이 서버에 저장되지 않았어요.
      {failed && ' 다시 저장하지 못했어요. 연결과 로그인 상태를 확인해 주세요.'}</span>
    <button type="button" className="btn btn-login" disabled={busy} onClick={retry}>{busy ? '저장 중…' : '다시 저장'}</button>
    <button type="button" className="btn-signout" disabled={busy} onClick={() => discardTimerSave(item)}>버리기</button>
  </div>;
}

// 기기에만 저장했던 타이머 기록을 서버가 거절했을 때 어느 화면에서나 알린다. 앱 전체에 하나, 계정마다 key로 새로 그린다.
export default function TimerSaveAlert({ uid }) {
  const rejected = useTimerSaves().filter(item => item.uid === uid && item.status === 'rejected');
  useEffect(() => () => releaseTimerSaves(uid), [uid]);
  // 타이머를 켜면 PC 앱은 내려가 있다. 못 보고 지나치지 않게 앞으로 가져온다.
  const count = rejected.length;
  useEffect(() => { if (count) window.electronAPI?.revealMain?.(); }, [count]);
  return rejected.map(item => <RejectedSave key={item.id} item={item} />);
}
