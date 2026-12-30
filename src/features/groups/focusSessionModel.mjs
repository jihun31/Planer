// 같이 집중 세션 순수 로직 (docs/intent/2026-12-10_같이-집중-세션.md)
// 문서: friendGroups/{groupId}/focusSessions/current — 그룹마다 세션 하나를 덮어쓴다(진행 중인 세션은 1개).
//       friendGroups/{groupId}/focusParticipants/{uid} — 참가자마다 문서 하나. sessionId가 지금 세션과 같아야 참가자다.
// 시작·종료 시각은 서버 시각(createdAt) + 정해 둔 초로 계산한다. 경과 시간은 각자 화면에서 계산하고 저장하지 않는다.
import { PET_IDS } from '../pet/petModel.mjs';

const MIN_MS = 60 * 1000;
export const FOCUS_LENGTHS = [25, 40, 50, 90];
export const FOCUS_TITLE_MAX = 20;
export const FOCUS_CHAT_MAX = 100;
// 한 번에 올리는 이모지 수 상한(연타를 0.4초씩 모아 쓴다, 규칙도 같은 값)
export const FOCUS_EMOJI_BURST_MAX = 50;
// 친구 화면에서 한 번에 띄우는 이모지 수 상한(참가자마다)
export const EMOJI_FLOAT_TAIL = 30;
const MAX_START_OFFSET_SEC = 24 * 60 * 60;
const FOCUS_STAGES = 5;
export const FOCUS_EMOJIS = ['🔥', '👏', '☕', '✨', '💪', '😴'];
export const FOCUS_START_CHOICES = [
  { id: 'now', label: '지금 바로', minutes: 0 },
  { id: '5', label: '5분 후', minutes: 5 },
  { id: '10', label: '10분 후', minutes: 10 },
  { id: 'custom', label: '직접 입력' },
];
// 테마는 데이터로 둔다. 그림은 FocusScene.jsx, 단계 연출은 focus-session.css, 저장할 수 있는 id는 firestore.rules에도 있다.
export const FOCUS_THEMES = [
  {
    id: 'campfire', label: '호숫가 모닥불', hint: '랜턴이 켜지고 불꽃이 커져요', icon: '🔥',
    waiting: '점화 대기', unit: '랜턴', counter: '개', reward: '랜턴 5개 🏮', rewardNote: '모두 밝혔어요',
    startNote: '시작하면 모닥불이 켜져요.', lobbyCaption: '꺼진 모닥불이 시작을 기다려요',
    liveCaptions: [
      { color: '#fbbf24', text: '랜턴 = 지난 시간만큼 하나씩 켜져요' },
      { color: '#f97316', text: '불꽃 = 시간이 쌓이고 함께 집중할수록 커져요 (쉬어도 꺼지지 않아요)' },
    ],
  },
  {
    id: 'garden', label: '꽃피는 언덕', hint: '언덕에 꽃밭이 번져요', icon: '🌸',
    waiting: '꽃이 피기 전', unit: '꽃밭', counter: '곳', reward: '꽃밭 5곳 🌸', rewardNote: '활짝 피었어요',
    startNote: '시작하면 꽃이 피기 시작해요.', lobbyCaption: '언덕이 꽃필 때를 기다려요',
    liveCaptions: [{ color: '#f472b6', text: '꽃밭 = 지난 시간만큼 한 곳씩 피어요' }],
  },
  {
    id: 'train', label: '새벽 기차 여행', hint: '역마다 도장을 받아요', icon: '🚂',
    waiting: '출발 대기', unit: '역', counter: '곳', reward: '도장 5개 🎫', rewardNote: '종착역에 도착했어요',
    startNote: '시작하면 기차가 출발해요.', lobbyCaption: '기차가 출발을 기다려요',
    liveCaptions: [
      { color: '#38bdf8', text: '역 = 지난 시간만큼 한 곳씩 도착해요 (도착할 때마다 승차권에 도장)' },
      { color: '#f59e0b', text: '속도 = 함께 집중할수록 빨라져요 (쉬어도 멈추지 않아요)' },
    ],
  },
];

/** 저장된 테마 id → 테마. 모르는 id는 첫 테마(모닥불)로 보여 준다. */
export const focusThemeOf = (id) => FOCUS_THEMES.find((t) => t.id === id) || FOCUS_THEMES[0];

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

/** 직접 입력한 길이(분) 검사: 1분 이상 정수, 입력칸이 4자리라 9999분까지(규칙도 같은 값). 문제가 없으면 '' */
export function focusLengthError(raw) {
  const text = String(raw ?? '').trim();
  if (!/^\d{1,4}$/.test(text)) return '길이는 분 단위 숫자로 적어 주세요.';
  if (Number(text) < 1) return '길이는 1분 이상으로 정해 주세요.';
  return '';
}

