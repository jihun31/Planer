// 같이 집중 세션 순수 로직 (docs/intent/2026-12-10_같이-집중-세션.md)
// 문서: friendGroups/{groupId}/focusSessions/current — 그룹마다 세션 하나를 덮어쓴다(진행 중인 세션은 1개).
//       friendGroups/{groupId}/focusParticipants/{uid} — 참가자마다 문서 하나. sessionId가 지금 세션과 같아야 참가자다.
// 시작·종료 시각은 서버 시각(createdAt) + 정해 둔 초로 계산한다. 경과 시간은 각자 화면에서 계산하고 저장하지 않는다.
import { PET_IDS } from '../pet/petModel.mjs';

const MIN_MS = 60 * 1000;
export const FOCUS_LENGTHS = [25, 40, 50, 90];
const FOCUS_MIN_LENGTH = 5;
const FOCUS_MAX_LENGTH = 180;
export const FOCUS_TITLE_MAX = 20;
export const FOCUS_NOTE_MAX = 40;
export const FOCUS_BREAK_MS = 5 * MIN_MS;
// 쉬는 시간이 끝나고 이만큼 안에서만 '한 번 더' 새 세션을 연다(몇 시간 뒤 앱을 켠 사람이 세션을 여는 일을 막는다).
const ROLLOVER_WINDOW_MS = 2 * MIN_MS;
const MAX_START_OFFSET_SEC = 24 * 60 * 60;
const MAX_LOGS = 5;
export const FOCUS_EMOJIS = ['🔥', '👏', '☕', '✨', '💪', '😴'];
export const FOCUS_START_CHOICES = [
  { id: 'now', label: '지금 바로', minutes: 0 },
  { id: '5', label: '5분 후', minutes: 5 },
  { id: '10', label: '10분 후', minutes: 10 },
  { id: 'custom', label: '직접 입력' },
];
// 테마는 데이터로 둔다. ready=false는 "준비 중"으로 잠긴 자리만 보인다. 새 테마는 여기와 화면 컴포넌트 표에 더한다.
export const FOCUS_THEMES = [
  { id: 'campfire', label: '모닥불', hint: '장작이 쌓이고 불꽃이 커져요', icon: '🔥', ready: true },
  { id: 'tower', label: '탑 쌓기', hint: '준비 중', icon: '🗼', ready: false },
  { id: 'meteor', label: '별똥별', hint: '준비 중', icon: '🌠', ready: false },
];

export function millisOf(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value.toMillis === 'function') return value.toMillis();
  if (value && typeof value.seconds === 'number') return value.seconds * 1000;
  return null;
}

/** 세션 이름 검사. 문제가 없으면 '' */
export function focusTitleError(title) {
  const text = String(title ?? '').trim();
  if (!text) return '세션 이름을 적어 주세요.';
  if (text.length > FOCUS_TITLE_MAX) return `세션 이름은 ${FOCUS_TITLE_MAX}자까지예요.`;
  return '';
}

/** 직접 입력한 길이(분) 검사. 문제가 없으면 '' */
export function focusLengthError(raw) {
  const text = String(raw ?? '').trim();
  if (!/^\d{1,3}$/.test(text)) return '길이는 분 단위 숫자로 적어 주세요.';
  const minutes = Number(text);
  if (minutes < FOCUS_MIN_LENGTH || minutes > FOCUS_MAX_LENGTH) return `길이는 ${FOCUS_MIN_LENGTH}~${FOCUS_MAX_LENGTH}분 사이로 정해 주세요.`;
  return '';
}

/**
 * 시작 시점 → 지금부터 몇 초 뒤인지. 직접 입력은 'HH:MM'(이 기기 시계 기준 다음에 오는 그 시각, 24시간 안).
 * 결과 { sec, error } — error가 있으면 sec는 null.
 */
export function focusStartOffset(choiceId, clock, now = new Date()) {
  const choice = FOCUS_START_CHOICES.find((c) => c.id === choiceId);
  if (!choice) return { sec: null, error: '시작 시점을 골라 주세요.' };
  if (choice.id !== 'custom') return { sec: choice.minutes * 60, error: '' };
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(clock ?? '').trim());
  const hour = match ? Number(match[1]) : NaN;
  const minute = match ? Number(match[2]) : NaN;
  if (!match || hour > 23 || minute > 59) return { sec: null, error: '시작 시각을 21:30처럼 적어 주세요.' };
  const target = new Date(now.getTime());
  target.setHours(hour, minute, 0, 0);
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
  const sec = Math.round((target.getTime() - now.getTime()) / 1000);
  if (sec > MAX_START_OFFSET_SEC) return { sec: null, error: '시작 시각은 지금부터 24시간 안으로 정해 주세요.' };
  return { sec, error: '' };
}

