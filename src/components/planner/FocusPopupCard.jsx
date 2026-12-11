import { createPortal } from 'react-dom';

/**
 * 같이 집중 세션 모양의 앱 안 떠 있는 카드(Electron이 아닐 때. Electron은 항상 위 팝업 창이 같은 모양으로 뜬다).
 * view: focusPopupView 결과. 기록·통제 타이머(TimerBlock)는 타이머가 켜져 있을 때, App의 세션 팝업은 꺼져 있을 때 그린다.
 * 펫 모양(최소화가 아니고 art가 있음)은 타이머가 꺼져 있으면 활동 선택 칸을 보인다. 최소화는 칸 없이 '시작'이 고른 활동을 켠다.
 */
export default function FocusPopupCard({ view, position, compact, art = null, choices = [], choice = null, onPick, onAction, onHide,
  saving = false }) {
  const { color } = view;
  const picker = view.mode === 'waiting' && !compact && choices.length > 0;
  const time = <div className="ft-time" style={{ color }}>{view.time}</div>;
  const label = <div className="ft-label" style={{ color }}>
    {picker ? <select aria-label="공부할 활동" value={choice ?? ''} onChange={event => { onPick?.(event.target.value); event.target.blur(); }}>
      {choices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select> : view.label}
  </div>;
  const button = <button type="button" className="ft-stop"
    style={view.fill ? { background: color, borderColor: color, color: '#fff' } : { borderColor: color, color }}
    disabled={saving || (view.mode === 'waiting' && !choice)} onClick={() => onAction(view.action)}>
    {saving ? '저장 중...' : view.button}
  </button>;
  return createPortal(
    <div role="region" aria-label="같이 집중 세션 타이머"
      className={`float-timer float-timer-session${position === 'left' ? ' float-timer-left' : ''}${compact ? ' float-timer-compact' : ''}${art ? ' float-timer-pet' : ''}${view.waiting ? ' float-timer-waiting' : ''}`}
      style={{ '--ft-color': color }}>
      <div className="ft-header">
        <span className={`ft-dot${view.live ? '' : ' ft-dot-idle'}`} style={{ background: color }} />
        <span className="ft-name" title={view.name}>{compact ? view.name.replace(/^🔥 /, '') : view.name}</span>
        {compact && <span className="ft-time" style={{ color }}>{view.time}</span>}
        <button type="button" className="ft-close" title={view.mode === 'done' ? '닫기' : '숨기기'}
          aria-label={view.mode === 'done' ? '세션 팝업 닫기' : '세션 팝업 숨기기'}
          onClick={view.mode === 'done' ? () => onAction('close') : onHide}>✕</button>
      </div>
      {art ? <div className="ft-pet-row">
        <span className="ft-pet" style={{ width: art.width }}><img src={art.src} alt="" draggable={false} /></span>
        <div className="ft-pet-col">{time}{label}{button}</div>
      </div> : <>
        {!compact && time}
        {!compact && label}
        {button}
      </>}
    </div>,
    document.body,
  );
}
