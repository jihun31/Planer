import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  focusPhase,
  nextFocusEventMs,
  sessionParticipants,
  shouldAutoJoin,
  stoppedRunCredit,
} from './focusSessionModel.mjs';
import {
  cancelFocusSession,
  joinFocusSession,
  leaveFocusSession,
  openFocusSession,
  sendFocusChat,
  startFocusNow,
  subscribeFocusChat,
  throwFocusEmoji,
  subscribeFocusSession,
  updateMyFocus,
} from './focusSessionService';

/** ms마다 바뀌는 지금 시각. enabled가 false면 멈춘다. */
export function useNow(ms, enabled = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return undefined;
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms, enabled]);
  return now;
}

const EMPTY = {};

/**
 * 같이 집중 세션(앱 전체에서 하나). 다른 탭에서 공부해도 동작해야 하는 일을 여기서 한다:
 * 1. 내가 속한 그룹마다 세션 문서·참가자 목록 구독 → byGroup[groupId] = { ready, session, participants(지금 세션만), mine }
 * 2. 내 학습 타이머가 꺼지면 그 타이머의 세션 안 구간을 내 참가자 문서에 한 번 더한다(이름표 아래 막대).
 * 3. 끝난 세션에서 '한 번 더'를 누른 사람은 그 뒤로 열린 세션(prevSessionId가 그 세션)에 자동으로 참가한다.
 * 그룹에 가입하지 않았으면 아무 리스너도 열지 않는다. 시각은 serverNow()(서버 시각 추정)로 계산한다.
 */
export function useFocusSessions({ uid, groups, runStart = null, pet = null }) {
  const groupIdsKey = groups.map((g) => g.id).sort().join(',');
  const key = uid && groupIdsKey ? `${uid}|${groupIdsKey}` : '';
  const [state, setState] = useState({ key: '', data: {} });
  const [offset, setOffset] = useState({ uid: null, ms: 0 });
  const offsetMs = offset.uid === uid ? offset.ms : 0;

  useEffect(() => {
    if (!key) return undefined;
    let active = true;
    const stops = groupIdsKey.split(',').map((groupId) => subscribeFocusSession(groupId, (name, value) => {
      if (!active) return;
      setState((prev) => {
        const data = prev.key === key ? prev.data : {};
        return { key, data: { ...data, [groupId]: { ...data[groupId], [name]: value } } };
      });
    }, () => {}));
    return () => { active = false; stops.forEach((stop) => stop()); };
  }, [key, groupIdsKey]);

  const raw = state.key === key ? state.data : EMPTY;
  // ready: 세션 문서를 한 번이라도 받았는지(받기 전에 "세션 열기"를 잠깐 보여 주지 않게)
  const byGroup = useMemo(() => Object.fromEntries(Object.entries(raw).map(([groupId, data]) => {
    const { session = null, participants = [] } = data;
    return [groupId, {
      ready: 'session' in data,
      session,
      participants: sessionParticipants(participants, session),
      mine: participants.find((p) => p.uid === uid) || null,
    }];
  })), [raw, uid]);

  // 지금 시각은 데이터가 바뀔 때와 다음 시작·종료 시각에만 새로 읽는다(1초마다 앱 전체를 다시 그리지 않게).
  const sessions = useMemo(() => Object.values(byGroup).map((g) => g.session).filter(Boolean), [byGroup]);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => setClock(Date.now()), [byGroup]);
  const now = clock + offsetMs;
  useEffect(() => {
    const next = nextFocusEventMs(sessions, now);
    if (next == null) return undefined;
    const timer = setTimeout(() => setClock(Date.now()), next - now + 50);
    return () => clearTimeout(timer);
  }, [sessions, now]);
  const serverNow = useCallback(() => Date.now() + offsetMs, [offsetMs]);
  const keepOffset = useCallback((ms) => { if (Number.isFinite(ms)) setOffset({ uid, ms }); }, [uid]);
  const inFlight = useRef(new Set());
  const once = useCallback((tag, action) => {
    if (inFlight.current.has(tag)) return;
    inFlight.current.add(tag);
    action().catch(() => {}).finally(() => inFlight.current.delete(tag));
  }, []);

  const actions = useMemo(() => ({
    open: (groupId, input) => openFocusSession(groupId, { ...input, uid, pet }).then(keepOffset),
    cancel: (groupId) => cancelFocusSession(groupId),
    startNow: (groupId, sessionId) => startFocusNow(groupId, sessionId).then(keepOffset),
    join: (groupId, sessionId, showSubject) => joinFocusSession(groupId, { uid, sessionId, showSubject }).then(keepOffset),
    leave: (groupId, sessionId) => leaveFocusSession(groupId, uid, sessionId),
    update: (groupId, change) => updateMyFocus(groupId, uid, change),
    throwEmoji: (groupId, emoji, count) => throwFocusEmoji(groupId, uid, emoji, count),
    say: (groupId, sessionId, text) => sendFocusChat(groupId, { uid, sessionId, text }),
  }), [uid, pet, keepOffset]);

  // 2) 타이머를 끄거나 다른 타이머로 바꾸면 그 타이머 구간을 더한다.
  const creditRun = useCallback((start, nextStart, endMs) => {
    for (const [groupId, { session, mine }] of Object.entries(byGroup)) {
      const credit = stoppedRunCredit({ prevRunStart: start, nextRunStart: nextStart, participant: mine, session, nowMs: endMs });
      if (credit) once(`credit:${groupId}:${start}`, () => actions.update(groupId, credit));
    }
  }, [byGroup, actions, once]);
  // 앱이 꺼지며 남은 타이머를 끝난 시각까지 기록했을 때(TimerRecovery)도 그 구간을 더한다.
  const creditStoppedRun = useCallback((start, endTs) => creditRun(start, null, endTs + offsetMs), [creditRun, offsetMs]);
  const prevRunRef = useRef({ uid, start: runStart });
  useEffect(() => {
    const prev = prevRunRef.current;
    prevRunRef.current = { uid, start: runStart };
    if (prev.uid !== uid || prev.start == null || prev.start === runStart) return;
    creditRun(prev.start, runStart, serverNow());
  }, [uid, runStart, creditRun, serverNow]);

  // 3) '한 번 더' 자동 참가
  useEffect(() => {
    if (!uid) return;
    for (const [groupId, { session, mine }] of Object.entries(byGroup)) {
      if (!session) continue;
      if (shouldAutoJoin({ session, myParticipant: mine, nowMs: now })) {
        once(`join:${groupId}:${session.sessionId}`, () => actions.join(groupId, session.sessionId, mine.showSubject));
      }
    }
  }, [uid, byGroup, now, actions, once]);

  return useMemo(() => ({ byGroup, now, serverNow, offsetMs, actions, creditStoppedRun }), [byGroup, now, serverNow, offsetMs, actions, creditStoppedRun]);
}

/** 지금 세션이 로비·진행 중인지(친구 그룹 탭의 빨간 점) */
export const isFocusLive = (entry, nowMs) => ['lobby', 'live'].includes(focusPhase(entry?.session, nowMs));

/** 끝난 세션의 채팅(서로 한마디). 그 화면을 볼 때만 구독한다. */
export function useFocusChat(groupId, sessionId) {
  const [state, setState] = useState({ key: '', messages: [] });
  const key = groupId && sessionId ? `${groupId}/${sessionId}` : '';
  useEffect(() => {
    if (!key) return undefined;
    return subscribeFocusChat(groupId, sessionId, (messages) => setState({ key, messages }), () => {});
  }, [key, groupId, sessionId]);
  return state.key === key ? state.messages : [];
}
