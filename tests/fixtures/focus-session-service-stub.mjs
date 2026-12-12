// 같이 집중 세션 DOM 테스트용 인메모리 스텁 (focusSessionService.js와 같은 내보내기, 규칙과 같은 조건)
import { focusChatDoc, focusChatLog, focusJoinDoc, focusPhase, focusSessionDoc } from '../../src/features/groups/focusSessionModel.mjs';

const tsOf = (ms) => ({ toMillis: () => ms, seconds: Math.floor(ms / 1000) });
const groups = new Map(); // groupId -> { session, participants: Map, chat: [] }
const listeners = new Set(); // { groupId, fn }
let seq = 1;

const stateOf = (groupId) => {
  if (!groups.has(groupId)) groups.set(groupId, { session: null, participants: new Map(), chat: [] });
  return groups.get(groupId);
};
function emit(groupId) {
  const g = stateOf(groupId);
  for (const l of listeners) {
    if (l.groupId !== groupId) continue;
    l.fn('session', g.session ? { ...g.session, id: 'current' } : null);
    if (l.chatSessionId) l.fn(focusChatLog(g.chat, l.chatSessionId));
    else {
      l.fn('session', g.session ? { ...g.session, id: 'current' } : null);
      l.fn('participants', [...g.participants.values()].map((p) => ({ ...p, id: p.uid })));
    }
  }
}
const denied = () => { throw new Error('권한이 없어요(permission-denied).'); };

export function subscribeFocusSession(groupId, onData) {
  const listener = { groupId, fn: onData };
  listeners.add(listener);
  queueMicrotask(() => emit(groupId));
  return () => listeners.delete(listener);
}

export async function openFocusSession(groupId, { uid, hostName, title, theme, durationMin, startOffsetSec, notify, showSubject, pet, replaceSessionId = null, again = false }) {
  const g = stateOf(groupId);
  if ((g.session?.sessionId ?? null) !== replaceSessionId) {
    throw Object.assign(new Error('방금 다른 친구가 새 세션을 열었어요.'), { code: 'focus-open-taken' });
  }
  const phase = focusPhase(g.session, Date.now());
  if (phase === 'lobby' || phase === 'live') denied();
  const me = g.participants.get(uid);
  if (again && !(me?.sessionId === replaceSessionId && me.vote === 'again')) denied();
  const ts = tsOf(Date.now());
  const sessionId = `sess-${seq++}`;
  const prevSessionId = again ? replaceSessionId : null;
  g.session = focusSessionDoc({ sessionId, title, theme, hostUid: uid, hostName, durationMin, startOffsetSec, notify, pet, prevSessionId, ts });
  g.participants.set(uid, focusJoinDoc({ uid, sessionId, showSubject, ts }));
  g.chat = g.chat.filter((m) => m.sessionId === sessionId);
  emit(groupId);
  return 0;
}

export function subscribeFocusChat(groupId, sessionId, onData) {
  const listener = { groupId, chatSessionId: sessionId, fn: onData };
  listeners.add(listener);
  queueMicrotask(() => emit(groupId));
  return () => listeners.delete(listener);
}

export async function sendFocusChat(groupId, { uid, sessionId, text }) {
  const g = stateOf(groupId);
  if (g.session?.sessionId !== sessionId || focusPhase(g.session, Date.now()) !== 'done') denied();
  if (g.participants.get(uid)?.sessionId !== sessionId) denied();
  const message = focusChatDoc({ uid, sessionId, text, ts: tsOf(Date.now()) });
  if (!message.text) denied();
  g.chat.push({ ...message, id: `m${seq++}` });
  emit(groupId);
}

export async function throwFocusEmoji(groupId, uid, emoji, count) {
  const g = stateOf(groupId);
  const prev = g.participants.get(uid);
  if (!prev || count < 1 || count > 50) denied();
  const ts = tsOf(Date.now());
  g.participants.set(uid, { ...prev, emoji, emojiAt: ts, emojiCount: (prev.emojiCount || 0) + count, updatedAt: ts });
  emit(groupId);
}

export async function startFocusNow(groupId, sessionId) {
  const g = stateOf(groupId);
  if (g.session?.sessionId !== sessionId || focusPhase(g.session, Date.now()) !== 'lobby') denied();
  g.session = { ...g.session, startedAt: tsOf(Date.now()) };
  emit(groupId);
  return 0;
}

export async function cancelFocusSession(groupId) {
  stateOf(groupId).session = null;
  emit(groupId);
}

export async function joinFocusSession(groupId, { uid, sessionId, showSubject }) {
  const g = stateOf(groupId);
  if (g.session?.sessionId !== sessionId || !['lobby', 'live'].includes(focusPhase(g.session, Date.now()))) denied();
  if (g.participants.get(uid)?.sessionId === sessionId) denied();
  g.participants.set(uid, focusJoinDoc({ uid, sessionId, showSubject, ts: tsOf(Date.now()) }));
  emit(groupId);
  return 0;
}

export async function leaveFocusSession(groupId, uid, sessionId) {
  const g = stateOf(groupId);
  g.participants.delete(uid);
  const closed = g.session?.sessionId === sessionId && ![...g.participants.values()].some((p) => p.sessionId === sessionId);
  if (closed) g.session = null;
  emit(groupId);
  return closed;
}

export async function updateMyFocus(groupId, uid, change) {
  const g = stateOf(groupId);
  const prev = g.participants.get(uid);
  if (!prev) denied();
  const ts = tsOf(Date.now());
  const next = { ...prev, ...change, updatedAt: ts };
  if ('vote' in change) {
    if (change.vote === 'again' && focusPhase(g.session, Date.now()) !== 'done') denied();
    next.againAt = change.vote === 'again' ? ts : null;
  }
  g.participants.set(uid, next);
  emit(groupId);
}

/** 테스트용: 세션과 참가 시각을 minutes분 앞으로 당겨 시간이 흐른 것처럼 만든다. */
export function __shiftFocus(groupId, minutes) {
  const g = stateOf(groupId);
  const back = (ts) => (ts ? tsOf(ts.toMillis() - minutes * 60 * 1000) : ts);
  if (g.session) g.session = { ...g.session, createdAt: back(g.session.createdAt), startedAt: back(g.session.startedAt) };
  for (const [uid, p] of g.participants) g.participants.set(uid, { ...p, joinedAt: back(p.joinedAt) });
  emit(groupId);
}

export const __focusSession = (groupId) => stateOf(groupId).session;
