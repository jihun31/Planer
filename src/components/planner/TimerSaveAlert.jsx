import { useEffect, useState } from 'react';
import { pendingOverlaps } from '../../features/planner/timerKeeper';
import { discardTimerSave, recheckTimerSave, retryTimerSave, useTimerSaves } from '../../features/planner/timerSaves';
import { dateClock, fmtMins, segmentMinutes } from './plannerDisplay.mjs';

function FailedSave({ item }) {
  const [failed, setFailed] = useState(false);
  const { startTs, control, segments, metadata } = item.data;
  const name = `${control ? '통제' : '기록'} · ${metadata.activityName || metadata.customName}`;
  // 모두 다른 기록과 겹쳐 저장할 조각이 없으면 지켜보는 겹친 시간으로 적는다(0분으로 보이지 않게).
  const label = `${name} (${dateClock(startTs)} 시작, ${fmtMins(segmentMinutes(segments) || segmentMinutes(pendingOverlaps(item.data)))})`;
  const retry = async () => {
    setFailed(false);
    try { await retryTimerSave(item); } catch { setFailed(true); }
  };
  const discard = () => {
    // 확인하지 못한 기록은 이미 보낸 것일 수 있다. 버리기는 전송 취소가 아니다.
    const warning = item.status === 'unverified'
      ? '서버에 저장됐는지 확인하지 못한 기록이에요. 이미 보낸 기록은 버려도 취소되지 않아 나중에 시간표에 나타날 수 있고, 그때는 시간표에서 지우면 돼요.'
      : '저장되지 않은 기록이라 되돌릴 수 없어요.';
    if (window.confirm(`${label}을 버릴까요? ${warning}`)) void discardTimerSave(item);
  };
  return <div className="update-banner timer-save-alert" role="alert">
    <span>⚠️ {label}{item.status === 'unverified' || item.status === 'checking'
      ? ' 기록이 서버에 저장됐는지 확인하지 못했어요. 이 기기에는 남아 있어요.' : ' 기록이 서버에 저장되지 않았어요.'}
      {failed && ' 다시 저장하지 못했어요. 연결과 로그인 상태를 확인해 주세요.'}</span>
    {item.status === 'unverified' || item.status === 'checking'
      ? <button type="button" className="btn btn-login" onClick={() => recheckTimerSave(item)}>{item.status === 'checking' ? '확인 중… 다시 확인' : '다시 확인'}</button>
      : <button type="button" className="btn btn-login" disabled={item.status !== 'rejected'} onClick={retry}>{item.status === 'saving' ? '저장 중…' : '다시 저장'}</button>}
    <button type="button" className="btn-signout" disabled={item.status !== 'rejected' && item.status !== 'unverified'} onClick={discard}>버리기</button>
  </div>;
}

// 정지한 화면이 더 알릴 수 없는 저장 실패(늦게 온 거절, 앱을 다시 켜서 찾은 기록)를 알린다. 앱 위쪽과 휴대폰 집중 화면에 있다.
export default function TimerSaveAlert({ uid }) {
  const failed = useTimerSaves().filter(item => item.uid === uid && item.alert && item.lock.owned
    && ['rejected', 'unverified', 'checking', 'saving'].includes(item.status));
  // 타이머를 켜면 PC 앱은 내려가 있다. 못 보고 지나치지 않게 앞으로 가져온다.
  const count = failed.length;
  useEffect(() => { if (count) window.electronAPI?.revealMain?.(); }, [count]);
  return count > 0 && <div className="timer-save-alerts">{failed.map(item => <FailedSave key={item.id} item={item} />)}</div>;
}
