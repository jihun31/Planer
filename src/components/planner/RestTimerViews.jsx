import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { color, isDuration, isMinutes, presets, restName } from './restTimerCore.mjs';
import { fmtElapsed } from './plannerDisplay.mjs';
import { petArtAt } from '../../features/pet/petModel.mjs';
import { useFocusPopup } from '../../features/groups/focusPopupStore';
import { focusPopupClock, focusRestLine } from '../../features/groups/focusPopupModel.mjs';

export function Shortcut({ onClick }) {
  return <span className="act-chip planer-rest-shortcut">
    <span className="act-chip-dot" />
    <button type="button" className="act-chip-start" title="휴식 타이머 시작" onClick={onClick}>{restName}</button>
  </span>;
}

function ActivityBadges({ activities, selected, onSelect, label }) {
  return <div className="act-chips" role="group" aria-label={label}>
    {activities.map(activity => (
      <button type="button" key={activity.id} className="act-chip planer-rest-badge"
        aria-pressed={selected === activity.id} onClick={() => onSelect(activity)}
        style={{ '--rest-badge-color': /^#[0-9a-f]{6}$/i.test(activity.color) ? activity.color : color }}>
        <span className="act-chip-dot" aria-hidden="true" />
        <span>{activity.name}</span>
      </button>
    ))}
  </div>;
}

function DurationPicker({ value, onChange }) {
  const [custom, setCustom] = useState(isMinutes(value) && !presets.includes(value));
  return <div className="study-gap-actions study-gap-ranges planer-rest-times" role="group" aria-label="시간 선택">
    {presets.map(minutes => <button type="button" key={minutes} aria-pressed={!custom && value === minutes}
      onClick={() => { setCustom(false); onChange(minutes); }}>{minutes}분</button>)}
    <button type="button" aria-pressed={custom} onClick={() => { setCustom(true); onChange(''); }}>직접 입력</button>
    <button type="button" aria-pressed={value === null}
      onClick={() => { setCustom(false); onChange(null); }}>제한 없음</button>
    {custom && <input autoFocus type="number" min="1" max="1440"
      aria-label="분 직접 입력" placeholder="분" value={value}
      onChange={event => onChange(event.target.value === '' ? '' : Number(event.target.value))} />}
  </div>;
}

// 휴식 계획: 휴식 시간 → 휴식 뒤 돌아갈 시간 관리 활동 → 복귀 후 첫 행동. 휴식 이름은 늘 '휴식'이다.
export function RestSetup({ store, onStart, onCancel, returnActivities }) {
  const [minutes, setMinutes] = useState(store.minutes);
  const [action, setAction] = useState('');
  const [returnActivityId, setReturnActivityId] = useState('');
  const returnActivity = returnActivities.find(item => item.id === returnActivityId);
  const ready = isDuration(minutes);
  return <form onSubmit={event => {
    event.preventDefault();
    if (ready) onStart({ name: restName, minutes, action: action.trim(), returnActivityId: returnActivity?.id });
  }}>
    <div className="planer-rest-field">
      <span>휴식 시간</span>
      <DurationPicker value={minutes} onChange={setMinutes} />
    </div>
    {!!returnActivities.length && <div className="planer-rest-field">
      <span>시간 관리 활동</span>
      <ActivityBadges activities={returnActivities} selected={returnActivityId} label="시간 관리 활동 선택"
        onSelect={item => setReturnActivityId(returnActivityId === item.id ? '' : item.id)} />
    </div>}
    <div className="planer-rest-field">
      <label htmlFor="planer-rest-action">복귀 후 첫 행동</label>
      <input id="planer-rest-action" data-rest-focus
        value={action} maxLength={150} placeholder="예: 보고서 파일 열기" onChange={event => setAction(event.target.value)} />
    </div>
    <div className="study-gap-actions">
      <button type="button" className="study-gap-cancel" onClick={onCancel}>취소</button>
      <button type="submit" className="study-gap-primary"
        disabled={!ready}>휴식 시작</button>
    </div>
  </form>;
}

export function RestReview({ action, saving, finalizing, onEnd, onReturn, onExtend }) {
  const [extending, setExtending] = useState(false);
  const [minutes, setMinutes] = useState('');
  return <>
    {action && <div className="study-gap-ranges planer-rest-action">{action}</div>}
    <div className="study-gap-actions">
      <button type="button" className="study-gap-cancel" onClick={onEnd} disabled={saving}>종료</button>
      <button type="button" aria-expanded={extending && !finalizing} disabled={finalizing}
        onClick={() => setExtending(!extending)}>휴식 연장</button>
      <button type="button" className="study-gap-primary" data-rest-focus onClick={onReturn} disabled={saving}>업무 복귀</button>
    </div>
    {saving && <p role="status">휴식 기록 저장 중…</p>}
    {extending && !finalizing && <form className="planer-rest-field planer-rest-extend" onSubmit={event => {
      event.preventDefault();
      if (isDuration(minutes)) onExtend(minutes);
    }}>
      <span>추가로 쉴 시간</span>
      <DurationPicker value={minutes} onChange={setMinutes} />
      <div className="study-gap-actions">
        <button type="submit" className="study-gap-primary" disabled={!isDuration(minutes)}>연장 시작</button>
      </div>
    </form>}
  </>;
}

// reveal: 마치기 창을 띄울 때 휴식 팝업을 닫고 앱을 앞으로 가져온다(끝나기 전에 마친 휴식). 끝나서 뜬 창은 팝업이 +시간을 세며 남는다.
export function RestDialog({ title, mode, error, onCancel, reveal = false, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!node.open) node.showModal();
    node.querySelector('[data-rest-focus]')?.focus();
    return () => { if (node.open) node.close(); };
  }, [mode]);
  useEffect(() => { if (reveal) window.electronAPI?.closeRestPopup?.(true); }, [reveal]);
  return createPortal(<dialog ref={dialog} className={`study-gap-dialog planer-rest-dialog planer-rest-${mode}`}
    aria-labelledby="planer-rest-title" onCancel={event => { event.preventDefault(); onCancel?.(); }}>
    <h2 id="planer-rest-title">{title}</h2>
    {children}
    {error && <p className="planer-rest-feedback" role="alert">{error}</p>}
  </dialog>, document.body);
}

