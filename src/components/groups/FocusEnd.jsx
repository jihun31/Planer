import { useEffect, useState } from 'react';
import { FOCUS_EMOJIS, FOCUS_NOTE_MAX, normalizeFocusNote } from '../../features/groups/focusSessionModel.mjs';
import { formatStudyMinutes } from '../../features/groups/presenceModel.mjs';
import FocusOpenForm from './FocusOpenForm';

const EMOJI_COOLDOWN_MS = 1500;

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

/**
 * 세션이 끝난 뒤: 요약 카드, 서로 한마디(이모지 던지기·한 줄 남기기), '한 번 더'.
 * 저절로 닫히지 않는다. 참가하지 않은 친구는 요약과 남긴 한 줄을 보고, 새 세션을 열 수 있다.
 */
export default function FocusEnd({ summary, people, mine, uid, again, plannerName, preset, busy, onUpdate, onOpenNext, onOpenNew, onLeave }) {
  const [note, setNote] = useState(mine?.note || '');
  const [cooling, setCooling] = useState(false);
  const [newForm, setNewForm] = useState(false);
  useEffect(() => {
    if (!cooling) return undefined;
    const timer = setTimeout(() => setCooling(false), EMOJI_COOLDOWN_MS);
    return () => clearTimeout(timer);
  }, [cooling]);
  const notes = people.filter((p) => p.note);

  return (
    <>
      <div className="fs-summary">
        <div className="fs-stat"><b>{summary.count}명</b><small>함께한 친구</small></div>
        <div className="fs-stat"><b>{summary.durationMin}분</b><small>세션 길이</small></div>
        <div className="fs-stat"><b>{formatStudyMinutes(summary.totalMin)}</b><small>그룹 집중 합계</small></div>
        <div className="fs-stat"><b>장작 {summary.logs}단 🔥</b><small>활활 탔어요</small></div>
      </div>
      <section className="fs-card" aria-label="서로 한마디">
        <h3>🎉 수고했어요 · 서로 한마디</h3>
        {mine && (
          <>
            <div className="fs-emoji-row" role="group" aria-label="이모지 던지기">
              {FOCUS_EMOJIS.map((emoji) => (
                <button key={emoji} type="button" disabled={cooling} aria-label={`${emoji} 던지기`}
                  onClick={() => { setCooling(true); onUpdate({ emoji }); }}>{emoji}</button>
              ))}
            </div>
            <form className="fs-oneline" onSubmit={(e) => { e.preventDefault(); if (!busy) onUpdate({ note }); }}>
              <input type="text" className="fs-input" placeholder="오늘 공부한 것 한 줄 (선택)" aria-label="한 줄 남기기" maxLength={FOCUS_NOTE_MAX}
                value={note} onChange={(e) => setNote(e.target.value)} />
              <button type="submit" className="fs-btn is-ghost" disabled={busy || normalizeFocusNote(note) === mine.note}>남기기</button>
            </form>
          </>
        )}
        {notes.length > 0
          ? <ul className="fs-notes">{notes.map((p) => <li key={p.uid}><b>{p.name}</b>: {p.note}</li>)}</ul>
          : <p className="fs-muted">아직 남긴 한 줄이 없어요.</p>}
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
