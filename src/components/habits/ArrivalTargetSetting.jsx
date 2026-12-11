import { useState } from 'react';
import { useArrivalTarget } from '../../features/habits/useArrival';
import { DAY_START_HOUR } from '../../features/planner/scheduleTime.mjs';
import TimeFields from '../TimeFields';

// 아침 도착 탭 제목 오른쪽의 '목표 시각'. 이 기기에만 저장하고, 바꾸면 지난 기록도 새 목표로 다시 판정한다.
export default function ArrivalTargetSetting({ uid }) {
  const [time, setTarget] = useArrivalTarget(uid);
  const [failure, setFailure] = useState('');
  const save = value => {
    try { setTarget(value); setFailure(''); }
    catch { setFailure('목표 시각을 저장하지 못했습니다. 이 기기의 저장 공간 접근을 확인해 주세요.'); }
  };
  return <div className="arrival-target" title="24시간제, 05:00~23:59">
    <TimeFields time={time} onSave={save} label="목표 시각"
      hourLabel="아침 도착 목표 시" minuteLabel="아침 도착 목표 분" minHour={DAY_START_HOUR} />
    {failure && <p role="alert">{failure}</p>}
  </div>;
}