function sharedPet(pet) {
  const petType = PET_IDS.includes(pet?.type) ? pet.type : null;
  const stage = Math.floor(Number(pet?.stage));
  return { petType, petStage: petType ? (Number.isFinite(stage) ? Math.max(0, Math.min(5, stage)) : 0) : null };
}

/** 세션 문서. pet은 방장의 { type, stage }(알림 그림) 또는 null. */
export function focusSessionDoc({ sessionId, title, hostUid, hostName, durationMin, startOffsetSec, pet = null, prevSessionId = null, ts }) {
  return {
    sessionId,
    title: String(title).trim().slice(0, FOCUS_TITLE_MAX),
    theme: 'campfire',
    hostUid,
    hostName: String(hostName || '').trim().slice(0, 30),
    durationMin: Math.floor(durationMin),
    startOffsetSec: Math.max(0, Math.floor(startOffsetSec)),
    ...sharedPet(pet),
    prevSessionId,
    createdAt: ts,
  };
}

/** '한 번 더' 투표로 이어 여는 세션: 이름·길이·방장은 그대로, 바로 시작 */
export function rolloverSessionDoc(prev, sessionId, ts) {
  return {
    ...prev,
    sessionId,
    startOffsetSec: 0,
    prevSessionId: prev.sessionId,
    createdAt: ts,
  };
}

/** 참가할 때 쓰는 내 참가자 문서 */
export function focusJoinDoc({ uid, sessionId, showSubject = true, ts }) {
  return {
    uid,
    sessionId,
    showSubject: Boolean(showSubject),
    joinedAt: ts,
    focusSec: 0,
    countedRunStart: null,
    emoji: '',
    emojiAt: null,
    note: '',
    vote: '',
    updatedAt: ts,
  };
}

export const normalizeFocusNote = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, FOCUS_NOTE_MAX);

/** 세션의 서버 기준 시각(ms). createdAt이 아직 없으면 null */
export function focusSessionTimes(session) {
  const createdMs = millisOf(session?.createdAt);
  if (createdMs == null) return null;
  const startMs = createdMs + (Number(session.startOffsetSec) || 0) * 1000;
  const endMs = startMs + (Number(session.durationMin) || 0) * MIN_MS;
  return { startMs, endMs, breakEndMs: endMs + FOCUS_BREAK_MS, durationMs: endMs - startMs };
}

/** 'none' 세션 없음 | 'lobby' 시작 전 | 'live' 진행 중 | 'break' 끝나고 5분 쉬는 시간 | 'closed' 다 끝남 */
export function focusPhase(session, nowMs) {
  const t = focusSessionTimes(session);
  if (!t) return 'none';
  if (nowMs < t.startMs) return 'lobby';
  if (nowMs < t.endMs) return 'live';
  if (nowMs < t.breakEndMs) return 'break';
  return 'closed';
}

/** 'MM:SS'(1시간 이상이면 'H:MM:SS') — 남은 시간·시작까지 */
export function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** 장작 단수(1~5): 지난 시간만큼 한 단씩. 시작 전에도 장작 한 단은 놓여 있다. */
export function focusLogCount(session, nowMs) {
  const t = focusSessionTimes(session);
  if (!t || t.durationMs <= 0) return 1;
  const elapsed = Math.max(0, Math.min(t.durationMs, nowMs - t.startMs));
  return Math.max(1, Math.min(MAX_LOGS, Math.ceil((elapsed / t.durationMs) * MAX_LOGS)));
}

/**
 * 불꽃 크기(0~1). 점화 전이면 0. 점화 뒤에는 집중 중인 참가자 비율에 따라 0.42~1 —
 * 모두 쉬어도 꺼지지 않고 최소 불씨가 남는다. glow는 불빛 번짐 세기.
 */
export function focusFlame(focusing, joined, lit) {
  if (!lit) return { ratio: 0, scale: 0, glow: 0 };
  const ratio = joined > 0 ? Math.max(0, Math.min(1, focusing / joined)) : 0;
  return { ratio, scale: 0.42 + 0.58 * ratio, glow: 0.25 + 0.75 * ratio };
}

