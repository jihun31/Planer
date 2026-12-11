import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { createMusicStore } from '../src/features/music/musicService.mjs';
import { readMusicSeries } from '../src/features/music/musicModel.mjs';

const uid = 'music-owner';
const sample = JSON.parse(fs.readFileSync(new URL('./fixtures/jazz.json', import.meta.url), 'utf8'));
const details = JSON.parse(fs.readFileSync(new URL('./fixtures/music-details.json', import.meta.url), 'utf8'));
const file = readMusicSeries({ filename: 'jazz.json', data: sample, digest: 'a'.repeat(64) });
let env;
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-planer-security',
    firestore: { host: '127.0.0.1', port: 8088, rules: fs.readFileSync('firestore.rules', 'utf8') } });
});
after(async () => { await env?.cleanup(); });

test('PC와 폰이 동시에 열어도 한 장이며 선택·수정·반응을 양쪽에서 함께 본다', async () => {
  const desktop = env.authenticatedContext(uid).firestore();
  const phone = env.authenticatedContext(uid).firestore();
  const pc = createMusicStore(desktop), mobile = createMusicStore(phone);
  const ref = (db, ...parts) => doc(db, 'musicGalleries', uid, ...parts);
  await pc.importSeries(uid, file);
  const date = '2026-12-09';
  const firstSong = { identity: { seriesId: 'jazz', trackId: 'peace-piece' } };
  const secondSong = { identity: { seriesId: 'jazz', trackId: 'blue-in-green' } };
  await mobile.saveReview(uid, firstSong, { note: '한 줄 평만 남겨요.' });
  assert.equal((await getDoc(ref(desktop, 'days', date))).exists(), false);
  await Promise.all([pc.openDay(uid, date), mobile.openDay(uid, date)]);
  const first = (await getDoc(ref(desktop, 'days', date))).data();
  assert.equal(first.track.title, 'Peace Piece');
  assert.equal(first.trackId, 'peace-piece');
  assert.equal(first.seriesId, 'jazz');
  assert.deepEqual((await getDoc(ref(phone, 'series', 'jazz'))).data().seen, ['peace-piece']);
  await mobile.openDay(uid, '2026-12-10');
  assert.equal((await getDoc(ref(desktop, 'days', '2026-12-10'))).data().trackId, 'peace-piece');
  await Promise.all([
    pc.saveReview(uid, firstSong, { rating: 4.5 }),
    mobile.saveReview(uid, firstSong, { note: '마지막 화음이 좋아요.' }),
  ]);
  let stop;
  try {
    const phoneReview = await new Promise((resolve, reject) => {
      stop = mobile.watchReview(uid, firstSong.identity, review => {
        if (review.rating === 4.5 && review.note === '마지막 화음이 좋아요.') resolve(review);
      }, reject);
    });
    assert.deepEqual(phoneReview, { rating: 4.5, note: '마지막 화음이 좋아요.' });
  } finally { stop?.(); }
  await mobile.openDay(uid, '2026-12-11');
  assert.equal((await getDoc(ref(desktop, 'days', '2026-12-11'))).data().trackId, 'blue-in-green');
  await pc.saveReview(uid, secondSong, { rating: 5 });
  await pc.importSeries(uid, { ...file, digest: 'b'.repeat(64), tracks: [file.tracks[1]] });
  assert.equal((await getDoc(ref(phone, 'series', 'jazz', 'tracks', 'peace-piece'))).exists(), false);
  await mobile.openDay(uid, date);
  assert.deepEqual((await getDoc(ref(phone, 'days', date))).data(), first);
  await pc.importSeries(uid, { ...file, digest: 'c'.repeat(64), tracks: [...file.tracks].reverse() });
  await pc.openDay(uid, '2026-12-12');
  assert.equal((await getDoc(ref(phone, 'days', '2026-12-12'))).exists(), false);
  assert.equal((await getDoc(ref(phone, 'series', 'jazz', 'reviews', 'peace-piece'))).data().rating, 4.5);
  await pc.importSeries(uid, { ...file, id: 'next', name: '다음 시리즈' });
  assert.equal((await getDoc(ref(phone))).data().activeSeries, 'next');
  await mobile.selectSeries(uid, 'next');
  await pc.importSeries(uid, { ...file, id: 'third', name: '세 번째 시리즈' });
  assert.equal((await getDoc(ref(desktop))).data().activeSeries, 'next');
  await pc.openDay(uid, '2026-12-12');
  assert.equal((await getDoc(ref(phone, 'days', '2026-12-12'))).data().seriesName, '다음 시리즈');
});

