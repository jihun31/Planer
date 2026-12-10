import { useEffect, useState } from 'react';
import { FOCUS_EMOJIS, FOCUS_NOTE_MAX, normalizeFocusNote } from '../../features/groups/focusSessionModel.mjs';
import { formatStudyMinutes } from '../../features/groups/presenceModel.mjs';

const EMOJI_COOLDOWN_MS = 1500;

/**
 * 세션이 끝난 뒤: 요약 카드와 5분 쉬는 시간(이모지 던지기·한 줄 남기기·"다음 세션도 할래?" 투표).
 * 참가하지 않은 친구는 요약과 남긴 한 줄만 본다.
 */
export default function FocusBreak({ summary, people, mine, votes, breakLeft, onUpdate, busy }) {
  const [note, setNote] = useState(mine?.note || '');
  const [cooling, setCooling] = useState(false);
  useEffect(() => {
    if (!cooling) return undefined;
    const timer = setTimeout(() => setCooling(false), EMOJI_COOLDOWN_MS);
    return () => clearTimeout(timer);
  }, [cooling]);
  const notes = people.filter((p) => p.note);
  const vote = (value) => onUpdate({ vote: mine.vote === value ? '' : value });

  return (
    <>
      <div className="fs-summary">
        <div className="fs-stat"><b>{summary.count}명</b><small>함께한 친구</small></div>
        <div className="fs-stat"><b>{summary.durationMin}분</b><small>세션 길이</small></div>
        <div className="fs-stat"><b>{formatStudyMinutes(summary.totalMin)}</b><small>그룹 집중 합계</small></div>
        <div className="fs-stat"><b>장작 {summary.logs}단 🔥</b><small>활활 탔어요</small></div>
      </div>
      <section className="fs-card" aria-label="쉬는 시간">
        <h3>☕ 5분 쉬는 시간 · 서로 한마디 <small className="fs-muted">{breakLeft} 남음</small></h3>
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
      {mine && (
        <section className="fs-card" aria-label="다음 세션 투표">
          <h3>다음 세션도 할래?</h3>
          <div className="fs-row fs-vote">
            <button type="button" className="fs-btn is-ghost" aria-pressed={mine.vote === 'again'} disabled={busy} onClick={() => vote('again')}>
              👍 한 번 더 ({votes.yes})
            </button>
            <button type="button" className="fs-btn is-ghost" aria-pressed={mine.vote === 'stop'} disabled={busy} onClick={() => vote('stop')}>
              😴 오늘은 여기까지 ({votes.no})
            </button>
          </div>
          <p className="fs-muted">
            {votes.majority
              ? '👍 과반이 "한 번 더"를 골랐어요. 쉬는 시간이 끝나면 같은 이름으로 새 세션이 바로 시작돼요.'
              : '과반이 "한 번 더"를 고르면 쉬는 시간이 끝날 때 같은 이름으로 새 세션이 열려요.'}
          </p>
        </section>
      )}
    </>
  );
}