/** [fromMs, toMs] 구간 중 세션 안(합류 시각·시작 시각 이후 ~ 종료 시각)에 든 ms */
function inSessionMs(fromMs, toMs, times, joinedMs) {
  if (!times) return 0;
  const lo = Math.max(fromMs, times.startMs, joinedMs ?? times.startMs);
  const hi = Math.min(toMs, times.endMs);
  return Math.max(0, hi - lo);
}

/**
 * 참가자 한 명의 지금 상태. presence는 effectiveMemberPresence 결과, runStartMs는 presence의 sessionStartedAt.
 * - 집중 판정 = 학습 타이머가 켜져 있는지(presence.studying). 끊긴 presence는 쉬는 중으로 본다.
 * - 집중한 시간 = 저장된 지난 집중(focusSec, 타이머를 끌 때 본인 앱이 더한다) + 지금 켠 타이머의 세션 안 구간.
 */
export function participantFocus({ participant, presence, runStartMs, times, nowMs }) {
  const joinedMs = millisOf(participant?.joinedAt) ?? times?.startMs ?? nowMs;
  const studying = Boolean(presence?.studying);
  const counted = runStartMs != null && runStartMs === participant?.countedRunStart;
  const runningMs = studying && runStartMs != null && !counted ? inSessionMs(runStartMs, nowMs, times, joinedMs) : 0;
  const focusedMs = (Number(participant?.focusSec) || 0) * 1000 + runningMs;
  const lateMs = times ? Math.max(0, joinedMs - times.startMs) : 0;
  return {
    state: studying ? 'focus' : 'away',
    focusedMs,
    focusedMin: Math.floor(focusedMs / MIN_MS),
    lateMs,
    late: lateMs > 0,
  };
}

/**
 * 내 학습 타이머가 꺼지거나 다른 타이머로 바뀌었을 때 내 참가자 문서에 더할 집중 시간.
 * 같은 타이머를 두 번 세지 않게 countedRunStart에 그 타이머의 시작 시각을 남긴다. 더할 게 없으면 null.
 */
export function stoppedRunCredit({ prevRunStart, nextRunStart, participant, session, nowMs }) {
  if (prevRunStart == null || prevRunStart === nextRunStart) return null;
  if (!participant || !session || participant.sessionId !== session.sessionId) return null;
  if (participant.countedRunStart === prevRunStart) return null;
  const times = focusSessionTimes(session);
  const addMs = inSessionMs(prevRunStart, nowMs, times, millisOf(participant.joinedAt));
  if (addMs < 1000) return null;
  const maxSec = (Number(session.durationMin) || 0) * 60;
  return {
    focusSec: Math.min(maxSec, (Number(participant.focusSec) || 0) + Math.floor(addMs / 1000)),
    countedRunStart: prevRunStart,
  };
}

/** 이름표 아래 한 줄. 과목 공개면 활동명이 "집중 중" 자리에 들어간다. 쉬는 사람은 "잠깐 쉬는 중"으로만. */
export function seatStatus({ phase, joined, focus, activityName = '', showSubject = true }) {
  if (phase === 'lobby') return joined ? '준비 완료' : '아직 안 옴';
  if (!joined) return '';
  if (phase === 'break' || phase === 'closed') return `완주 · ${focus.focusedMin}분 집중`;
  if (focus.state === 'away') return '잠깐 쉬는 중';
  const subject = showSubject ? String(activityName || '').trim() : '';
  return `${subject || (focus.late ? '중간 합류' : '집중 중')} · ${focus.focusedMin}분째`;
}

/** 지금 세션의 참가자(sessionId가 같은 문서)만, 합류한 순서대로 */
export function sessionParticipants(participants, session) {
  if (!session) return [];
  return (participants || [])
    .filter((p) => p.sessionId === session.sessionId)
    .sort((a, b) => (millisOf(a.joinedAt) ?? Infinity) - (millisOf(b.joinedAt) ?? Infinity) || String(a.uid).localeCompare(String(b.uid)));
}

/** "다음 세션도 할래?" 투표 집계. 참가자의 과반이 '한 번 더'면 again=true */
export function focusVotes(participants) {
  const yes = participants.filter((p) => p.vote === 'again').length;
  const no = participants.filter((p) => p.vote === 'stop').length;
  return { yes, no, majority: participants.length > 0 && yes * 2 > participants.length };
}

/**
 * 쉬는 시간이 끝났을 때 내가 이어서 새 세션을 열어야 하는지.
 * '한 번 더'를 고른 참가자 누구나 열 수 있다(먼저 연 사람만 성공하게 트랜잭션으로 쓴다).
 */
