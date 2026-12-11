import React from 'react';
import MusicGallery from '../../src/features/music/MusicGallery';
import { nextMorningTrack, readMusicSeries } from '../../src/features/music/musicModel.mjs';
import example from './jazz.json';
import details from './music-details.json';

const file = readMusicSeries({ filename: 'jazz.json', data: {
  ...example, tracks: [...example.tracks, { id: 'bremen', title: '브레멘', artist: '요루시카', album: '환등',
    story: 'E9에서 A7로, Dmaj7로 이어지는 도미넌트의 연쇄예요.', details },
  { id: 'rewrite', title: '리라이트', artist: '아지캉', album: '솔파', story: '파워 코드로 C#m을 단단하게 짚어요.',
    details: { ...details, format: 2, lyrics: { label: '나무위키', url: 'https://namu.wiki/w/Re:Re:#s-5' } } }],
  lessons: [{ title: '파워 코드', description: '두 음만 울리는 코드예요.', chords: ['E', 'E5'] }],
} });
const clock = () => new Date(2026, 11, 9, 8);
function feed(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    read: () => value,
    watch: (_uid, cb) => { listeners.add(cb); cb(value); return () => listeners.delete(cb); },
    put: next => { value = next; for (const cb of listeners) cb(value); },
  };
}
const phone = new URLSearchParams(location.search).has('phone');
const previewSeries = f => ({ id: f.id, name: f.name, order: f.tracks.map(track => track.id), seen: [f.tracks[0].id],
  lessons: f.lessons });
const series = feed(phone ? [previewSeries(file)] : []);
const card = (id, number) => ({ id, seriesName: file.name, seriesId: file.id, trackId: file.tracks[number - 1].id,
  number, track: file.tracks[number - 1], liked: false });
const previous = card('2026-12-08', 1);
const days = feed([{ id: previous.id, seriesName: previous.seriesName, number: previous.number, track: previous.track, liked: true }]);
const reviews = new Map(file.tracks.map(track => [track.id, feed(track.id === 'peace-piece' ? { rating: 4 } : {})]));
const allReviews = () => [...reviews].map(([id, review]) => ({ id, ...review.read() }));
const ratings = feed(allReviews());
const tracks = feed(file.tracks);
globalThis.musicFixtureStats = {
  days: () => days.read(), reviews: allReviews,
  reloadDetails: () => tracks.put(file.tracks.map(track => ({ ...track, details,
    story: track.id === 'peace-piece' ? '새 듣기 포인트에서 그루브를 찾아보세요.' : track.story }))),
};
const store = {
  watchActive: (_uid, cb) => { cb(file.id); return () => {}; },
  watchSeries: series.watch, watchDays: days.watch,
  watchTracks: (uid, _id, cb) => tracks.watch(uid, cb),
  watchTrack: (uid, { trackId }, cb) => tracks.watch(uid, values => cb(values.find(track => track.id === trackId))),
  watchReviews: (uid, _id, cb) => ratings.watch(uid, cb),
  watchReview: (uid, identity, cb) => reviews.get(identity.trackId).watch(uid, cb),
  findLegacyTrack: async () => ({ seriesId: file.id, trackId: 'peace-piece' }),
  importSeries: async () => { if (!series.read().length) series.put([previewSeries(file)]); },
  openDay: async (_uid, id) => {
    const current = series.read()[0];
    const next = nextMorningTrack(days.read().some(day => day.id === id), current, allReviews());
    if (!next) return;
    days.put([card(id, next.number), ...days.read()]);
    series.put([{ ...current, seen: [...current.seen, next.id] }]);
  },
  saveReview: async (_uid, { identity }, patch) => {
    const review = reviews.get(identity.trackId);
    review.put({ ...review.read(), ...patch });
    ratings.put(allReviews());
  },
};
export function MusicFixture() {
  return <MusicGallery uid="예시" store={store} clock={clock} />;
}
