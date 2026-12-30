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
  // 누적 값을 통째로 쓰므로, 보냈지만 구독으로 아직 돌아오지 않은 값이 있으면 그 위에 더한다.
  const sentCredits = useRef({}); // groupId → { uid, sessionId, focusSec, countedRunStart }
  const creditGroup = useCallback((groupId, runs) => {
    const { session, mine } = byGroup[groupId], sent = sentCredits.current[groupId];
    let participant = mine && sent?.uid === uid && sent.sessionId === mine.sessionId && sent.focusSec > (mine.focusSec || 0) ? { ...mine, ...sent } : mine;
    let change = null;
    for (const run of runs) {
      const credit = stoppedRunCredit({ ...run, participant, session });
      if (credit) { change = credit; participant = { ...participant, ...credit }; }
    }
    if (!change) return;
    const next = { uid, sessionId: mine.sessionId, ...change };
    sentCredits.current[groupId] = next;
    actions.update(groupId, change).catch(() => { if (sentCredits.current[groupId] === next) delete sentCredits.current[groupId]; });
  }, [uid, byGroup, actions]);
  const creditRun = useCallback((start, nextStart, endMs) => {
    for (const groupId of Object.keys(byGroup)) creditGroup(groupId, [{ prevRunStart: start, nextRunStart: nextStart, nowMs: endMs }]);
  }, [byGroup, creditGroup]);
  // 앱이 꺼지며 남은 타이머를 기록했을 때(TimerRecovery)도 실제로 남긴 구간을 더한다. 앱을 켠 직후라 세션·참가자를
  // 아직 받지 못한 그룹이 있을 수 있으므로 남겨 두고, 받으면 그때 그룹마다 기다리던 것을 합쳐 한 번 더한다.
  const recovered = useRef([]); // { uid, start, pieces, done: 이미 살펴본 그룹 }
  const creditRecovered = () => {
    for (const [groupId, data] of Object.entries(raw)) {
      if (!('session' in data && 'participants' in data)) continue;
      const runs = recovered.current.filter(run => run.uid === uid && !run.done.has(groupId));
      runs.forEach(run => run.done.add(groupId));
      creditGroup(groupId, runs.map(run => ({ prevRunStart: run.start, nextRunStart: null, pieces: run.pieces.map(piece => piece.map(ts => ts + offsetMs)) })));
    }
  };
  const creditRecoveredRef = useRef(creditRecovered);
  creditRecoveredRef.current = creditRecovered;
  useEffect(() => creditRecoveredRef.current(), [raw, uid]);
  const creditStoppedRun = useCallback((start, pieces) => {
    recovered.current.push({ uid, start, pieces, done: new Set() });
    creditRecoveredRef.current();
  }, [uid]);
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
