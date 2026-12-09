import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { createMusicStore } from '../src/features/music/musicService.mjs';
import { readMusicSeries } from '../src/features/music/musicModel.mjs';

const uid = 'music-owner';
const sample = JSON.parse(fs.readFileSync(new URL('./fixtures/jazz.json', import.meta.url), 'utf8'));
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
  await Promise.all([pc.openDay(uid, date), mobile.openDay(uid, date)]);
  await mobile.like(uid, date, true);
  const first = (await getDoc(ref(desktop, 'days', date))).data();
  assert.equal(first.track.title, 'Peace Piece');
  assert.equal(first.liked, true);
  assert.deepEqual((await getDoc(ref(phone, 'series', 'jazz'))).data().seen, ['peace-piece']);
  await pc.importSeries(uid, { ...file, digest: 'b'.repeat(64), tracks: [file.tracks[1]] });
  assert.equal((await getDoc(ref(phone, 'series', 'jazz', 'tracks', 'peace-piece'))).exists(), false);
  await mobile.openDay(uid, date);
  assert.deepEqual((await getDoc(ref(phone, 'days', date))).data(), first);
  await mobile.openDay(uid, '2026-12-10');
  assert.equal((await getDoc(ref(desktop, 'days', '2026-12-10'))).data().track.title, 'Blue in Green');
  await pc.openDay(uid, '2026-12-11');
  assert.equal((await getDoc(ref(phone, 'days', '2026-12-11'))).exists(), false);
  await pc.importSeries(uid, { ...file, id: 'next', name: '다음 시리즈' });
  assert.equal((await getDoc(ref(phone))).data().activeSeries, 'next');
  await mobile.selectSeries(uid, 'next');
  await pc.importSeries(uid, { ...file, id: 'third', name: '세 번째 시리즈' });
  assert.equal((await getDoc(ref(desktop))).data().activeSeries, 'next');
  await pc.openDay(uid, '2026-12-11');
  assert.equal((await getDoc(ref(phone, 'days', '2026-12-11'))).data().seriesName, '다음 시리즈');
});

test('본인만 읽고 쓰며 곡·날짜·시리즈의 필드와 값 범위를 검사한다', async () => {
  const db = env.authenticatedContext(uid).firestore();
  const root = doc(db, 'musicGalleries', uid);
  const series = doc(root, 'series', 'bad');
  const song = doc(series, 'tracks', 'song');
  const { id, ...track } = file.tracks[0];
  const card = { seriesName: file.name, number: 1, track, liked: false };
  const day = doc(root, 'days', '2026-12-12');
  for (const other of [env.authenticatedContext('other'), env.unauthenticatedContext()]) {
    const foreign = doc(other.firestore(), 'musicGalleries', uid);
    for (const suffix of [[], ['series', 'bad'], ['series', 'bad', 'tracks', id], ['days', '2026-12-12']]) {
      await assertFails(getDoc(suffix.length ? doc(foreign, ...suffix) : foreign));
    }
    await assertFails(setDoc(doc(foreign, 'days', '2026-12-12'), card));
    await assertFails(setDoc(doc(foreign, 'series', 'bad', 'tracks', id), track));
  }
  await assertFails(updateDoc(root, { activeSeries: 'missing' }));
  await assertFails(setDoc(series, { name: '예시', order: [id, id], seen: [], digest: file.digest }));
  await assertFails(setDoc(song, { ...track, videoId: '다른 주소' }));
  await assertFails(setDoc(song, { ...track, url: '추가 필드' }));
  await assertFails(setDoc(day, { ...card, number: 0 }));
  await assertFails(setDoc(doc(root, 'days', '오늘'), card));
  await setDoc(day, card);
  await assertFails(updateDoc(day, { liked: 1 }));
  await assertFails(updateDoc(day, { seriesName: '변경' }));
});

test('오늘과 지난 아침 음악을 날짜 최신순으로 구독한다', { timeout: 10000 }, async () => {
  const listenerUid = 'music-day-listener-owner';
  const db = env.authenticatedContext(listenerUid).firestore();
  const store = createMusicStore(db);
  await store.importSeries(listenerUid, file);
  await store.openDay(listenerUid, '2026-12-09');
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
