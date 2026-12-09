import React from 'react';
import MusicGallery from '../../src/features/music/MusicGallery';
import { nextMorningTrack, readMusicSeries } from '../../src/features/music/musicModel.mjs';
import example from './jazz.json';

const file = readMusicSeries({ filename: 'jazz.json', data: example });
const clock = () => new Date(2026, 11, 9, 8);
function feed(initial) {
  let value = initial, notify;
  return {
    read: () => value,
    watch: (_uid, cb) => { notify = cb; cb(value); return () => { notify = null; }; },
    put: next => { value = next; notify?.(value); },
  };
}
const phone = new URLSearchParams(location.search).has('phone');
const previewSeries = f => ({ id: f.id, name: f.name, order: f.tracks.map(track => track.id), seen: [f.tracks[0].id] });
const series = feed(phone ? [previewSeries(file)] : []);
const card = (id, number) => ({ id, seriesName: file.name, number, track: file.tracks[number - 1], liked: false });
const days = feed([card('2026-12-08', 1)]);
const store = {
  watchActive: (_uid, cb) => { cb(file.id); return () => {}; },
  watchSeries: series.watch, watchDays: days.watch,
  importSeries: async (_uid, data) => { if (!series.read().length) series.put([previewSeries(data)]); },
  openDay: async (_uid, id) => {
    const current = series.read()[0];
    const next = nextMorningTrack(days.read().some(day => day.id === id), current);
    if (!next) return;
    days.put([card(id, next.number), ...days.read()]);
    series.put([{ ...current, seen: [...current.seen, next.id] }]);
  },
  like: async (_uid, id, liked) => days.put(days.read().map(d => d.id === id ? { ...d, liked } : d)),
};
export function MusicFixture() {
  return <MusicGallery uid="예시" store={store} clock={clock} />;
}