test('미리 별점을 준 곡은 아침에 건너뛰고 남은 순서로 첫 카드를 연다', async () => {
  const owner = 'music-preview-owner';
  const db = env.authenticatedContext(owner).firestore();
  const store = createMusicStore(db);
  await store.importSeries(owner, file);
  await store.saveReview(owner, { identity: { seriesId: 'jazz', trackId: 'peace-piece' } }, { rating: 2 });
  await store.openDay(owner, '2026-12-09');
  const { number, trackId } = (await getDoc(doc(db, 'musicGalleries', owner, 'days', '2026-12-09'))).data();
  assert.deepEqual({ number, trackId }, { number: 2, trackId: 'blue-in-green' });
});

test('상세 설명을 다시 불러와도 기존 카드·평가·시리즈 선택을 보존하고 새 카드에 상세를 저장한다', async () => {
  const owner = 'music-details-owner';
  const db = env.authenticatedContext(owner).firestore();
  const root = doc(db, 'musicGalleries', owner);
  const series = doc(root, 'series', file.id);
  const store = createMusicStore(db);
  const sources = ['first', 'second', 'third'].map(name => ({ label: name, url: `https://example.com/${name}` }));
  const fullDetails = { ...details, listeningSources: sources,
    artist: { ...details.artist, sources }, background: { ...details.background, sources },
    interpretation: { ...details.interpretation, sources } };
  const extraTracks = [1, 2, 3, 4].map(number => ({ ...file.tracks[1], id: `extra-song-${number}` }));
  const tracks = [...file.tracks, ...extraTracks].map(track => ({ ...track, details: fullDetails }));
  const trackId = tracks[0].id;
  const identity = { seriesId: file.id, trackId };
  const review = { rating: 4, note: '원래 남긴 한 줄 평' };
  const oldDay = doc(root, 'days', '2026-12-09');
  await store.importSeries(owner, file);
  await store.selectSeries(owner, file.id);
  await store.openDay(owner, oldDay.id);
  const original = (await getDoc(oldDay)).data();
  await store.saveReview(owner, { identity }, review);
  const updated = { ...file, tracks, digest: 'd'.repeat(64) };
  // 기본 정보만 올라간 뒤 중단됐거나 이전 앱에서 같은 파일을 열었던 경우도 이어간다.
  await store.importSeries(owner, { ...updated, tracks: [...file.tracks, ...extraTracks] });
  await store.importSeries(owner, updated);
  const track = doc(series, 'tracks', trackId);
  let stop;
  try {
    const reloaded = await new Promise((resolve, reject) => { stop = store.watchTrack(owner, identity, resolve, reject); });
    assert.deepEqual(reloaded.details, fullDetails);
  } finally { stop?.(); }
  assert.deepEqual((await getDoc(oldDay)).data(), original);
  assert.equal(original.track.details, undefined);
  assert.deepEqual((await getDoc(doc(series, 'reviews', trackId))).data(), review);
  assert.deepEqual((await getDoc(root)).data(), { activeSeries: file.id, selected: true });
  assert.equal((await getDoc(series)).data().detailsReady, true);
  for (const song of tracks) assert.deepEqual((await getDoc(doc(series, 'tracks', song.id))).data().details, fullDetails);
  await store.openDay(owner, '2026-12-10');
  const next = (await getDoc(doc(root, 'days', '2026-12-10'))).data();
  assert.equal(next.trackId, tracks[1].id);
  assert.deepEqual(next.track.details, fullDetails);

  const validSource = details.background.sources[0];
  for (const invalid of [null, { ...details, extra: true }, { ...details, artistIntro: '가'.repeat(201) },
    { ...details, listeningSources: [] }, { ...details, listeningSources: Array(4).fill(validSource) },
    { ...details, listeningSources: [validSource, validSource, { ...validSource, url: 'javascript:alert(1)' }] },
    { ...details, interpretation: { text: '감상', sources: [{ ...validSource, extra: true }] } }]) {
    await assertFails(updateDoc(track, { details: invalid }));
  }
});

