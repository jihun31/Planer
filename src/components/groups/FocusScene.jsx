import { lazy, Suspense, useEffect, useState } from 'react';
import PetArt from '../pet/PetArt';
import { seatSlots } from '../../features/groups/focusSessionModel.mjs';

// 그림(SVG)은 큰 파일이라 장면을 처음 보여 줄 때 받는다. 받는 동안은 그림 자리를 비워 두고, 한 번 받으면 다음부터는 바로 그린다.
const FocusTrain = lazy(() => import('./FocusTrain'));
let loadedArt = null;
function useSceneArt() {
  const [art, setArt] = useState(loadedArt);
  useEffect(() => {
    if (art) return undefined;
    let alive = true;
    import('./focus-art/sceneArt').then((m) => { loadedArt = m.ART; if (alive) setArt(m.ART); });
    return () => { alive = false; };
  }, [art]);
  return art;
}
// 단계(0~5)마다 동트는 정도와 해
const DAWN = [0, 0.04, 0.24, 0.52, 0.8, 1];
const SUN = [0, 0, 0, 0.1, 0.53, 1];
const CONFETTI_COLORS = ['#fbbf24', '#f472b6', '#60a5fa', '#34d399', '#fb923c'];

/** 장면 CSS 변수. --m1~--m5는 켜진 랜턴·핀 꽃밭, --glow·--fire-scale은 모닥불의 지금 세기 */
function sceneVars(stage, flame, lit) {
  const vars = { '--growth': stage / 5, '--dawn': DAWN[stage], '--sun': SUN[stage], '--glow': lit ? flame.glow.toFixed(2) : 0.04, '--fire-scale': flame.scale.toFixed(2) };
  for (let i = 1; i <= 5; i += 1) vars[`--m${i}`] = stage >= i ? 1 : 0;
  return vars;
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
  const cls = ['fs-seat', `is-${seat.state}`, slot?.back && 'is-back', seat.enter && 'is-enter'].filter(Boolean).join(' ');
  return (
    <div className={cls} style={slot && { left: `${slot.x}%`, bottom: `${slot.b}%` }} data-uid={seat.uid}>
      <span className="fs-pimg">
        {seat.state === 'wait' ? <span className="fs-ghost">?</span>
          : seat.pet ? <PetArt pet={seat.pet.pet} stage={seat.pet.stage} size="100%" />
          : <span className="fs-initial" aria-hidden="true"><span>{seat.name.slice(0, 1)}</span></span>}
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
 * 테마 장면에 둘러앉은(기차는 올라탄) 펫들. 랜턴·꽃밭·역 = 지난 시간(stage 0~5), 불꽃·기차 속도 = 지금 집중 중인 비율도 함께.
 * narrow는 좁은 폭(모바일) 자리 배치. 자리보다 많은 사람은 위 글자에 "외 N명"으로만 보인다.
 */
export default function FocusScene({ theme, seats, narrow, phase, stage, flame, focusing, joined, hud, floats, trip }) {
  const { slots, overflow } = seatSlots(seats.length, narrow);
  const art = useSceneArt();
  const lit = phase !== 'lobby';
  const done = phase === 'done';
  const train = theme.id === 'train';
  const people = slots.map((slot, i) => <Seat key={seats[i].uid} seat={seats[i]} slot={train ? null : slot} done={done} />);
  return (
    <div className={`fs-scene is-${theme.id}`} data-stage={stage} style={sceneVars(stage, flame, lit)} role="group"
      aria-label={`${hud.title} · ${hud.sub} · ${hud.bigLabel} ${hud.big}`}>
      {train ? (
        <Suspense fallback={null}>
          <FocusTrain key={trip.key} trip={trip} phase={phase} stage={stage} ratio={joined ? focusing / joined : 0}
            seats={seats} shown={slots.length} narrow={narrow}>{people}</FocusTrain>
        </Suspense>
      ) : (
        <>
          <div className="fs-art" aria-hidden="true" dangerouslySetInnerHTML={art?.[theme.id]} />
          {people}
        </>
      )}
      <div className="fs-hud">
        <div className="fs-hud-title">
          <b>{theme.icon} {hud.title}</b>
          <small>{hud.sub}{overflow > 0 ? ` · 외 ${overflow}명` : ''}</small>
        </div>
        <div className="fs-hud-time"><b>{hud.big}</b><small>{hud.bigLabel}</small></div>
      </div>
      <span className="fs-measure">
        {!lit ? theme.waiting : done ? `${theme.unit} 5${theme.counter} · 완주`
          : <>{theme.unit} <b>{stage}/5{theme.counter}</b> · <b>{focusing}/{joined}명</b> 집중</>}
      </span>
      {done && (
        <div className="fs-confetti-layer">
          {Array.from({ length: 22 }, (_, i) => (
            <i key={i} className="fs-confetti" style={{ left: `${(i * 4.7 + 3) % 98}%`, background: CONFETTI_COLORS[i % 5], animationDelay: `${(i % 7) * 0.45}s`, '--h': narrow ? '520px' : '380px' }} />
          ))}
        </div>
      )}
      {floats.map((f) => <span key={f.id} className="fs-float-emoji" style={{ left: `${f.left}%`, bottom: `${f.bottom}%` }}>{f.emoji}</span>)}
    </div>
  );
}
