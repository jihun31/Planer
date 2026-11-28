import { useState } from 'react';
import { useArrivalTarget } from '../../features/habits/useArrival';
import { DAY_START_HOUR, plannerDate } from '../../features/planner/scheduleTime.mjs';
import { targetForDate } from '../../features/habits/arrivalCore.mjs';
import TimeFields from '../TimeFields';

// 설정 창의 '아침 도착 목표 시각'. 이 기기에만 저장하고 바꾼 날부터 적용한다.
// 문구(copy)와 ? 설명(help)은 설정 창의 것을 그대로 받아 문구 편집과 함께 동작한다.
export default function ArrivalTargetSetting({ uid, copy, help }) {
  const [history, setTarget] = useArrivalTarget(uid);
  const [failure, setFailure] = useState('');
  const time = targetForDate(history, plannerDate());
  const save = value => {
    try { setTarget(value); setFailure(''); }
    catch { setFailure('목표 시각을 저장하지 못했습니다. 이 기기의 저장 공간 접근을 확인해 주세요.'); }
  };
  return <section className="schedule-settings-timer">
    <h3 className="setting-help-label">{copy.field('arrivalHeading')}{help.button('arrivalNote', copy.value('arrivalHeading'))}</h3>
    {help.shown('arrivalNote') && <p>{copy.field('arrivalNote')}</p>}
    <div inert={copy.editing ? true : undefined}>
      <TimeFields time={time} onSave={save} label={copy.field('arrivalTarget')} hint="(24시간제, 05:00~23:59)"
        hourLabel="아침 도착 목표 시" minuteLabel="아침 도착 목표 분" minHour={DAY_START_HOUR} />
    </div>
    {failure && <p role="alert">{failure}</p>}
  </section>;
}
