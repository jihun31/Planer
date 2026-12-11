import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EMOJI_FLOAT_TAIL,
  FOCUS_EMOJI_BURST_MAX,
  emojiFloatKeys,
  focusAgain,
  focusFlame,
  focusFloatSpot,
  focusPhase,
  focusSessionTimes,
  focusStage,
  focusThemeOf,
  formatCountdown,
  participantFocus,
  seatStatus,
} from '../../features/groups/focusSessionModel.mjs';
import { effectiveMemberPresence, sharedPetOf } from '../../features/groups/presenceModel.mjs';
import { useNow } from '../../features/groups/useFocusSessions';
import { useFocusPopup } from '../../features/groups/focusPopupStore';
import { focusPopupKey } from '../../features/groups/focusPopupModel.mjs';
import FocusScene from './FocusScene';
import FocusOpenForm, { SubjectSwitch } from './FocusOpenForm';
import FocusEnd from './FocusEnd';

const NARROW_PX = 560;
const ENTER_MS = 1500;
const FLOAT_MS = 1900;
const BURST_MS = 400;
// 화면에 한 번에 띄우는 이모지 수: 사람마다 EMOJI_FLOAT_TAIL개, 함께 해도 이 수까지
const MAX_FLOATS = 120;

/** 장면 폭이 좁은지(모바일 자리 배치) */
function useNarrow(ref) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width <= NARROW_PX));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return narrow;
}

/** 목록에 새로 나타난 항목(key)을 잠깐 동안만 돌려준다. 처음 받은 목록과 그룹이 바뀐 직후는 새 항목으로 보지 않는다. */
function useFreshKeys(scope, keys, ms) {
  const seenRef = useRef({ scope: null, keys: new Set() });
  const timers = useRef([]);
  const [fresh, setFresh] = useState([]);
  const joined = keys.join('|');
  useEffect(() => {
    const list = joined ? joined.split('|') : [];
    const seen = seenRef.current;
    if (seen.scope !== scope) { seenRef.current = { scope, keys: new Set(list) }; return; }
    const added = list.filter((k) => !seen.keys.has(k));
    if (!added.length) return;
    added.forEach((k) => seen.keys.add(k));
    setFresh((prev) => [...prev, ...added]);
    timers.current.push(setTimeout(() => setFresh((prev) => prev.filter((k) => !added.includes(k))), ms));
  }, [scope, joined, ms]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  return fresh;
}

/**
 * 이모지 연타: 누를 때마다 내 화면에 바로 띄우고(floats), 같은 이모지는 0.4초씩 모아 한 번에 쓴다(send(emoji, count)).
 * 다른 이모지를 누르거나 화면을 떠나면 모아 둔 것을 바로 보낸다.
 */
function useEmojiBurst(send) {
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; }, [send]);
  const pending = useRef(null);
  const timers = useRef([]);
  const seq = useRef(0);
  const [floats, setFloats] = useState([]);
  const flush = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    clearTimeout(p.timer);
    Promise.resolve(sendRef.current(p.emoji, p.count)).catch(() => {});
  }, []);
  useEffect(() => () => { flush(); timers.current.forEach(clearTimeout); }, [flush]);
  const throwEmoji = useCallback((emoji) => {
    const id = `me:${seq.current++}`;
    setFloats((prev) => [...prev, { id, emoji }].slice(-EMOJI_FLOAT_TAIL));
    timers.current.push(setTimeout(() => setFloats((prev) => prev.filter((f) => f.id !== id)), FLOAT_MS));
    if (pending.current && (pending.current.emoji !== emoji || pending.current.count >= FOCUS_EMOJI_BURST_MAX)) flush();
    if (!pending.current) pending.current = { emoji, count: 0, timer: setTimeout(flush, BURST_MS) };
    pending.current.count += 1;
  }, [flush]);
  return [floats, throwEmoji];
}

