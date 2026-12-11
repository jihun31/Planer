import { useEffect, useRef, useState } from 'react';
import { FOCUS_CHAT_MAX, FOCUS_EMOJIS, normalizeFocusChat } from '../../features/groups/focusSessionModel.mjs';
import { formatStudyMinutes } from '../../features/groups/presenceModel.mjs';
import { useFocusChat } from '../../features/groups/useFocusSessions';
import FocusOpenForm from './FocusOpenForm';

/** 참가자의 '한 번 더': 먼저 누른 사람(planner)은 같은 자리에서 다음 세션을 정하고, 뒤에 누른 사람은 열리면 자동 참가한다. */
function FocusAgain({ mine, uid, again, plannerName, preset, busy, onUpdate, onOpenNext, onLeave }) {
  const press = () => onUpdate({ vote: 'again' });
  const unpress = () => onUpdate({ vote: '' });
  if (again.planner?.uid === uid) {
    return <FocusOpenForm again={preset} busy={busy} onOpen={onOpenNext} onCancel={unpress} />;
  }
  const pressed = mine.vote === 'again';
  return (
    <section className="fs-card" aria-label="한 번 더">
      <h3>다음 세션도 할래?</h3>
      <p className="fs-muted">
        {again.planner
          ? `${plannerName}님이 다음 세션의 길이와 시작 시간을 정하고 있어요. ${pressed ? '열리면 자동으로 참여해요.' : '"한 번 더"를 누르면 열릴 때 자동으로 참여해요.'}`
          : '"한 번 더"를 먼저 누른 사람이 다음 세션의 길이와 시작 시간을 정해요. 뒤에 누른 친구는 그 세션에 자동으로 참여해요.'}
      </p>
      <div className="fs-row">
        {pressed
          ? <button type="button" className="fs-btn is-ghost" disabled={busy} onClick={unpress}>한 번 더 취소</button>
          : <button type="button" className="fs-btn is-warm" disabled={busy} onClick={press}>👍 한 번 더</button>}
        <button type="button" className="fs-btn is-ghost" disabled={busy} onClick={onLeave}>세션 나가기</button>
      </div>
    </section>
  );
}

/** 서로 한마디: 세션 채팅 로그(보낸 순서대로 이어진다). 참가자만 보내고, 모두 읽는다. */
function FocusChat({ groupId, sessionId, nameOf, uid, canSay, busy, onSay }) {
  const messages = useFocusChat(groupId, sessionId);
  const [text, setText] = useState('');
  const listRef = useRef(null);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);
  const send = async (e) => {
    e.preventDefault();
    if (busy || !normalizeFocusChat(text)) return;
    if (await onSay(text)) setText('');
  };
  return (
    <>
      {messages.length > 0 ? (
        <ul className="fs-chat" ref={listRef} aria-label="채팅" aria-live="polite">
          {messages.map((m) => (
            <li key={m.id} className={m.uid === uid ? 'is-me' : undefined}><b>{nameOf(m.uid)}</b> {m.text}</li>
          ))}
        </ul>
      ) : <p className="fs-muted">아직 나눈 말이 없어요.</p>}
      {canSay && (
        <form className="fs-oneline" onSubmit={send}>
          <input type="text" className="fs-input" placeholder="수고했어! 오늘 공부한 것 한마디" aria-label="한마디 보내기" maxLength={FOCUS_CHAT_MAX}
            value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="fs-btn is-ghost" disabled={busy || !normalizeFocusChat(text)}>보내기</button>
        </form>
      )}
    </>
  );
}

/**
 * 세션이 끝난 뒤: 요약 카드, 서로 한마디(이모지 연타·채팅), '한 번 더'.
 * 저절로 닫히지 않는다. 참가하지 않은 친구는 요약과 채팅을 보고, 새 세션을 열 수 있다.
 */
export default function FocusEnd({ groupId, sessionId, summary, mine, uid, nameOf, again, plannerName, preset, busy, onEmoji, onSay, onUpdate, onOpenNext, onOpenNew, onLeave }) {
  const [newForm, setNewForm] = useState(false);
  return (
    <>
      <div className="fs-summary">
        <div className="fs-stat"><b>{summary.count}명</b><small>함께한 친구</small></div>
        <div className="fs-stat"><b>{summary.durationMin}분</b><small>세션 길이</small></div>
        <div className="fs-stat"><b>{formatStudyMinutes(summary.totalMin)}</b><small>그룹 집중 합계</small></div>
        <div className="fs-stat"><b>{summary.theme.reward}</b><small>{summary.theme.rewardNote}</small></div>
      </div>
      <section className="fs-card" aria-label="서로 한마디">
        <h3>🎉 수고했어요 · 서로 한마디</h3>
        {mine && (
          <div className="fs-emoji-row" role="group" aria-label="이모지 던지기">
            {FOCUS_EMOJIS.map((emoji) => (
              <button key={emoji} type="button" aria-label={`${emoji} 던지기`} onClick={() => onEmoji(emoji)}>{emoji}</button>
            ))}
          </div>
        )}
        <FocusChat groupId={groupId} sessionId={sessionId} nameOf={nameOf} uid={uid} canSay={Boolean(mine)} busy={busy} onSay={onSay} />
      </section>
      {mine ? (
        <FocusAgain mine={mine} uid={uid} again={again} plannerName={plannerName} preset={preset} busy={busy}
          onUpdate={onUpdate} onOpenNext={onOpenNext} onLeave={onLeave} />
      ) : newForm ? (
        <FocusOpenForm busy={busy} onOpen={onOpenNew} onCancel={() => setNewForm(false)} />
      ) : (
        <div className="fs-row">
          <button type="button" className="fs-btn is-warm" disabled={busy} onClick={() => setNewForm(true)}>새 세션 열기</button>
        </div>
      )}
    </>
  );
}