// 휴식 중 앱 안 떠 있는 카드(Electron이 아닐 때. Electron은 항상 위 팝업 창을 쓴다).
// 기록·통제 타이머의 떠 있는 카드와 같은 모양이고, 최소화가 아니면 펫 그림을 붙인다.
// 같이 집중 세션 중이면 휴식 카운트다운은 그대로 두고 작은 줄(최소화는 이름 자리)에 세션 남은 시간을 보인다.
export function RestFloat({ session, position, compact, pet, onEnd }) {
  const [now, setNow] = useState(Date.now);
  const focus = useFocusPopup();
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = session.endTs === null ? Math.floor((now - session.startTs) / 1000) : Math.ceil((session.endTs - now) / 1000);
  const time = fmtElapsed(Math.max(0, seconds));
  const art = !compact && pet ? pet.arts[petArtAt(pet.schedule, now).art] : null;
  const stop = <button type="button" className="ft-stop" style={{ borderColor: color, color }} onClick={onEnd}>휴식 마치기</button>;
  const focusClock = focus ? focusPopupClock(focus.endTs, now) : null;
  const focusLine = focusClock ? <div className="ft-label" style={{ color }}>{focusRestLine(focusClock)}</div> : null;
  const name = focusClock && compact ? `🔥 ${focusClock.ended ? '끝' : focusClock.text}` : session.name;
  return createPortal(
    <div className={`float-timer float-timer-rest float-timer-${position}${compact ? ' float-timer-compact' : ''}${art ? ' float-timer-pet' : ''}`}
      style={{ '--ft-color': color }}>
      <div className="ft-header">
        <span className="ft-dot" style={{ background: color }} />
        <span className="ft-name">{name}</span>
        {compact && <span className="ft-time" style={{ color }}>{time}</span>}
      </div>
      {art ? <div className="ft-pet-row">
        <span className="ft-pet" style={{ width: art.width }}><img src={art.src} alt="" draggable={false} /></span>
        <div className="ft-pet-col">
          <div className="ft-time" style={{ color }}>{time}</div>
          {focusLine}
          {stop}
        </div>
      </div> : <>
        {!compact && <div className="ft-time" style={{ color }}>{time}</div>}
        {!compact && focusLine}
        {stop}
      </>}
    </div>,
    document.body,
  );
}