function barOf(focus, times, nowMs) {
  const pct = (ms) => Math.max(0, Math.min(100, (ms / times.durationMs) * 100));
  const missPct = pct(focus.lateMs);
  return { missPct, fillPct: Math.min(100 - missPct, pct(focus.focusedMs)), nowPct: pct(nowMs - times.startMs) };
}

/**
 * 친구 그룹 탭 "같이 집중": 세션 열기 → 로비(카운트다운) → 진행(테마 장면에 둘러앉기) → 완주(서로 한마디·한 번 더).
 * 집중 여부와 펫 그림은 친구들의 presence(학습 타이머·펫 단계)를 읽는다. 쓰는 것은 세션·내 참가자 문서뿐이다.
 */
export default function FocusSession({ groupId, uid, myName, detail, entry, focus, run, busy }) {
  const rootRef = useRef(null);
  const narrow = useNarrow(rootRef);
  const session = entry?.session || null;
  const now = useNow(1000, Boolean(session)) + focus.offsetMs;
  const phase = focusPhase(session, now);
  const [showSubject, setShowSubject] = useState(true);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const participants = session ? entry.participants : [];
  const mine = participants.find((p) => p.uid === uid) || null;

  const entering = useFreshKeys(session?.sessionId, participants.map((p) => p.uid), ENTER_MS);
  // 친구 이모지는 emojiCount가 늘어난 만큼, 내 이모지는 누르는 즉시 떠오른다.
  const friendFloats = useFreshKeys(session?.sessionId, emojiFloatKeys(participants, uid), FLOAT_MS);
  const sendEmoji = useCallback((emoji, count) => focus.actions.throwEmoji(groupId, emoji, count), [focus.actions, groupId]);
  const [myFloats, throwEmoji] = useEmojiBurst(sendEmoji);
  // 세션 팝업을 ✕로 숨겼으면 여기서 다시 띄운다.
  const popup = useFocusPopup();
  const popupHidden = Boolean(session && popup?.hidden && popup.key === focusPopupKey(groupId, session.sessionId));
  const emojiOf = Object.fromEntries(participants.map((p) => [p.uid, p.emoji]));
  const floats = [...friendFloats.map((key) => ({ id: key, emoji: emojiOf[key.split(':')[0]] })), ...myFloats]
    .filter((f) => f.emoji)
    .slice(-MAX_FLOATS)
    .map((f) => ({ ...f, ...focusFloatSpot(f.id) }));

  // 화면마다 바깥 div(.fs)를 같게 둬서 폭 관찰(useNarrow)이 같은 요소를 계속 본다.
  if (!entry?.ready) return <div className="fs" ref={rootRef}><p role="status">같이 집중 정보를 불러오는 중…</p></div>;
  // replaceSessionId: 보던 세션. 그사이 다른 친구가 먼저 새 세션을 열었으면 덮어쓰지 않는다.
  const open = (input, again = false) => run('focus-open',
    () => focus.actions.open(groupId, { ...input, hostName: myName, replaceSessionId: session?.sessionId || null, again }),
    again ? '다음 세션을 열었어요. "한 번 더"를 누른 친구들은 자동으로 참여해요.' : '세션을 열었어요. 친구들에게 알렸어요!');
  if (phase === 'none') {
    return (
      <div className="fs" ref={rootRef}>
        <FocusOpenForm busy={Boolean(busy)} onOpen={(input) => open(input)} />
      </div>
    );
  }

  const times = focusSessionTimes(session);
  const today = detail.today;
  const presenceByUid = Object.fromEntries(detail.presence.map((p) => [p.uid || p.id, p]));
  const names = Object.fromEntries(detail.members.map((m) => [m.uid || m.id, m.displayName]));
  const lobby = phase === 'lobby';
  const done = phase === 'done';

  const seatOf = (memberUid, participant) => {
    const raw = presenceByUid[memberUid];
    const presence = effectiveMemberPresence(raw, today, now);
    const info = participant
      ? participantFocus({ participant, presence, runStartMs: presence.studying ? raw.sessionStartedAt : null, times, nowMs: now })
      : null;
    const pet = sharedPetOf(raw, today);
    const state = !participant ? 'wait' : lobby || done ? 'focus' : info.state;
    return {
      uid: memberUid,
      name: names[memberUid] || '친구',
      me: memberUid === uid,
      host: memberUid === session.hostUid,
      state,
      // 쉬는 중이면 0단계(잠자는 그림), 완주하면 5단계
      pet: pet ? { pet: pet.pet, stage: done ? 5 : state === 'away' ? 0 : pet.stage } : null,
      status: seatStatus({ phase, joined: Boolean(participant), focus: info, activityName: presence.activityName, showSubject: participant?.showSubject }),
      bar: info && !lobby ? barOf(info, times, now) : null,
      enter: entering.includes(memberUid),
      focusedMin: info?.focusedMin || 0,
    };
  };
  const seats = participants.map((p) => seatOf(p.uid, p));
  if (lobby) {
    const waiting = detail.members
      .filter((m) => m.status !== 'left' && !participants.some((p) => p.uid === (m.uid || m.id)))
      .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'ko'));
    seats.push(...waiting.map((m) => seatOf(m.uid || m.id, null)));
  }
  const focusing = seats.filter((s) => s.bar && s.state === 'focus').length;
  const flame = done ? focusFlame(1, 1, true) : focusFlame(focusing, participants.length, !lobby);
  const stage = focusStage(session, now);
  const theme = focusThemeOf(session.theme);
  const hostName = session.hostName || names[session.hostUid] || '친구';
  const hud = {
    title: session.title,
    sub: `${session.durationMin}분 · ${participants.length}명 참여 · 방장 ${hostName}`,
    big: lobby ? formatCountdown(times.startMs - now) : done ? '완주!' : formatCountdown(times.endMs - now),
    bigLabel: lobby ? '시작까지' : done ? '세션 종료' : '남은 시간',
  };
  const join = () => run('focus-join', () => focus.actions.join(groupId, session.sessionId, showSubject),
    lobby ? `참가했어요. ${theme.startNote}` : `합류했어요 · 남은 ${Math.ceil((times.endMs - now) / 60000)}분 함께 집중해요`);
  const leave = (okText) => run('focus-leave', () => focus.actions.leave(groupId, session.sessionId),
    (closed) => (closed ? '남은 사람이 없어 세션을 닫았어요.' : okText));
  const update = (change) => run('focus-update', () => focus.actions.update(groupId, change));
  const myPresence = effectiveMemberPresence(presenceByUid[uid], today, now);
  // '한 번 더'로 열린 세션이고 나는 이전 세션에 있었다
  const againInvite = Boolean(session.prevSessionId) && entry.mine?.sessionId === session.prevSessionId;
  const again = focusAgain(participants);

  return (
    <div className="fs" ref={rootRef} data-phase={phase}>
      {!mine && !done && (
        <div className="fs-join">
          <div>
            <b>{againInvite ? `${hostName}님이 '한 번 더'로 연 ` : `${hostName}님이 연 `}&apos;{session.title}&apos;{lobby ? '' : '이(가) 진행 중이에요'}</b>
            <p className="fs-muted">
              {lobby
                ? `${session.durationMin}분 · ${formatCountdown(times.startMs - now)} 뒤 시작 · ${participants.length}명 참가`
                : `${Math.floor((now - times.startMs) / 60000)}분째 · ${focusing}명 집중 중 · 남은 ${formatCountdown(times.endMs - now)}`}
            </p>
          </div>
          <button type="button" className="fs-btn is-warm" disabled={Boolean(busy)} onClick={join}>{againInvite ? '👍 한 번 더 · 참여하기' : lobby ? '참가하기' : '지금 합류하기'}</button>
          <SubjectSwitch checked={showSubject} onChange={setShowSubject} />
        </div>
      )}
      {mine && phase === 'live' && !myPresence.studying && (
        <p className="fs-joined">학습 타이머를 켜면 &quot;집중 중&quot;으로 앉아요. 지금은 &quot;잠깐 쉬는 중&quot;으로 보여요.</p>
      )}
      <FocusScene theme={theme} seats={seats} narrow={narrow} phase={phase} stage={stage} flame={flame}
        focusing={focusing} joined={participants.length} hud={hud} floats={floats}
        trip={{ key: session.sessionId, durationMin: session.durationMin, endMs: times.endMs }} />
      {lobby ? (
        <p className="fs-caption"><span style={{ '--c': theme.liveCaptions[0].color }}>{theme.lobbyCaption}</span><span style={{ '--c': '#94a3b8' }}>점선 자리 = 아직 안 온 친구</span></p>
      ) : !done && (
        <p className="fs-caption">
          {theme.liveCaptions.map((c) => <span key={c.text} style={{ '--c': c.color }}>{c.text}</span>)}
          <span style={{ '--c': '#fbbf24' }}>막대 = 집중한 시간 (빗금은 합류 전)</span>
        </p>
      )}
      {mine && !done && (
        <div className="fs-card">
          <SubjectSwitch checked={mine.showSubject} disabled={Boolean(busy)} onChange={(value) => update({ showSubject: value })} />
          {lobby && (
            <div className="fs-row">
              <button type="button" className="fs-btn is-warm" disabled={Boolean(busy)}
                onClick={() => run('focus-start', () => focus.actions.startNow(groupId, session.sessionId), '세션을 바로 시작했어요.')}>바로 시작</button>
              <button type="button" className="fs-btn is-ghost" disabled={Boolean(busy)}
                onClick={() => leave('참가를 취소했어요.')}>참가 취소</button>
              {session.hostUid === uid && (
                <button type="button" className="fs-btn is-ghost" disabled={Boolean(busy)}
                  onClick={() => run('focus-cancel', () => focus.actions.cancel(groupId), '세션을 취소했어요.')}>세션 취소</button>
              )}
            </div>
          )}
          {phase === 'live' && (confirmLeave ? (
            <div className="fs-leave" role="group" aria-label="세션 나가기 확인">
              <p className="fs-muted">나가면 내 자리와 지금까지 쌓인 집중 막대가 사라져요. 다시 합류하면 그때부터 새로 쌓여요.</p>
              <div className="fs-row">
                <button type="button" className="fs-btn is-danger" disabled={Boolean(busy)}
                  onClick={() => leave('세션에서 나왔어요.').finally(() => setConfirmLeave(false))}>나가기</button>
                <button type="button" className="fs-btn is-ghost" onClick={() => setConfirmLeave(false)}>계속 집중하기</button>
              </div>
            </div>
          ) : (
            <div className="fs-row">
              <button type="button" className="fs-btn is-ghost" disabled={Boolean(busy)} onClick={() => setConfirmLeave(true)}>세션 나가기</button>
              {popupHidden && <button type="button" className="fs-btn is-ghost" onClick={popup.show}>세션 팝업 다시 보기</button>}
            </div>
          ))}
        </div>
      )}
      {done && (
        <FocusEnd
          key={session.sessionId}
          groupId={groupId}
          sessionId={session.sessionId}
          summary={{ count: participants.length, durationMin: session.durationMin, totalMin: seats.reduce((sum, s) => sum + s.focusedMin, 0), theme }}
          mine={mine}
          uid={uid}
          nameOf={(memberUid) => names[memberUid] || '친구'}
          onEmoji={throwEmoji}
          onSay={(text) => run('focus-chat', () => focus.actions.say(groupId, session.sessionId, text))}
          again={again}
          plannerName={again.planner ? names[again.planner.uid] || '친구' : ''}
          preset={{ title: session.title, durationMin: session.durationMin, theme: session.theme }}
          busy={Boolean(busy)}
          onUpdate={update}
          onOpenNext={(input) => open(input, true)}
          onOpenNew={(input) => open(input)}
          onLeave={() => leave('세션에서 나왔어요.')}
        />
      )}
    </div>
  );
}
