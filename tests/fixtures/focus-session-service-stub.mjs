// 같이 집중 세션 DOM 테스트용 인메모리 스텁 (focusSessionService.js와 같은 내보내기, 규칙과 같은 조건)
import { focusJoinDoc, focusPhase, focusSessionDoc, normalizeFocusNote, rolloverSessionDoc } from '../../src/features/groups/focusSessionModel.mjs';

const tsOf = (ms) => ({ toMillis: () => ms, seconds: Math.floor(ms / 1000) });
const groups = new Map(); // groupId -> { session, participants: Map }
const listeners = new Set(); // { groupId, fn }
let seq = 1;

const stateOf = (groupId) => {
  if (!groups.has(groupId)) groups.set(groupId, { session: null, participants: new Map() });
  return groups.get(groupId);
};
function emit(groupId) {
  const g = stateOf(groupId);
  for (const l of listeners) {
    if (l.groupId !== groupId) continue;
    l.fn('session', g.session ? { ...g.session, id: 'current' } : null);
    l.fn('participants', [...g.participants.values()].map((p) => ({ ...p, id: p.uid })));
  }
}
const denied = () => { throw new Error('권한이 없어요(permission-denied).'); };

export function subscribeFocusSession(groupId, onData) {
  const listener = { groupId, fn: onData };
  listeners.add(listener);
  queueMicrotask(() => emit(groupId));
  return () => listeners.delete(listener);
}

export async function openFocusSession(groupId, { uid, hostName, title, durationMin, startOffsetSec, showSubject, pet }) {
  const g = stateOf(groupId);
  const phase = focusPhase(g.session, Date.now());
  if (phase === 'lobby' || phase === 'live') denied();
  const ts = tsOf(Date.now());
  const sessionId = `sess-${seq++}`;
  g.session = focusSessionDoc({ sessionId, title, hostUid: uid, hostName, durationMin, startOffsetSec, pet, ts });
  g.participants.set(uid, focusJoinDoc({ uid, sessionId, showSubject, ts }));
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
  if ('emoji' in change) next.emojiAt = ts;
  if ('note' in change) next.note = normalizeFocusNote(change.note);
  g.participants.set(uid, next);
  emit(groupId);
}

export async function rolloverFocusSession(groupId, prevSessionId) {
  const g = stateOf(groupId);
  if (g.session?.sessionId !== prevSessionId) return null;
  const sessionId = `sess-${seq++}`;
  g.session = rolloverSessionDoc(g.session, sessionId, tsOf(Date.now()));
  emit(groupId);
  return sessionId;
}

/** 테스트용: 세션과 참가 시각을 minutes분 앞으로 당겨 시간이 흐른 것처럼 만든다. */
export function __shiftFocus(groupId, minutes) {
  const g = stateOf(groupId);
  const back = (ts) => (ts ? tsOf(ts.toMillis() - minutes * 60 * 1000) : ts);
  if (g.session) g.session = { ...g.session, createdAt: back(g.session.createdAt) };
  for (const [uid, p] of g.participants) g.participants.set(uid, { ...p, joinedAt: back(p.joinedAt) });
  emit(groupId);
}

export const __focusSession = (groupId) => stateOf(groupId).session;
