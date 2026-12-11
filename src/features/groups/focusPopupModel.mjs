// 같이 집중 · 세션 팝업 타이머 순수 로직 (docs/intent/2026-12-11_같이-집중-세션-팝업.md)
// 참가한 세션이 진행 중이면 기존 팝업 타이머(Electron 항상 위 창·웹 떠 있는 카드)를 세션 모양으로 띄운다.
// 큰 숫자 = 세션 남은 시간, 끝나면 멈추지 않고 +00:00부터 올라간다. 타이머를 켜고 끄는 일은 사용자만 한다.
// Electron 팝업(electron/timer-popup.js)은 모듈을 불러오지 못해 같은 규칙을 따로 적어 두었다. 바꿀 때 함께 바꾼다.
import { focusPhase, focusSessionTimes, formatCountdown } from './focusSessionModel.mjs';

// 타이머가 꺼져 있을 때(주황)와 세션이 끝난 뒤(초록)의 팝업 색
const FOCUS_POPUP_WAITING = '#ea580c';
const FOCUS_POPUP_DONE = '#16a34a';

// 지난 시간 'MM:SS'(초 미만 버림)
const elapsedClock = (ms) => formatCountdown(Math.floor(ms / 1000) * 1000);

export const focusPopupKey = (groupId, sessionId) => `${groupId}/${sessionId}`;

/** 내가 참가한(참가자 문서의 sessionId가 지금 세션과 같은) 세션들: [{ key, groupId, session, phase, times }] */
function joinedSessions(byGroup, nowMs) {
  const list = [];
  for (const [groupId, entry] of Object.entries(byGroup || {})) {
    const session = entry?.session;
    if (!session || entry.mine?.sessionId !== session.sessionId) continue;
    const times = focusSessionTimes(session);
    if (!times) continue;
    list.push({ key: focusPopupKey(groupId, session.sessionId), groupId, session, times, phase: focusPhase(session, nowMs) });
  }
  return list;
}

/** 지금 진행 중이고 내가 참가한 세션의 키(팝업을 "진행 중에 본" 세션으로 남긴다) */
export const liveFocusKeys = (byGroup, nowMs) => joinedSessions(byGroup, nowMs).filter((s) => s.phase === 'live').map((s) => s.key);

/** 내가 참가해 진행 중인 세션 가운데 마지막으로 끝나는 시각(서버 시각). 없으면 null. */
export function liveFocusEndMs(byGroup, nowMs) {
  const ends = joinedSessions(byGroup, nowMs).filter((s) => s.phase === 'live').map((s) => s.times.endMs);
  return ends.length ? Math.max(...ends) : null;
}

/**
 * 팝업에 올릴 세션 하나. 로비 중에는 띄우지 않는다.
 * - 진행 중이고 내가 참가했으면 띄운다(늦게 합류해도 합류 즉시). 여럿이면 먼저 끝나는 세션.
 * - 끝난 세션은 진행 중에 본 적(seen)이 있고, 끝난 뒤 정지·닫기(closed)를 하지 않았을 때만. 여럿이면 마지막에 끝난 세션.
 * 결과 { key, groupId, sessionId, title, durationMin, startMs, endMs }(서버 시각) 또는 null.
 */
export function pickFocusPopup({ byGroup, nowMs, seen = [], closed = [] }) {
  const joined = joinedSessions(byGroup, nowMs);
  const live = joined.filter((s) => s.phase === 'live').sort((a, b) => a.times.endMs - b.times.endMs);
  const done = joined.filter((s) => s.phase === 'done' && seen.includes(s.key) && !closed.includes(s.key))
    .sort((a, b) => b.times.endMs - a.times.endMs);
  const pick = live[0] || done[0];
  if (!pick) return null;
  return {
    key: pick.key,
    groupId: pick.groupId,
    sessionId: pick.session.sessionId,
    title: String(pick.session.title || ''),
    durationMin: Number(pick.session.durationMin) || 0,
    startMs: pick.times.startMs,
    endMs: pick.times.endMs,
  };
}

