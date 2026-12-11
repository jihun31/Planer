import { useEffect, useRef, useState } from 'react';
import PetArt from '../pet/PetArt';
import { formatStudyMinutes } from '../../features/groups/presenceModel.mjs';
import {
  LOCOMOTIVE,
  TRAIN_FEATURES,
  TRAIN_STARS,
  TRAIN_STATIONS,
  TRAIN_STOPS,
  TRAIN_TILES,
  TUNNEL_BACK,
  TUNNEL_FRONT,
  trainScenery,
} from './focus-art/trainArt';

// 길이(ms)는 focus-train.css의 터널·역 움직임과 같아야 한다.
const TUNNEL_MS = 4800;
const SWAP_MS = 2400; // 터널이 화면을 다 가린 때: 이때 풍경을 한 번에 바꾼다
const ARRIVE_MS = 3800;
const DWELL_MS = 3000;
const PARTY_MS = 14000;
const TICKET_OPEN_MS = 3000;
const TICKET_CLOSE_MS = 12000;
const FAST = 3.2; // 평소 주행을 1로 본 출발·터널 속도

const GUESTS = {
  start: [['amy', 1], ['elma', 1]],
  stop: [['chidori', 2], ['gento2', 2]],
  end: [['nininsho', 5], ['amy', 5], ['elma', 5]],
};
const PARTICLES = [['fly', 10], ['fly', 10], ['leaf', 14], ['gull', 3], ['snow', 26], ['petal', 16]];

// 세션마다 화면에서 이미 보여 준 역. 안 보는 사이에 지난 역은 돌아왔을 때 한 번 보여 준다.
const seenStops = new Map();

/** 역에 멈춰 선 장면. 종착역(5)이 아니면 달리는 장면 */
const viewAt = (stop) => ({ step: stop === 5 ? 'rest' : 'cruise', stop, biome: stop, station: stop === 5 ? 5 : null });

function initialView(tripKey, phase, stage) {
  if (phase === 'lobby') return { step: 'wait', stop: 0, biome: 0, station: 0 };
  const seen = seenStops.get(tripKey);
  return viewAt(seen != null && seen < stage ? seen : stage);
}

function useDocumentVisible() {
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const refresh = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);
  return visible;
}

/** 역에서 역으로: 터널 → 도착 → 정차 → 출발. 화면이 보일 때만 다음 역으로 움직인다. */
function useJourney(tripKey, phase, stage) {
  const [view, setView] = useState(() => initialView(tripKey, phase, stage));
  const visible = useDocumentVisible();
  const stageRef = useRef(stage);
  useEffect(() => { stageRef.current = stage; }, [stage]);

  useEffect(() => { seenStops.set(tripKey, view.stop); }, [tripKey, view.stop]);

  useEffect(() => {
    if (!visible) return;
    if (view.step === 'wait' && phase !== 'lobby') setView((v) => ({ ...v, step: 'depart' }));
    else if (view.step === 'cruise' && stage > view.stop) setView((v) => ({ ...v, step: 'tunnel' }));
  }, [visible, phase, stage, view.step, view.stop]);

  useEffect(() => {
    const later = (ms, change) => setTimeout(() => setView((v) => ({ ...v, ...change(v) })), ms);
    const timers = [];
    if (view.step === 'tunnel') {
      timers.push(later(SWAP_MS, () => ({ biome: stageRef.current, station: stageRef.current })));
      timers.push(later(TUNNEL_MS, () => ({ step: 'arrive' })));
    }
    if (view.step === 'arrive') timers.push(later(ARRIVE_MS, (v) => ({ stop: v.biome, step: v.biome === 5 ? 'party' : 'dwell' })));
    if (view.step === 'dwell') timers.push(later(DWELL_MS, () => ({ step: 'depart' })));
    if (view.step === 'depart') timers.push(later(ARRIVE_MS, () => ({ step: 'cruise', station: null })));
    if (view.step === 'party') timers.push(later(PARTY_MS, () => ({ step: 'rest' })));
    return () => timers.forEach(clearTimeout);
  }, [view.step]);

  return view;
}

