import PetArt from '../pet/PetArt';
import { seatSlots } from '../../features/groups/focusSessionModel.mjs';

// 장작 5단(아래에서 위로). 지난 시간만큼 한 단씩 보인다.
const LOGS = [
  <g key="0"><rect x="26" y="108" width="68" height="11" rx="5.5" fill="#7c4a22" transform="rotate(-8 60 113)" /><rect x="26" y="108" width="68" height="11" rx="5.5" fill="#92572a" transform="rotate(8 60 113)" /></g>,
  <rect key="1" x="34" y="99" width="52" height="10" rx="5" fill="#6b3f1d" transform="rotate(-4 60 104)" />,
  <rect key="2" x="38" y="92" width="44" height="9" rx="4.5" fill="#8a5224" transform="rotate(5 60 96)" />,
  <rect key="3" x="44" y="85" width="32" height="8" rx="4" fill="#7c4a22" transform="rotate(-6 60 89)" />,
  <rect key="4" x="48" y="79" width="24" height="7" rx="3.5" fill="#92572a" transform="rotate(4 60 82)" />,
];
const SPARKS = [[44, 3.0, 0, 18], [49, 3.8, 0.8, -14], [53, 2.6, 1.5, 22], [47, 3.4, 2.1, -22], [56, 3.0, 2.6, 12]];
const CONFETTI_COLORS = ['#fbbf24', '#f472b6', '#60a5fa', '#34d399', '#fb923c'];

function Fire({ lit, logs, scale }) {
  return (
    <div className="fs-fire" data-logs={logs}>
      <svg viewBox="0 0 120 140" aria-hidden="true">
        <ellipse cx="60" cy="122" rx="46" ry="7" fill="#0006" />
        <g className="fs-flames" style={{ '--s': scale.toFixed(2), '--fo': lit ? 1 : 0 }}>
          <g className="fs-fl is-a"><path d="M60 8C70 30 98 48 92 82c-3 18-18 28-32 28S31 100 28 82C24 56 44 46 50 26c3 8 6 10 10-18z" fill="#f97316" /></g>
          <g className="fs-fl is-b"><path d="M60 36c6 16 24 28 20 50-3 14-12 22-20 22s-17-8-20-22c-4-20 14-30 20-50z" fill="#fbbf24" /></g>
          <g className="fs-fl is-c"><path d="M60 62c4 10 13 16 11 30-2 9-6 14-11 14s-9-5-11-14c-2-14 7-20 11-30z" fill="#fef08a" /></g>
        </g>
        {LOGS.slice(0, logs)}
        {!lit && (
          <circle cx="60" cy="100" r="3.2" fill="#fb923c" opacity=".85">
            <animate attributeName="opacity" values=".3;1;.3" dur="1.6s" repeatCount="indefinite" />
          </circle>
        )}
      </svg>
    </div>
  );
}

function Bar({ bar, done }) {
  return (
    <div className={`fs-bar${done ? ' is-done' : ''}`}>
      {bar.missPct > 0 && <span className="fs-miss" style={{ width: `${bar.missPct}%` }} />}
      <span className="fs-fill" style={{ left: `${bar.missPct}%`, width: `${bar.fillPct}%` }} />
      {!done && <span className="fs-now" style={{ left: `${bar.nowPct}%` }} />}
    </div>
  );
}

function Seat({ seat, slot, done }) {
  const cls = ['fs-seat', `is-${seat.state}`, slot.back && 'is-back', seat.enter && 'is-enter'].filter(Boolean).join(' ');
  return (
    <div className={cls} style={{ left: `${slot.x}%`, bottom: `${slot.b}%` }} data-uid={seat.uid}>
      <span className="fs-pimg">
        {seat.state === 'wait' ? <span className="fs-ghost">?</span>
          : seat.pet ? <PetArt pet={seat.pet.pet} stage={seat.pet.stage} size="100%" />
          : <span className="fs-initial" aria-hidden="true"><span>{seat.name.slice(0, 1)}</span></span>}
        {seat.state === 'away' && <span className="fs-zz" aria-hidden="true">z Z</span>}
      </span>
      <div className={`fs-tag is-${seat.state}`}>
        <div className="fs-name">
          <span>{seat.name}</span>
          {seat.me && <i className="is-me">나</i>}
          {seat.host && <i>방장</i>}
        </div>
        <div className="fs-status">{seat.status}</div>
        {seat.bar && <Bar bar={seat.bar} done={done} />}
      </div>
    </div>
  );
}

/**
 * A 배치: 밤하늘 아래 모닥불을 둘러앉은 펫들. 장작 = 지난 시간, 불꽃 = 지금 집중 중인 비율.
 * narrow는 좁은 폭(모바일) 자리 배치. 자리보다 많은 사람은 위 글자에 "외 N명"으로만 보인다.
 */
export default function FocusCampfire({ seats, narrow, lit, logs, flame, done = false, hud, floats = [] }) {
  const { slots, overflow } = seatSlots(seats.length, narrow);
  return (
    <div className={`fs-scene${lit ? ' is-lit' : ''}`} style={{ '--glow': flame.glow.toFixed(2) }} role="group"
      aria-label={`${hud.title} · ${hud.sub} · ${hud.bigLabel} ${hud.big}`}>
      <div className="fs-stars" /><div className="fs-moon" /><div className="fs-hills" /><div className="fs-ground" /><div className="fs-glow" />
      <Fire lit={lit} logs={logs} scale={flame.scale} />
      {lit && SPARKS.map(([left, dur, delay, dx]) => (
        <i key={left} className="fs-spark" style={{ left: `${left}%`, animationDuration: `${dur}s`, animationDelay: `${delay}s`, '--dx': `${dx}px` }} />
      ))}
      {slots.map((slot, i) => <Seat key={seats[i].uid} seat={seats[i]} slot={slot} done={done} />)}
      <div className="fs-hud">
        <div className="fs-hud-title">
          <b>🔥 {hud.title}</b>
          <small>{hud.sub}{overflow > 0 ? ` · 외 ${overflow}명` : ''}</small>
        </div>
        <div className="fs-hud-time"><b>{hud.big}</b><small>{hud.bigLabel}</small></div>
      </div>
      {done && (
        <div className="fs-confetti-layer">
          {Array.from({ length: 22 }, (_, i) => (
            <i key={i} className="fs-confetti" style={{ left: `${(i * 4.7 + 3) % 98}%`, background: CONFETTI_COLORS[i % 5], animationDelay: `${(i % 7) * 0.45}s`, '--h': narrow ? '520px' : '380px' }} />
          ))}
        </div>
      )}
      {floats.map((f) => <span key={f.id} className="fs-float-emoji" style={{ left: `${f.left}%` }}>{f.emoji}</span>)}
    </div>
  );
}