/**
 * 시작 시점 → 지금부터 몇 초 뒤인지. 직접 입력은 지금부터 몇 분 뒤(숫자, 1분 이상 24시간 안).
 * 결과 { sec, error } — error가 있으면 sec는 null.
 */
export function focusStartOffset(choiceId, minutesText) {
  const choice = FOCUS_START_CHOICES.find((c) => c.id === choiceId);
  if (!choice) return { sec: null, error: '시작 시점을 골라 주세요.' };
  if (choice.id !== 'custom') return { sec: choice.minutes * 60, error: '' };
  const text = String(minutesText ?? '').trim();
  if (!/^\d{1,4}$/.test(text)) return { sec: null, error: '시작은 지금부터 몇 분 뒤인지 숫자로 적어 주세요.' };
  const sec = Number(text) * 60;
  if (sec < 60) return { sec: null, error: '시작은 1분 뒤부터 정할 수 있어요. 바로 시작은 "지금 바로"를 골라 주세요.' };
  if (sec > MAX_START_OFFSET_SEC) return { sec: null, error: '시작은 지금부터 24시간(1440분) 안으로 정해 주세요.' };
  return { sec, error: '' };
}

function sharedPet(pet) {
  const petType = PET_IDS.includes(pet?.type) ? pet.type : null;
  const stage = Math.floor(Number(pet?.stage));
  return { petType, petStage: petType ? (Number.isFinite(stage) ? Math.max(0, Math.min(5, stage)) : 0) : null };
}

/** 세션 문서. notify = 친구들에게 알릴지(기본 켜짐). pet은 방장의 { type, stage }(알림 그림) 또는 null. */
export function focusSessionDoc({ sessionId, title, theme, hostUid, hostName, durationMin, startOffsetSec, notify = true, pet = null, prevSessionId = null, ts }) {
  return {
    sessionId,
    title: String(title).trim().slice(0, FOCUS_TITLE_MAX),
    theme: focusThemeOf(theme).id,
    hostUid,
    hostName: String(hostName || '').trim().slice(0, 30),
    durationMin: Math.floor(durationMin),
    startOffsetSec: Math.max(0, Math.floor(startOffsetSec)),
    notify: Boolean(notify),
    ...sharedPet(pet),
    prevSessionId,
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
    emojiCount: 0,
    note: '',
    vote: '',
    updatedAt: ts,
  };
}

export const normalizeFocusChat = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, FOCUS_CHAT_MAX);

/** 끝난 세션의 '서로 한마디' 채팅 한 줄(focusChat/{자동 ID}). 세션마다 쌓이고 sessionId로 거른다. */
export function focusChatDoc({ uid, sessionId, text, ts }) {
  return { uid, sessionId, text: normalizeFocusChat(text), createdAt: ts };
}

/** 지금 세션의 채팅만, 보낸 순서대로(서버 시각이 아직 없는 내 메시지는 맨 뒤) */
export function focusChatLog(messages, sessionId) {
  return (messages || [])
    .filter((m) => m.sessionId === sessionId)
    .sort((a, b) => (millisOf(a.createdAt) ?? Infinity) - (millisOf(b.createdAt) ?? Infinity) || String(a.id).localeCompare(String(b.id)));
}

/**
 * 친구가 던진 이모지를 띄울 키. 참가자 문서의 emojiCount가 늘어난 만큼 새 키가 생긴다(연타한 수만큼 떠오른다).
 * 내 이모지는 누르는 즉시 내 화면에서 띄우므로 뺀다. 키는 'uid:번호', 그림은 그 참가자의 마지막 emoji.
 * 참가자마다 최근 EMOJI_FLOAT_TAIL개까지만 띄운다.
 */
export function emojiFloatKeys(participants, myUid) {
  const keys = [];
  for (const p of participants) {
    const count = Math.floor(Number(p.emojiCount) || 0);
    if (p.uid === myUid || !p.emoji || count <= 0) continue;
    for (let i = Math.max(1, count - EMOJI_FLOAT_TAIL + 1); i <= count; i += 1) keys.push(`${p.uid}:${i}`);
  }
  return keys;
}

/**
 * 세션의 서버 기준 시각(ms). createdAt이 아직 없으면 null.
 * 시작 = 바로 시작을 눌렀으면 그 시각(startedAt), 아니면 createdAt + startOffsetSec. 길이는 시작부터 잰다.
 */
export function focusSessionTimes(session) {
  const createdMs = millisOf(session?.createdAt);
  if (createdMs == null) return null;
  const startMs = millisOf(session.startedAt) ?? createdMs + (Number(session.startOffsetSec) || 0) * 1000;
  const endMs = startMs + (Number(session.durationMin) || 0) * MIN_MS;
  return { startMs, endMs, durationMs: endMs - startMs };
}