/** 풍경·바퀴의 CSS 애니메이션 속도를 부드럽게 바꾼다(위치는 이어진다). 속도를 바꾸는 동안에만 JS가 돈다. */
function useScrollSpeed(ref, rate, rampMs, biome) {
  const current = useRef(rate);
  useEffect(() => {
    const moving = (ref.current?.getAnimations?.({ subtree: true }) || []).filter((a) => /^fst-(scroll|spin)/.test(a.animationName));
    const from = current.current;
    const started = performance.now();
    let frame = 0;
    const tick = () => {
      const t = rampMs ? Math.min(1, (performance.now() - started) / rampMs) : 1;
      current.current = from + (rate - from) * t;
      moving.forEach((a) => a.updatePlaybackRate(current.current));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [ref, rate, rampMs, biome]);
}

/** 720×360 도면을 장면 높이에 맞춘다(--k). 승차권(--tk)은 따로: 좁은 폭에서는 왼쪽 반쪽을 접은 크기(366px)에 맞춘다 */
function useBoardScale(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      el.style.setProperty('--k', height / 360);
      el.style.setProperty('--tk', width <= 560 ? Math.min(1, (width - 16) / 366) : Math.min(height / 360, (width - 16) / 470));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
}

const Art = ({ className, art, style }) => <div className={className} style={style} dangerouslySetInnerHTML={art} />;
const Wheel = ({ at }) => <i className="fst-wheel" style={{ left: at }} />;

function Station({ index }) {
  const guests = GUESTS[index === 0 ? 'start' : index === 5 ? 'end' : 'stop'];
  return (
    <div className="fst-station">
      <Art art={TRAIN_STATIONS[index]} />
      {guests.map(([pet, stage], i) => (
        <span key={pet} className="fst-guest" style={{ left: 88 + i * 44 }}><PetArt pet={pet} stage={stage} size={42} /></span>
      ))}
    </div>
  );
}

function Particles({ biome }) {
  const [kind, count] = PARTICLES[biome];
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <i key={`${kind}${i}`} className={`fst-p is-${kind}`} style={{ '--x': (i * 61.8) % 100, '--y': (i * 38.2) % 100, '--d': `${-(i * 1.37) % 9}s` }} />
      ))}
      {biome === 5 && [0, 1, 2].map((i) => <span key={i} className="fst-butterfly" style={{ '--x': 18 + i * 31, '--d': `${-i * 2.1}s` }}>🦋</span>)}
    </>
  );
}

function banner({ step, station, stop }, stage) {
  if (step === 'depart' && station === 0) return { title: '🚂 출발!', sub: '새벽 기차가 떠나요' };
  if (step === 'tunnel') return { title: '🚇 터널이에요', sub: `지나면 ${TRAIN_STOPS[stage].name} 풍경이 펼쳐져요` };
  if (step === 'dwell') return { title: `🚉 ${TRAIN_STOPS[stop].name} 도착!`, sub: `${stop}/5 · 승차권에 도장을 받았어요` };
  if (step === 'party') return { title: '🏁 종착역 도착!', sub: '꽃마을역 · 모두 함께 완주했어요' };
  return null;
}

