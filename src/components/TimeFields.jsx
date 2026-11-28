import { useState } from 'react';

// 시(00~23)·분(00~59)을 24시간제로 직접 입력한다. 둘 다 맞으면 바로 저장하고, 칸을 벗어날 때 두 자리로 맞춘다.
// minHour보다 이른 시는 받지 않는다(예: 하루가 5시에 시작하는 목표 시각).
export default function TimeFields({ time, onSave, label, hint, hourLabel, minuteLabel, minHour = 0 }) {
  const [draft, setDraft] = useState(() => { const [hour, minute] = time.split(':'); return { hour, minute }; });
  const valid = ({ hour, minute }) => /^\d{1,2}$/.test(hour) && /^\d{1,2}$/.test(minute)
    && Number(hour) >= minHour && Number(hour) <= 23 && Number(minute) <= 59;
  const format = ({ hour, minute }) => `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
  const change = (field, value) => {
    const next = { ...draft, [field]: value.replace(/\D/g, '').slice(0, 2) };
    setDraft(next);
    if (valid(next) && format(next) !== time) onSave(format(next));
  };
  const blur = () => {
    if (valid(draft)) { const [hour, minute] = format(draft).split(':'); setDraft({ hour, minute }); }
    else { const [hour, minute] = time.split(':'); setDraft({ hour, minute }); }
  };
  const field = (name, ariaLabel) => <input type="text" inputMode="numeric" maxLength={2} className="checkin-alert-time" aria-label={ariaLabel}
    value={draft[name]} onChange={e => change(name, e.target.value)} onBlur={blur} onFocus={e => e.target.select()} />;
  return <div className="checkin-alert-time-row">
    <span>{label} {hint && <small>{hint}</small>}</span>
    <span>{field('hour', hourLabel)}:{field('minute', minuteLabel)}</span>
  </div>;
}