test('예전 좋아요를 보존하며 같은 곡의 별점을 연결하고 찾을 수 없는 카드에는 따로 평가를 남긴다', async () => {
  const owner = 'legacy-music-owner';
  const db = env.authenticatedContext(owner).firestore();
  const store = createMusicStore(db);
  const root = doc(db, 'musicGalleries', owner);
  const series = doc(root, 'series', file.id);
  const day = doc(root, 'days', '2026-12-08');
  const archive = doc(root, 'days', '2026-12-07');
  const { id, ...track } = file.tracks[0];
  await store.importSeries(owner, file);
  await updateDoc(series, { seen: [id] });
  const old = { seriesName: file.name, track, number: 1, liked: false };
  await setDoc(day, old);
  await updateDoc(day, { liked: true });
  await setDoc(archive, { ...old, seriesName: '이름이 바뀐 시리즈' });
  const card = (await getDoc(day)).data();
  const identity = await store.findLegacyTrack(owner, card);
  assert.deepEqual(identity, { seriesId: file.id, trackId: id });
  assert.equal((await getDoc(doc(series, 'reviews', id))).exists(), false);
  await store.saveReview(owner, { identity, legacyDate: day.id }, { rating: 3 });
  assert.deepEqual((await getDoc(day)).data(), { ...card, ...identity });
  await store.importSeries(owner, { ...file, digest: 'c'.repeat(64), name: '시리즈 이름 변경', tracks: [file.tracks[1]] });
  await store.saveReview(owner, { identity }, { note: '오래 남아요.' });
  assert.deepEqual((await getDoc(doc(series, 'reviews', id))).data(), { rating: 3, note: '오래 남아요.' });
  const unmapped = await store.findLegacyTrack(owner, (await getDoc(archive)).data());
  assert.equal(unmapped, null);
  await store.saveReview(owner, { identity: unmapped, legacyDate: archive.id }, { rating: 5 });
  assert.equal((await getDoc(archive)).data().rating, 5);
});

test('본인만 읽고 쓰며 곡·날짜·시리즈의 필드와 값 범위를 검사한다', async () => {
  const db = env.authenticatedContext(uid).firestore();
  const root = doc(db, 'musicGalleries', uid);
  const series = doc(root, 'series', 'bad');
  const song = doc(series, 'tracks', 'song');
  const { id, ...track } = file.tracks[0];
  const card = { seriesName: file.name, number: 1, track, liked: false };
  const day = doc(root, 'days', '2026-12-13');
  const review = doc(root, 'series', 'jazz', 'reviews', 'song');
  for (const other of [env.authenticatedContext('other'), env.unauthenticatedContext()]) {
    const foreign = doc(other.firestore(), 'musicGalleries', uid);
    for (const suffix of [[], ['series', 'bad'], ['series', 'bad', 'tracks', id], ['days', day.id], ['series', 'jazz', 'reviews', 'song']]) {
      await assertFails(getDoc(suffix.length ? doc(foreign, ...suffix) : foreign));
    }
    await assertFails(setDoc(doc(foreign, 'days', day.id), card));
    await assertFails(setDoc(doc(foreign, 'series', 'bad', 'tracks', id), track));
    await assertFails(setDoc(doc(foreign, 'series', 'jazz', 'reviews', 'song'), { rating: 5 }));
  }
  await assertFails(updateDoc(root, { activeSeries: 'missing' }));
  await assertFails(setDoc(series, { name: '예시', order: [id, id], seen: [], digest: file.digest }));
  await assertFails(setDoc(song, { ...track, videoId: '다른 주소' }));
  await assertFails(setDoc(song, { ...track, url: '추가 필드' }));
  await assertFails(setDoc(day, { ...card, number: 0 }));
  await assertFails(setDoc(day, { ...card, seriesId: 'jazz' }));
  await assertFails(setDoc(day, { ...card, seriesId: 'jazz', trackId: 'blue-in-green' }));
  await assertFails(setDoc(doc(root, 'days', '오늘'), card));
  await setDoc(day, card);
  await assertFails(updateDoc(day, { liked: 1 }));
  await assertFails(updateDoc(day, { seriesName: '변경' }));
  for (const invalid of [{ rating: 0 }, { rating: 6 }, { rating: 2.25 }, { rating: '5' }, { rating: null },
    { note: '가'.repeat(201) }, { note: '첫 줄\n다음 줄' }, { extra: true }]) {
    await assertFails(setDoc(review, invalid));
    await assertFails(updateDoc(day, invalid));
  }
  await assertFails(setDoc(review, {}));
  await setDoc(review, { note: '가'.repeat(200) });
  await updateDoc(review, { rating: 1, note: '' });
  await updateDoc(day, { rating: 0.5 });
  await assertFails(updateDoc(day, { seriesId: 'jazz', trackId: id }));
});

