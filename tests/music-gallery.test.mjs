import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readMusicFiles } from '../electron/music-files.cjs';
import { nextMorningTrack, readMusicSeries, musicUrl } from '../src/features/music/musicModel.mjs';
import { plannerDate } from '../src/features/planner/scheduleTime.mjs';

test('이미 열었던 날을 보존하고 순서가 바뀌어도 본 곡을 건너뛴다', () => {
  const series = { order: ['b', 'a', 'c'], seen: ['a', 'b'] };
  assert.deepEqual(nextMorningTrack(false, series), { id: 'c', number: 3 });
  assert.equal(nextMorningTrack(true, series), null);
  assert.equal(nextMorningTrack(false, { ...series, seen: ['a', 'b', 'c'] }), null);
  assert.equal(plannerDate(new Date(2026, 11, 9, 4, 59)), '2026-12-08');
  assert.equal(plannerDate(new Date(2026, 11, 9, 5)), '2026-12-09');
});

test('폴더의 예시 JSON과 BOM을 읽으며 중복 ID·잘못된 내용은 파일명과 함께 알린다', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'planer-music-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const example = await fs.readFile(new URL('./fixtures/jazz.json', import.meta.url), 'utf8');
  await fs.writeFile(path.join(dir, 'jazz.json'), '\uFEFF' + example);
  await fs.writeFile(path.join(dir, '메모.txt'), '시리즈를 만들 때 쓴 메모');
  const [file] = await readMusicFiles(dir);
  const series = readMusicSeries(file);
  assert.equal(series.id, 'jazz');
  assert.match(series.digest, /^[a-f0-9]{64}$/);
  assert.equal(series.tracks.length, 2);
  assert.equal(musicUrl(series.tracks[1]), 'https://music.youtube.com/search?q=Miles+Davis+Blue+in+Green');
  assert.equal(musicUrl({ videoId: 'Ab12_Cd-efG' }), 'https://music.youtube.com/watch?v=Ab12_Cd-efG');
  const track = file.data.tracks[0];
  for (const tracks of [[track, track], [{ ...track, videoId: 'https://example.com' }], [{ ...track, story: ' ' }]]) {
    assert.throws(() => readMusicSeries({ ...file, data: { ...file.data, tracks } }), /jazz\.json/);
  }
  await fs.writeFile(path.join(dir, 'broken.json'), '{');
  await assert.rejects(readMusicFiles(dir), /broken\.json/);
});