export function shouldRollover({ session, participants, myUid, nowMs }) {
  const t = focusSessionTimes(session);
  if (!t || nowMs < t.breakEndMs || nowMs >= t.breakEndMs + ROLLOVER_WINDOW_MS) return false;
  const list = sessionParticipants(participants, session);
  const me = list.find((p) => p.uid === myUid);
  return me?.vote === 'again' && focusVotes(list).majority;
}

/**
 * 앱 전체 훅이 다시 계산해야 할 다음 시각(시작·종료·쉬는 시간 끝). 1초마다 앱 전체를 다시 그리지 않으려고
 * 이 시각에만 깨운다. 이어 열기를 기다리는 동안(쉬는 시간이 끝난 뒤 2분)은 5초마다 다시 시도한다. 없으면 null.
 */
export function nextFocusEventMs(sessions, nowMs) {
  let next = null;
  for (const session of sessions) {
    const t = focusSessionTimes(session);
    if (!t) continue;
    const marks = [t.startMs, t.endMs, t.breakEndMs, t.breakEndMs + ROLLOVER_WINDOW_MS];
    if (nowMs >= t.breakEndMs && nowMs < t.breakEndMs + ROLLOVER_WINDOW_MS) marks.push(nowMs + 5000);
    for (const mark of marks) if (mark > nowMs && (next == null || mark < next)) next = mark;
  }
  return next;
}

/** 이어 연 세션에 자동으로 참가할지: 이전 세션에 '한 번 더'를 골랐던 사람 */
export function shouldAutoJoin({ session, myParticipant, nowMs }) {
  if (!session?.prevSessionId || !myParticipant) return false;
  if (myParticipant.sessionId !== session.prevSessionId || myParticipant.vote !== 'again') return false;
  const phase = focusPhase(session, nowMs);
  return phase === 'lobby' || phase === 'live';
}

/** 알림을 띄울 세션인지: 남이 열었고, 아직 끝나지 않았고, 나는 참가하지 않았다(이어 여는 세션에 자동 참가할 사람도 뺀다). */
export function shouldAlertFocus({ session, myUid, myParticipant, nowMs }) {
  if (!session || session.hostUid === myUid) return false;
  const phase = focusPhase(session, nowMs);
  if (phase !== 'lobby' && phase !== 'live') return false;
  if (myParticipant?.sessionId === session.sessionId) return false;
  return !shouldAutoJoin({ session, myParticipant, nowMs });
}

/** 알림 한 줄(Windows 알림 120자 제한 안) */
export function focusAlertText(session, nowMs, formatClock) {
  const t = focusSessionTimes(session);
  const when = !t || t.startMs <= nowMs + 30 * 1000 ? '지금 시작' : `${formatClock(t.startMs)} 시작`;
  return `🔥 ${session.hostName || '친구'}님이 '${session.title}' 같이 집중을 열었어요 · ${session.durationMin}분 · ${when}`;
}

// ── 자리 배치(A: 모닥불 둘러앉기). x는 장면 가로 %, b는 아래에서 %. 앞줄 4자리 → 뒷줄 ──
const FRONT = { wide: [{ x: 31, b: 5 }, { x: 69, b: 5 }, { x: 14, b: 22 }, { x: 86, b: 22 }],
  narrow: [{ x: 29, b: 3 }, { x: 71, b: 3 }, { x: 19, b: 38 }, { x: 81, b: 38 }] };
const BACK = {
  wide: { 1: [50], 2: [36, 64], 3: [32, 50, 68] },
  narrow: { 1: [50], 2: [39, 61] },
};
const BACK_BOTTOM = { wide: 54, narrow: 56 };
const MAX_SEATS = { wide: 7, narrow: 6 };

/**
 * 자리 n개. narrow는 좁은 폭(모바일) 배치. 자리보다 사람이 많으면 앞에서부터 앉히고 나머지는 overflow 수로 돌려준다.
 * 앞줄 펫 폭 16%(좁은 폭 25%), 뒷줄 13%(좁은 폭 20%) 기준으로 같은 줄끼리 겹치지 않는다(focus-session.css와 같은 값).
 */
export function seatSlots(count, narrow = false) {
  const key = narrow ? 'narrow' : 'wide';
  const shown = Math.max(0, Math.min(count, MAX_SEATS[key]));
  const front = FRONT[key].slice(0, Math.min(4, shown)).map((s) => ({ ...s, back: false }));
  const backCount = shown - front.length;
  const back = backCount > 0 ? BACK[key][backCount].map((x) => ({ x, b: BACK_BOTTOM[key], back: true })) : [];
  return { slots: [...front, ...back], overflow: Math.max(0, count - shown) };
}
