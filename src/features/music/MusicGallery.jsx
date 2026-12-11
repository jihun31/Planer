import { useEffect, useMemo, useState } from 'react';
import { db } from '../../firebase/config';
import { desktopApi } from '../../lib/platform';
import { useLiveData } from '../../lib/useCollection';
import { plannerDate } from '../planner/scheduleTime.mjs';
import { createMusicPlayer } from './musicAudio.mjs';
import { nextMorningTrack, readMusicSeries } from './musicModel.mjs';
import { createMusicStore } from './musicService.mjs';
import MusicStudy from './MusicStudy';
import { SongPreview } from './SongCard';
import SongWindow from './SongWindow';
import useSongWindow from './useSongWindow';

const liveStore = createMusicStore(db);
const now = () => new Date();
const networkError = '음악을 동기화하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.';

// 단독 진입점. uid가 바뀌면 이전 계정의 선택·오류·구독도 함께 닫는다.
export default function MusicGallery(props) {
  return <GallerySession key={props.uid} {...props} />;
}

function GallerySession({ uid, store = liveStore, clock = now }) {
  const api = desktopApi();
  const [retry, setRetry] = useState(0);
  const active = useLiveData(uid, 'active', store.watchActive, retry);
  const series = useLiveData(uid, 'series', store.watchSeries, retry);
  const days = useLiveData(uid, 'days', store.watchDays, retry);
  const [date, setDate] = useState(() => plannerDate(clock()));
  const [visible, setVisible] = useState(() => !document.hidden);
  const [request, setRequest] = useState(0);
  const [importing, setImporting] = useState(Boolean(api?.readMusicFiles));
  const [fileMessage, setFileMessage] = useState('');
  const [fileError, setFileError] = useState('');
  const [actionError, setActionError] = useState('');
  const [openingError, setOpeningError] = useState('');
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState('gallery');
  const songWindow = useSongWindow();
  const [player] = useState(createMusicPlayer);
  const selected = series.data.find(s => s.id === active.data);
  // 같은 이름의 공부 카드를 여러 시리즈가 담으면 하나만 보여준다.
  const lessons = useMemo(() => [...new Map(series.data.flatMap(s => s.lessons ?? [])
    .map(lesson => [lesson.title, lesson])).values()], [series.data]);
  const selectedId = selected?.id;
  const watchTracks = useMemo(() => (owner, cb, fail) => store.watchTracks(owner, selectedId, cb, fail), [store, selectedId]);
  const watchReviews = useMemo(() => (owner, cb, fail) => store.watchReviews(owner, selectedId, cb, fail), [store, selectedId]);
  const tracks = useLiveData(selectedId ? uid : '', selectedId, watchTracks, retry);
  const reviews = useLiveData(selectedId ? uid : '', selectedId, watchReviews, retry);
  const today = days.data.find(d => d.id === date);
  const past = days.data.filter(d => d.id < date);
  const nextId = nextMorningTrack(!!today, selected, reviews.data)?.id;
  const syncError = active.error || series.error || days.error || reviews.error;
  const loading = active.loading || series.loading || days.loading || reviews.loading;

  useEffect(() => {
    const refresh = () => {
      setDate(plannerDate(clock()));
      setVisible(!document.hidden);
      if (document.hidden) player.stop();
    };
    const reconnect = () => setRetry(n => n + 1);
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', reconnect);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', reconnect);
      document.removeEventListener('visibilitychange', refresh);
      player.stop();
    };
  }, [clock, player]);

  useEffect(() => {
    if (!api?.readMusicFiles || !uid) return;
    let cancelled = false;
    async function syncFiles() {
      setImporting(true);
      setFileError(''); setFileMessage('');
      try {
        const result = await api.readMusicFiles();
        if (cancelled) return;
        if (result.error) { setFileError(result.error); return; }
        let files;
        try { files = result.files.map(readMusicSeries); }
        catch (error) { setFileError(error.message); return; }
        for (const file of files) {
          if (cancelled) return;
          await store.importSeries(uid, file, file === files[0]);
        }
        if (!cancelled && request) setFileMessage(files.length
          ? '시리즈 ' + files.length + '개를 불러왔어요.' : '폴더에 시리즈 JSON 파일이 없어요.');
      } catch { if (!cancelled) setFileError(networkError); }
      finally { if (!cancelled) setImporting(false); }
    }
    queueMicrotask(() => { if (!cancelled) syncFiles(); });
    return () => { cancelled = true; };
  }, [api, uid, store, request]);

  useEffect(() => {
    setOpeningError('');
    if (!visible || !nextId || loading || importing || syncError) return;
    let cancelled = false;
    queueMicrotask(async () => {
      if (cancelled || document.hidden) return;
      try { await store.openDay(uid, date); }
      catch { if (!cancelled) setOpeningError(networkError); }
    });
    return () => { cancelled = true; };
  }, [uid, store, date, active.data, nextId, loading, importing, syncError, retry, visible]);

  const action = async (fn, message = networkError) => {
    setActionError(''); setSaving(true);
    try { await fn(); }
    catch { setActionError(message); }
    finally { setSaving(false); }
  };
  const tracksById = new Map(tracks.data.map(track => [track.id, track]));
  const reviewsById = new Map(reviews.data.map(review => [review.id, review]));
  const cardFor = (card, isMorningCard, { featured, date } = {}) => {
    const tone = (card.number - 1) % 6;
    const rating = card.seriesId && card.seriesId === selectedId
      ? reviewsById.get(card.trackId)?.rating
      : card.rating;
    return <SongPreview card={card} index={tone} featured={featured} date={date} rating={rating}
      onOpen={event => songWindow.open(event, card, isMorningCard, tone)} />;
  };
  const opened = songWindow.detail;
  const liveDay = opened?.isMorningCard && days.data.find(day => day.id === opened.card.id);
  const detail = liveDay ? { ...opened, card: liveDay } : opened;
  const detailView = detail && <SongWindow key={`${detail.card.seriesId}/${detail.card.id}/${detail.isMorningCard}`}
    detail={detail} uid={uid} store={store} lessons={lessons} onClose={songWindow.close} />;
  if (detail && !detail.child) return detailView;

  return <section className="music-gallery" aria-label="음악 갤러리">
    <nav className="music-nav" aria-label="음악 메뉴">
      <button type="button" aria-current={view === 'gallery' ? 'page' : undefined}
        onClick={() => setView('gallery')}>음악 갤러리</button>
      <button type="button" aria-current={view === 'study' ? 'page' : undefined}
        onClick={() => setView('study')}>음악 공부</button>
    </nav>
    {view === 'study' ? <MusicStudy lessons={lessons} player={player} /> : <>
      <div className="music-tools">
        {series.data.length > 1 && <label>시리즈 <select value={selected?.id ?? ''} disabled={saving}
          onChange={event => action(() => store.selectSeries(uid, event.target.value))}>
          {series.data.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>}
        {api?.readMusicFiles && <div className="music-actions">
          <button className="media-edit" type="button" onClick={() => action(async () => {
            if (!await api.openMusicFolder()) throw new Error();
          }, '데이터 폴더를 열지 못했어요.')}>데이터 폴더</button>
          <button className="media-edit" type="button" disabled={importing}
            onClick={() => setRequest(n => n + 1)}>다시 불러오기</button>
        </div>}
      </div>
      {selected && today && (today.seriesId ? today.seriesId !== selectedId : selected.name !== today.seriesName)
        && <p className="media-hint">다음 아침에는 ‘{selected.name}’ 시리즈가 열려요.</p>}
      {fileMessage && <p className="media-hint" role="status">{fileMessage}</p>}
      {fileError && <p className="calendar-error" role="alert">{fileError}</p>}
      {(syncError || tracks.error || actionError || openingError) && <div className="calendar-error" role="alert">
        {actionError || openingError || networkError} <button type="button" className="media-edit"
          onClick={() => { setActionError(''); setRetry(n => n + 1); }}>다시 시도</button>
      </div>}
      <section aria-label="오늘의 아침 음악">
        <h2 className="media-section-title">오늘의 아침 음악</h2>
        {today ? cardFor(today, true, { featured: true }) : <div className="media-empty" role="status">
          {syncError || openingError ? '오늘의 카드를 열지 못했어요.'
            : loading || importing || nextId ? '오늘의 음악을 불러오는 중이에요.'
            : selected ? '이 시리즈의 모든 곡에 별점을 남겼어요.'
            : api?.readMusicFiles ? '데이터 폴더에 시리즈 JSON 파일을 넣고 다시 불러오세요.'
            : 'PC의 음악 갤러리에서 시리즈를 불러오면 여기에 표시돼요.'}
        </div>}
      </section>
      {selected && <section aria-label="시리즈 곡 둘러보기">
        <h2 className="media-section-title">시리즈 곡 둘러보기</h2>
        {tracks.loading && <p className="media-hint" role="status">시리즈 곡을 불러오는 중이에요.</p>}
        <ul className="music-grid music-preview">{selected.order.map((id, index) => {
          const track = tracksById.get(id);
          return track && <li key={id}>
            {cardFor({ id, seriesId: selectedId, trackId: id, seriesName: selected.name, number: index + 1, track }, false)}
          </li>;
        })}</ul>
      </section>}
      <section aria-label="지난 아침 음악">
        <h2 className="media-section-title">지난 아침 음악</h2>
        {past.length ? <ul className="music-grid music-history">{past.map(card => <li key={card.id}>
          {cardFor(card, true, { date: card.id })}
        </li>)}</ul> : !loading && <p className="media-hint">지난 아침에 열었던 곡이 여기에 모여요.</p>}
      </section>
    </>}
    {detailView}
  </section>;
}