/**
 * 'none' 세션 없음 | 'lobby' 시작 전 | 'live' 진행 중 | 'done' 끝남.
 * 끝난 세션은 저절로 닫히지 않는다: 누가 '한 번 더'·새 세션으로 덮어쓰거나 참가자가 모두 나가야 사라진다.
 */
export function focusPhase(session, nowMs) {
  const t = focusSessionTimes(session);
  if (!t) return 'none';
  if (nowMs < t.startMs) return 'lobby';
  if (nowMs < t.endMs) return 'live';
  return 'done';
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

/** 장면 단계(0~5): 지난 시간이 5분의 1씩 쌓일 때마다 하나(랜턴·꽃밭·역). 5는 완주. */
export function focusStage(session, nowMs) {
  const t = focusSessionTimes(session);
  if (!t || t.durationMs <= 0) return 0;
  return Math.max(0, Math.min(FOCUS_STAGES, Math.floor(((nowMs - t.startMs) / t.durationMs) * FOCUS_STAGES)));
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
 * pieces: 실제로 기록한 구간들 [시작, 끝]. 주지 않으면 시작부터 지금까지다.
 */
export function stoppedRunCredit({ prevRunStart, nextRunStart, participant, session, nowMs, pieces = [[prevRunStart, nowMs]] }) {
  if (prevRunStart == null || prevRunStart === nextRunStart) return null;
  if (!participant || !session || participant.sessionId !== session.sessionId) return null;
  if (participant.countedRunStart === prevRunStart) return null;
  const times = focusSessionTimes(session);
  const addMs = pieces.reduce((sum, [start, end]) => sum + inSessionMs(start, end, times, millisOf(participant.joinedAt)), 0);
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
  if (phase === 'done') return `완주 · ${focus.focusedMin}분 집중`;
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

/**
 * 끝난 세션의 '한 번 더'. 가장 먼저 누른 참가자(againAt이 가장 이른 사람)가 다음 세션의 길이·시작 시간을 정해 열고,
 * 뒤에 누른 사람은 그 세션이 열리면 자동으로 참가한다(shouldAutoJoin). planner = 정하는 사람의 참가자 문서 또는 null.
 */
export function focusAgain(participants) {
  const pressed = participants
    .filter((p) => p.vote === 'again')
    .sort((a, b) => (millisOf(a.againAt) ?? Infinity) - (millisOf(b.againAt) ?? Infinity) || String(a.uid).localeCompare(String(b.uid)));
  return { planner: pressed[0] || null, count: pressed.length };
}

/** 앱 전체 훅이 다시 계산해야 할 다음 시각(시작·종료). 1초마다 앱 전체를 다시 그리지 않으려고 이 시각에만 깨운다. 없으면 null. */
export function nextFocusEventMs(sessions, nowMs) {
  let next = null;
  for (const session of sessions) {
    const t = focusSessionTimes(session);
    if (!t) continue;
    for (const mark of [t.startMs, t.endMs]) if (mark > nowMs && (next == null || mark < next)) next = mark;
  }
  return next;
}

/** '한 번 더'로 연 세션에 자동으로 참가할지: 이전 세션에서 '한 번 더'를 누른 사람 */
export function shouldAutoJoin({ session, myParticipant, nowMs }) {
  if (!session?.prevSessionId || !myParticipant) return false;
  if (myParticipant.sessionId !== session.prevSessionId || myParticipant.vote !== 'again') return false;
  const phase = focusPhase(session, nowMs);
  return phase === 'lobby' || phase === 'live';
}

/** 알림을 띄울 세션인지: 남이 열었고, 아직 끝나지 않았고, 나는 참가하지 않았다(이어 여는 세션에 자동 참가할 사람도 뺀다). */
export function shouldAlertFocus({ session, myUid, myParticipant, nowMs }) {
  if (!session || session.hostUid === myUid || session.notify === false) return false; // notify가 없는 예전 세션은 알린다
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

/**
 * 떠오르는 이모지의 자리(장면 %): 키('누구:번호')의 번호를 R2 저불일치 수열에 넣어 가로·세로로 고르게 흩는다.
 * 연달아 던진 이모지는 서로 멀리 떨어지고, 사람마다 수열의 시작점이 달라 같은 번호끼리 겹치지 않는다.
 */
export function focusFloatSpot(id) {
  const [who = '', num = '0'] = String(id).split(':');
  let salt = 0;
  for (const ch of who) salt = (salt * 31 + ch.charCodeAt(0)) % 9973;
  const n = (Number(num) || 0) + salt;
  const frac = (x) => x - Math.floor(x);
  return { left: 6 + frac(0.5 + n * 0.7548776662466927) * 84, bottom: 6 + frac(0.5 + n * 0.5698402909980532) * 64 };
}

// ── 자리 배치(가운데 장면을 둘러앉기). x는 장면 가로 %, b는 아래에서 %. 앞줄 4자리 → 뒷줄 ──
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
