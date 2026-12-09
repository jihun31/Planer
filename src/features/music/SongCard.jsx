import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLiveData } from '../../lib/useCollection';
import { musicUrl, reviewNoteLimit } from './musicModel.mjs';
import { musicStoryParts } from './musicTheory.mjs';

function SongStory({ story, player }) {
  const parts = useMemo(() => musicStoryParts(story), [story]);
  const id = useId();
  const [open, setOpen] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [audioError, setAudioError] = useState('');
  const stop = useRef();
  useEffect(() => () => stop.current?.(), []);
  const choose = index => {
    stop.current?.();
    setAudioError('');
    setOpen(open === index ? null : index);
  };
  const listen = lesson => {
    if (playing) { stop.current?.(); return; }
    setAudioError('');
    try {
      stop.current = player.play(lesson.events, () => setPlaying(false),
        () => setAudioError('소리 예시를 재생하지 못했어요. 다시 눌러 주세요.'));
      setPlaying(true);
    } catch (error) { setAudioError(error.message); }
  };
  const part = parts[open];
  return <>
    <p className="music-story">{parts.map(({ text, lesson }, i) => lesson
      ? <button type="button" className="music-term" aria-expanded={open === i}
          aria-controls={open === i ? id : undefined} key={i} onClick={() => choose(i)}>{text}</button>
      : <span key={i}>{text}</span>)}</p>
    {part && <div className="music-lesson" id={id} role="region" aria-label={`${part.text} 설명`}>
      <strong>{part.text}</strong>
      <p>{part.lesson.description}</p>
      <div className="music-actions">
        <span>{part.lesson.example}</span>
        <button type="button" className="media-quick" onClick={() => listen(part.lesson)}>
          {playing ? '재생 멈추기' : '예시 듣기'}
        </button>
      </div>
      {audioError && <p className="calendar-error" role="alert">{audioError}</p>}
    </div>}
  </>;
}

function SongReview({ card, uid, store }) {
  const [retry, setRetry] = useState(0);
  const [legacy, setLegacy] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const needsLookup = !card.seriesId && card.rating === undefined && card.note === undefined;

  useEffect(() => {
    if (!needsLookup) return;
    let live = true;
    store.findLegacyTrack(uid, card).then(identity => {
      if (live) setLegacy({ identity, card, retry });
    }, () => {
      if (live) setLegacy({ error: true, card, retry });
    });
    return () => { live = false; };
  }, [needsLookup, uid, store, card, retry]);

  const lookup = legacy?.card === card && legacy.retry === retry ? legacy : null;
  const seriesId = card.seriesId ?? lookup?.identity?.seriesId;
  const trackId = card.trackId ?? lookup?.identity?.trackId;
  const subscribe = useMemo(() => (owner, cb, fail) => store.watchReview(owner, { seriesId, trackId }, cb, fail),
    [store, seriesId, trackId]);
  const liveReview = useLiveData(seriesId ? uid : '', subscribe, subscribe, retry);
  const review = seriesId ? liveReview.data : card;
  const loading = (needsLookup && !lookup) || liveReview.loading;
  const failed = lookup?.error || liveReview.error;
  const disabled = saving || loading || failed;
  const note = draft ?? review.note ?? '';
  const save = async patch => {
    setSaving(true);
    setSaveError('');
    try {
      await store.saveReview(uid, { identity: seriesId ? { seriesId, trackId } : null,
        legacyDate: card.seriesId ? undefined : card.id }, patch);
      if (patch.note !== undefined) setDraft(null);
    } catch (error) {
      setSaveError(error.code ? '감상 기록을 저장하지 못했어요. 연결을 확인한 뒤 다시 눌러 주세요.' : error.message);
    } finally { setSaving(false); }
  };

  return <div className="music-review">
    <div className="music-rating" role="group" aria-label="곡 별점">
      <span>별점</span>
      {[1, 2, 3, 4, 5].map(score => <button key={score} type="button" disabled={disabled}
        aria-label={`${score}점`} aria-pressed={review.rating === score} data-filled={score <= review.rating}
        onClick={() => save({ rating: score })}><span aria-hidden="true">{score <= review.rating ? '★' : '☆'}</span></button>)}
    </div>
    <form className="music-note" onSubmit={event => { event.preventDefault(); void save({ note: note.trim() }); }}>
      <label>
        <span>한 줄 평 (선택)</span>
        <input type="text" maxLength={reviewNoteLimit} value={note} disabled={disabled}
          onChange={event => setDraft(event.target.value)} />
      </label>
      <button className="media-edit" type="submit" disabled={disabled || note.trim() === (review.note ?? '')}>저장</button>
    </form>
    {card.liked && <p className="media-hint">이전에 ‘좋았어요’를 남겼어요.</p>}
    {loading && <p className="media-hint" role="status">감상 기록을 불러오는 중이에요.</p>}
    {saving && <p className="media-hint" role="status">감상 기록을 저장하는 중이에요.</p>}
    {failed && <p className="calendar-error" role="alert">감상 기록을 불러오지 못했어요.{' '}
      <button className="media-edit" type="button" onClick={() => setRetry(n => n + 1)}>다시 시도</button>
    </p>}
    {saveError && <p className="calendar-error" role="alert">{saveError}</p>}
  </div>;
}

export default function SongCard({ card, player, ...reviewProps }) {
  return <article className="music-card">
    <div className="music-cover" aria-hidden="true"><span>♪</span></div>
    <div className="music-copy">
      <span className="music-series">{card.seriesName} · {card.number}번째 곡</span>
      <h3>{card.track.title}</h3>
      <p className="music-artist">{card.track.artist} · {card.track.album}</p>
      <SongStory key={card.track.story} story={card.track.story} player={player} />
      <div className="music-actions">
        <a className="media-add" href={musicUrl(card.track)} target="_blank" rel="noopener noreferrer">YouTube Music에서 듣기</a>
      </div>
      <SongReview card={card} {...reviewProps} />
    </div>
  </article>;
}