/** 세션 시계. 끝나기 전 = 남은 시간(올림), 끝난 뒤 = '+' + 지난 시간. endTs·now는 같은 시계(이 기기 시각)로 넘긴다. */
export function focusPopupClock(endTs, now) {
  if (now >= endTs) return { ended: true, text: `+${elapsedClock(now - endTs)}` };
  return { ended: false, text: formatCountdown(endTs - now) };
}

/** 휴식 팝업의 작은 줄 */
export const focusRestLine = (clock) => (clock.ended ? '🔥 세션 끝' : `🔥 세션 ${clock.text} 남음`);

/**
 * 세션 팝업 모양.
 * timer: 켜 둔 타이머 { name, color, startTs } 또는 null. again: 이 세션 동안 타이머를 한 번이라도 켰는지(버튼 '다시').
 * 결과 { mode, name, time, label, button, action, color, waiting, live, fill }
 * - mode 'running': 큰 숫자 = 세션 시계, 작은 줄 = 내 활동 · 기록 시간, 버튼 정지. 끝난 뒤에는 초록.
 * - mode 'waiting': 타이머가 꺼져 있다. 주황, 버튼 '시작'/'다시'(활동을 고르는 칸은 화면이 붙인다).
 * - mode 'done': 타이머가 꺼진 채 세션이 끝났다. '끝!'과 '닫기'.
 */
export function focusPopupView({ title, durationMin, endTs, now, timer = null, again = false }) {
  const clock = focusPopupClock(endTs, now);
  const name = `🔥 ${title}`;
  if (timer) {
    return {
      mode: 'running', name, time: clock.text, label: `${timer.name} · ${elapsedClock(now - timer.startTs)}`,
      button: '■ 정지', action: 'stop', color: clock.ended ? FOCUS_POPUP_DONE : timer.color, waiting: false, live: true, fill: false,
    };
  }
  if (clock.ended) {
    return {
      mode: 'done', name, time: '끝!', label: `${durationMin}분 세션 종료`,
      button: '닫기', action: 'close', color: FOCUS_POPUP_DONE, waiting: false, live: false, fill: false,
    };
  }
  return {
    mode: 'waiting', name, time: clock.text, label: '',
    button: again ? '다시' : '시작', action: 'start', color: FOCUS_POPUP_WAITING, waiting: true, live: false, fill: true,
  };
}

/** 세션이 끝날 때 띄우는 작은 알림(소리·창 전환 없음) */
export function focusEndNotice(durationMin, running) {
  return {
    title: `🔥 ${durationMin}분 세션 끝!`,
    body: running ? '타이머는 계속 가요. 끊고 싶을 때 정지하세요.' : '수고했어요. 잠시 쉬어요.',
  };
}

/** 팝업의 활동 선택 칸: 보관하지 않은 학습 활동을 활동 목록 순서대로 */
export function focusPopupChoices(activities) {
  return (activities || [])
    .filter((a) => a && a.id && !a.archived)
    .map((a, index) => ({ id: a.id, name: String(a.name || ''), color: /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : '#6366f1', order: Number.isFinite(a.order) ? a.order : index }))
    .sort((a, b) => a.order - b.order)
    .map(({ id, name, color }) => ({ id, name, color }));
}

/** 마지막에 한 학습 활동(기록이 가장 늦게 끝난 것). choices에 없는 활동은 건너뛴다. 없으면 null. */
export function lastStudyActivityId(blocks, choices) {
  const ids = new Set((choices || []).map((c) => c.id));
  let best = null;
  for (const block of blocks || []) {
    if (block.kind === 'control' || !ids.has(block.activityId) || typeof block.date !== 'string') continue;
    const end = Number(block.endMin) || 0;
    if (!best || block.date > best.date || (block.date === best.date && end > best.end)) best = { date: block.date, end, id: block.activityId };
  }
  return best?.id ?? null;
}

/** 선택 칸의 값: 고른 활동 → 마지막에 한 활동 → 첫 활동 */
export function focusPopupChoice(choices, picked, last) {
  if (choices.some((c) => c.id === picked)) return picked;
  if (choices.some((c) => c.id === last)) return last;
  return choices[0]?.id ?? null;
}
