import { useEffect, useMemo, useState } from 'react';
import { useLiveData } from '../../lib/useCollection';
import { musicUrl, reviewNoteLimit } from './musicModel.mjs';
import { musicStoryParts } from './musicTheory.mjs';

function SongStory({ story, onStudy }) {
  return <p className="music-story">{musicStoryParts(story).map(({ text, lesson }, i) => lesson
    ? <button type="button" className="music-term" key={i} onClick={() => onStudy(text)}>{text}</button>
    : <span key={i}>{text}</span>)}</p>;
}

function SongSources({ sources, label = '출처' }) {
  return <div className="music-sources">
    <span>{label}</span>
    <ul>{sources.map(({ label, url }) => <li key={url}>
      <a href={url} target="_blank" rel="noopener noreferrer">{label}</a>
    </li>)}</ul>
  </div>;
}

function SongDetails({ current, archivedStory, onStudy }) {
  const { details, story } = current;
  const sections = details ? [
    ['아티스트 배경', details.artist, '출처'],
    ['곡의 배경', details.background, '출처'],
    ['감상 해석', details.interpretation, '해석에 참고한 자료'],
  ] : [];
  return <div className="music-details">
    {sections.map(([title, section, label]) => <section className="music-detail-section" key={title}>
      <h2>{title}</h2>
      <SongStory story={section.text} onStudy={onStudy} />
      <SongSources sources={section.sources} label={label} />
    </section>)}
    <section className="music-detail-section">
      <h2>귀로 확인할 포인트</h2>
      <SongStory story={story} onStudy={onStudy} />
      {details && <SongSources sources={details.listeningSources} label="듣기 참고 자료" />}
    </section>
    {archivedStory && archivedStory !== story && <section className="music-detail-section">
      <h2>아침에 읽었던 이야기</h2>
      <SongStory story={archivedStory} onStudy={onStudy} />
    </section>}
  </div>;
}

export function SongPreview({ card, index, rating, featured, date, onOpen }) {
  const { track } = card;
  return <button className={`music-tile music-song-tile${featured ? ' music-featured' : ''}`}
    type="button" onClick={onOpen}>
    <span className="music-art" data-tone={index % 6} aria-hidden="true" />
    <span className="music-tile-copy">
      {featured && <span className="music-series">{card.seriesName}</span>}
      <strong>{track.title}</strong>
      {track.artist && <span className="music-artist">{track.artist}</span>}
      {track.details?.songIntro && <span className="music-intro">{track.details.songIntro}</span>}
      {date && <time className="music-artist" dateTime={date}>{Number(date.slice(5, 7))}월 {Number(date.slice(8))}일</time>}
      <span className="music-tile-footer">
        {rating != null && <span className="music-list-rating">
          <span className="music-rating-preview" style={{ '--music-fill': `${rating * 20}%` }} aria-hidden="true">★★★★★</span>
          <span>{rating}점</span>
        </span>}
        <span className="music-open-label">곡 상세 <span aria-hidden="true">↗</span><span className="music-sr-only"> (새 창)</span></span>
      </span>
    </span>
  </button>;
}

function useLegacyTrack(card, uid, store, enabled, retry) {
  const [legacy, setLegacy] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    store.findLegacyTrack(uid, card).then(identity => {
      if (live) setLegacy({ identity, card, retry });
    }, () => {
      if (live) setLegacy({ error: true, card, retry });
    });
    return () => { live = false; };
  }, [enabled, uid, store, card, retry]);
  return legacy?.card === card && legacy.retry === retry ? legacy : null;
}

function SongReview({ card, uid, store, lookup, needsLookup, retry, onRetry }) {
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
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
      <span className="music-star-row">
        {[1, 2, 3, 4, 5].map(star => <span className="music-star" key={star}
          data-fill={Math.max(0, Math.min(1, (review.rating ?? 0) - star + 1))}>
          <span aria-hidden="true">★</span>
          {[star - 0.5, star].map(score => <button key={score} type="button" disabled={disabled}
            aria-label={`${score}점`} aria-pressed={review.rating === score}
            onClick={() => save({ rating: score })} />)}
        </span>)}
      </span>
      {review.rating != null && <output>{review.rating}점</output>}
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
      <button className="media-edit" type="button" onClick={onRetry}>다시 시도</button>
    </p>}
    {saveError && <p className="calendar-error" role="alert">{saveError}</p>}
  </div>;
}

export default function SongCard({ card, uid, store, onStudy, isMorningCard, tone }) {
  const [retry, setRetry] = useState(0);
  const needsLookup = !card.seriesId && card.rating === undefined && card.note === undefined;
  const fetchDetails = isMorningCard && !card.track.details;
  const lookup = useLegacyTrack(card, uid, store, needsLookup || (fetchDetails && !card.seriesId), retry);
  const seriesId = card.seriesId ?? lookup?.identity?.seriesId;
  const trackId = card.trackId ?? lookup?.identity?.trackId;
  const subscribe = useMemo(() => (owner, cb, fail) => store.watchTrack(owner, { seriesId, trackId }, cb, fail),
    [store, seriesId, trackId]);
  const track = useLiveData(fetchDetails && seriesId ? uid : '', subscribe, subscribe, retry);
  const current = track.data?.details ? track.data : card.track;
  const onRetry = () => setRetry(n => n + 1);

  return <article className="music-card">
    <div className="music-detail-header">
      <div className="music-copy">
        <span className="music-series">{card.seriesName} · {card.number}번째 곡</span>
        <h1>{card.track.title}</h1>
        <p className="music-artist">{[card.track.artist, card.track.album].filter(Boolean).join(' · ')}</p>
        {current.details && <SongStory story={current.details.songIntro} onStudy={onStudy} />}
        <a className="media-add" href={musicUrl(card.track)} target="_blank" rel="noopener noreferrer">YouTube Music에서 듣기</a>
      </div>
      <div className="music-art" data-tone={tone} aria-hidden="true" />
    </div>
    <SongDetails current={current} archivedStory={isMorningCard && card.track.story} onStudy={onStudy} />
    <div className="music-copy">
      {(track.error || (!needsLookup && lookup?.error)) && <p className="media-hint" role="status">
        새 곡 설명을 불러오지 못했어요. <button className="media-edit" type="button" onClick={onRetry}>다시 시도</button>
      </p>}
      <SongReview card={card} uid={uid} store={store} lookup={needsLookup ? lookup : null}
        needsLookup={needsLookup} retry={retry} onRetry={onRetry} />
    </div>
  </article>;
}