/** 완주 승차권: 도장 5개와 함께한 사람들 */
function Ticket({ seats, durationMin, endMs, onClose }) {
  const end = new Date(endMs);
  return (
    <div className="fst-ticket" role="group" aria-label="완주 승차권">
      <div className="fst-ticket-paper">
        <div className="fst-stub">
          <span>🚂</span><b>완주</b><small>{TRAIN_STOPS[5].name}<br />종착</small>
          <p><i>1호차</i><i>{seats.length}인석</i></p>
          <em>★★★</em>
        </div>
        <div className="fst-ticket-main">
          <h4>완주 승차권<small>NEW DAWN EXPRESS</small></h4>
          <ul className="fst-route">
            {TRAIN_STOPS.slice(1).map((s) => <li key={s.name}><i>{s.icon}</i><small>{s.name}</small></li>)}
          </ul>
          <p className="fst-meta">
            <span>👥 {seats.length}명 함께</span><span>⏱ {durationMin}분</span>
            <span>✏️ 총 {formatStudyMinutes(seats.reduce((sum, s) => sum + s.focusedMin, 0))} 집중</span>
          </p>
          <ul className="fst-crew">
            {seats.map((s) => (
              <li key={s.uid}>
                <span>{s.pet ? <PetArt pet={s.pet.pet} stage={5} size="100%" /> : s.name.slice(0, 1)}</span>
                <small>{s.me ? '나' : s.name}</small>
              </li>
            ))}
          </ul>
          <div className="fst-seal">완주<small>COMPLETE</small></div>
          <div className="fst-foot">
            <span>{end.getFullYear()}.{String(end.getMonth() + 1).padStart(2, '0')}.{String(end.getDate()).padStart(2, '0')}</span>
            <button type="button" onClick={onClose}>닫기</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * 새벽 기차 여행: 객차 창문마다 펫이 타고(children = 자리), 시간이 5분의 1 지날 때마다 터널을 지나 다음 역에 선다.
 * ratio(집중 중인 비율)가 높을수록 평소 주행이 빠르다. 쉬어도 멈추지 않는다.
 */
export default function FocusTrain({ trip, phase, stage, ratio, seats, shown, narrow, children }) {
  const view = useJourney(trip.key, phase, stage);
  const { step, biome } = view;
  const rootRef = useRef(null);
  useBoardScale(rootRef);
  const rate = step === 'cruise' ? 0.6 + 0.8 * ratio : step === 'tunnel' || step === 'depart' ? FAST : 0;
  const ramp = { tunnel: 900, arrive: ARRIVE_MS, depart: ARRIVE_MS, cruise: 1500 }[step] || 0;
  useScrollSpeed(rootRef, rate, ramp, biome);

  const [ticket, setTicket] = useState(false);
  useEffect(() => {
    if (step !== 'party') return undefined;
    const timers = [setTimeout(() => setTicket(true), TICKET_OPEN_MS), setTimeout(() => setTicket(false), TICKET_CLOSE_MS)];
    return () => timers.forEach(clearTimeout);
  }, [step]);

  const note = banner(view, stage);
  const arrived = view.stop === 5;
  return (
    <div className={`fst is-${step}${arrived ? ' is-arrived' : ''}${!narrow && shown > 5 ? ' is-dense' : ''}`} ref={rootRef} style={{ ...trainScenery(biome), '--cols': narrow ? Math.min(3, shown) : shown }}>
      <div className="fst-board is-back" aria-hidden="true">
        <div className="fst-sky" />
        <svg className="fst-stars" viewBox="0 0 720 200" dangerouslySetInnerHTML={TRAIN_STARS} />
        <div className="fst-moon" />
        <div className="fst-rays" />
        <div className="fst-rainbow" />
        <div className="fst-sun" />
        <Art className="fst-layer is-cloud" art={TRAIN_TILES.cloud} />
        {biome === 5 && <Art className="fst-layer is-balloon" art={TRAIN_TILES.balloon} />}
        <Art className="fst-layer is-far" art={TRAIN_TILES.far} />
        <Art className="fst-layer is-hill" art={TRAIN_TILES.hill} />
        <div className="fst-haze" />
        <Art key={biome} className="fst-layer is-feature" art={TRAIN_FEATURES[biome]} />
        <Art className="fst-layer is-tree" art={TRAIN_TILES.tree} />
        <div className="fst-ground" />
        <div className="fst-bed" />
        <Art className="fst-layer is-pole" art={TRAIN_TILES.pole} />
        {view.station != null && <Station index={view.station} />}
        <div className="fst-dim" />
        {step === 'tunnel' && <Art className="fst-tunnel" art={TUNNEL_BACK} />}
        <div className="fst-rail" />
        <Art className="fst-layer is-sleep" art={TRAIN_TILES.sleep} />
      </div>

      <div className="fst-train">
        <div className="fst-car">
          <div className="fst-seats">{children}</div>
          <div className="fst-lettering" aria-hidden="true">새벽 급행</div>
          {['6%', '19%', '81%', '94%'].map((at) => <Wheel key={at} at={at} />)}
        </div>
        <div className="fst-loco" aria-hidden="true">
          {[0, 1, 2].map((i) => <i key={i} className="fst-puff" style={{ '--d': `${-i * 0.7}s` }} />)}
          <Art art={LOCOMOTIVE} />
          <div className="fst-beam" />
          <Wheel at="30%" />
          <Wheel at="74%" />
          <i className="fst-rod" />
        </div>
      </div>

      <div className="fst-board is-front" aria-hidden="true">
        <Art className="fst-layer is-grass" art={TRAIN_TILES.fg} />
        {biome === 5 && <Art className="fst-layer is-flowers" art={TRAIN_TILES.fgf} />}
        {step === 'tunnel' ? <Art className="fst-tunnel" art={TUNNEL_FRONT} /> : <Particles biome={biome} />}
        {step === 'party' && [0, 1, 2, 3, 4].map((i) => <i key={i} className="fst-boom" style={{ '--i': i }} />)}
      </div>

      {note && <div key={step} className={`fst-banner${step === 'party' ? ' is-big' : ''}`} role="status"><b>{note.title}</b><small>{note.sub}</small></div>}
      <ul className="fst-stamps" aria-label={`승차권 도장 ${view.stop}/5`}>
        <li className="fst-stamps-title" aria-hidden="true">🎫 승차권</li>
        {TRAIN_STOPS.slice(1).map((s, i) => (
          <li key={s.name} className={`fst-stamp${i < view.stop ? ' is-on' : ''}${i + 1 === view.stop && (step === 'dwell' || step === 'party') ? ' is-new' : ''}`}>
            <i>{s.icon}</i><small>{s.name}</small>
          </li>
        ))}
      </ul>
      {arrived && !ticket && <button type="button" className="fst-reopen" onClick={() => setTicket(true)}>🎫 완주 승차권 보기</button>}
      {ticket && <Ticket seats={seats} durationMin={trip.durationMin} endMs={trip.endMs} onClose={() => setTicket(false)} />}
    </div>
  );
}