test('오늘과 지난 아침 음악을 날짜 최신순으로 구독한다', { timeout: 10000 }, async () => {
  const listenerUid = 'music-day-listener-owner';
  const db = env.authenticatedContext(listenerUid).firestore();
  const store = createMusicStore(db);
  await store.importSeries(listenerUid, file);
  await store.openDay(listenerUid, '2026-12-09');
  await store.saveReview(listenerUid, { identity: { seriesId: 'jazz', trackId: 'peace-piece' } }, { rating: 4 });
  await store.openDay(listenerUid, '2026-12-10');

  let stop;
  try {
    const days = await new Promise((resolve, reject) => {
      stop = store.watchDays(listenerUid, resolve, reject);
    });
    assert.deepEqual(days.map(day => day.id), ['2026-12-10', '2026-12-09']);
  } finally {
    stop?.();
  }
});

test('format 2 설명·가사 링크·공부 카드를 올리고 아침 카드와 옛 설명을 함께 지킨다', async () => {
  const owner = 'music-format-owner';
  const db = env.authenticatedContext(owner).firestore();
  const store = createMusicStore(db);
  const ref = (...parts) => doc(db, 'musicGalleries', owner, ...parts);
  const source = { label: '자료', url: 'https://example.com/source' };
  const full = { ...details, format: 2, lyrics: source };
  for (const key of ['artist', 'background', 'interpretation']) full[key] = { ...full[key], sources: [source, source, source] };
  full.listeningSources = [source, source, source];
  const lessons = [{ title: '파워 코드', description: '두 음 코드예요.', chords: ['E5'] }];
  const next = readMusicSeries({ filename: 'format.json', digest: 'd'.repeat(64), data: { series: '새 형식', lessons,
    tracks: [{ ...sample.tracks[0], details: full }, { ...sample.tracks[1], details }] } });
  await store.importSeries(owner, next);
  const series = (await getDoc(ref('series', 'format'))).data();
  assert.deepEqual(series.lessons, lessons);
  assert.equal(series.detailsReady, true);
  assert.deepEqual((await getDoc(ref('series', 'format', 'tracks', 'peace-piece'))).data().details, full);
  assert.deepEqual((await getDoc(ref('series', 'format', 'tracks', 'blue-in-green'))).data().details, details);
  await store.openDay(owner, '2026-12-09');
  assert.deepEqual((await getDoc(ref('days', '2026-12-09'))).data().track.details, full);
  assert.deepEqual((await getDoc(ref('series', 'format'))).data().seen, ['peace-piece']);
  await assertFails(updateDoc(ref('series', 'format', 'tracks', 'peace-piece'), { 'details.format': 3 }));
  await assertFails(updateDoc(ref('series', 'format', 'tracks', 'peace-piece'),
    { 'details.lyrics': { label: '가사', url: 'http://example.com/x' } }));
  await assertFails(updateDoc(ref('series', 'format'), { lessons: Array(61).fill(lessons[0]) }));
});
