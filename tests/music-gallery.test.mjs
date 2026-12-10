import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readMusicFiles } from '../electron/music-files.cjs';
import { nextMorningTrack, readMusicSeries, musicUrl } from '../src/features/music/musicModel.mjs';
import { getMusicLesson, musicStoryParts, studyBasics, studyChords, studyTerms } from '../src/features/music/musicTheory.mjs';
import { plannerDate } from '../src/features/planner/scheduleTime.mjs';

test('새벽 5시에 날짜가 바뀌고 별점 없이 먼저 본 곡과 한 줄 평만 남긴 곡은 아침 카드 후보에 남는다', () => {
  const series = { order: ['b', 'a', 'c'], seen: ['a', 'b'] };
  const reviews = [{ id: 'b', rating: 1 }, { id: 'a', note: '반주가 차분해요.' }];
  assert.deepEqual(nextMorningTrack(false, series, reviews), { id: 'a', number: 2 });
  assert.equal(nextMorningTrack(true, series, reviews), null);
  assert.equal(nextMorningTrack(false, series, [...reviews, { id: 'a', rating: 5 }, { id: 'c', rating: 3 }]), null);
  assert.equal(plannerDate(new Date(2026, 11, 9, 4, 59)), '2026-12-08');
  assert.equal(plannerDate(new Date(2026, 11, 9, 5)), '2026-12-09');
});

test('요루시카 재즈 카드에 쓰인 코드와 용어를 클릭할 수 있고 곡 제목 A는 오인하지 않는다', () => {
  const story = '〈Take the A Train〉이나 Take the A Train은 링크되지 않지만, ABC 뒤에 E9에서 A7로, 다시 Dmaj7로 이어져요. '
    + '도미넌트의 연쇄. Dm7 → G7, Em7 → A7, C가 나와요. '
    + '도미넌트와 바탕음, 긴장과 해소, 재즈 스탠더드, 샘플링된 뱀프, 애시드 재즈의 그루브와 즉흥연주와 리프.';
  const parts = musicStoryParts(story);
  assert.equal(parts.map(part => part.text).join(''), story);
  const lessons = parts.filter(part => part.lesson);
  assert.deepEqual(lessons.map(part => part.text), ['E9', 'A7', 'Dmaj7', '도미넌트', 'Dm7', 'G7', 'Em7', 'A7', 'C',
    '도미넌트', '긴장과 해소', '재즈 스탠더드', '뱀프', '애시드 재즈', '그루브']);
  assert.ok(lessons.every(part => part.lesson.events.length > 1));
  assert.equal(lessons[0].lesson.example, '미 · 솔♯ · 시 · 레 · 파♯');
  const dominant = lessons.find(part => part.text === '도미넌트').lesson;
  assert.equal(dominant.example, 'G7 → C');
  assert.deepEqual(dominant.events.map(event => event.notes), [[43, 53, 59, 62], [48, 52, 60, 64]]);
  assert.equal(studyBasics.length, 5);
  for (const title of [...studyBasics, ...studyTerms, ...studyChords, 'Abmaj7']) {
    const { description, role, listening, events, examples } = getMusicLesson(title);
    assert.ok(description && role && listening && events.length > 1, title);
    assert.ok(Array.isArray(examples) && examples.length >= 2, `${title} 비교 예시`);
  }
  for (const removed of ['샘플링', '즉흥연주', '바탕음', '리프', 'constructor']) {
    assert.equal(getMusicLesson(removed), null);
  }
});

test('새 음악 용어는 조사와 함께 링크되고 곡 제목 속 단어는 건너뛴다', () => {
  const story = '스윙의 탄력과 셔플을 비교해 봐요. 〈C Jam Blues〉는 블루스, 《보사노바와 스윙》은 제목이에요. 보사노바에서는 화음이 박 사이에 들어와요.';
  const parts = musicStoryParts(story);
  assert.equal(parts.map(part => part.text).join(''), story);
  assert.deepEqual(parts.filter(part => part.lesson).map(part => part.text), ['스윙', '셔플', '블루스', '보사노바']);
});

test('새 용어의 소리 예시는 박의 위치나 블루 노트 하나를 비교할 수 있다', () => {
  const rhythms = ['스윙', '셔플', '보사노바'];
  for (const title of [...rhythms, '블루스']) {
    assert.ok(studyTerms.includes(title), title);
    const { example, events, examples } = getMusicLesson(title);
    assert.ok(example, title);
    assert.ok(examples.length >= 2 && examples.length <= 3, title);
    for (const phrase of [events, ...examples.map(item => item.events)]) {
      assert.ok(phrase.length > 1, title);
      for (const event of phrase) {
        assert.ok(Number.isFinite(event.beat) && event.beat >= 0, title);
        assert.ok(Number.isFinite(event.length) && event.length * .8 > .018, title);
        assert.ok(event.notes.length && event.notes.every(note => Number.isInteger(note) && note >= 0 && note <= 127), title);
        assert.ok(['beat', 'harmony'].includes(event.sound), title);
      }
    }
  }

  for (const title of rhythms) {
    const [even, syncopated] = getMusicLesson(title).examples.map(item => item.events);
    assert.deepEqual(even.map(event => event.notes), syncopated.map(event => event.notes), title);
    const moved = even.filter((event, i) => event.beat !== syncopated[i].beat);
    assert.ok(moved.length > 0 && moved.length < even.length, title);
  }
  const [plain, blue] = getMusicLesson('블루스').examples.map(item => item.events);
  assert.deepEqual(blue.map((event, i) => event.notes.map((note, j) => note - plain[i].notes[j]).filter(Boolean)).flat(), [-1]);
  assert.deepEqual(blue.map(event => event.beat), plain.map(event => event.beat));
});

test('기존 시리즈와 출처를 붙인 새 상세 설명을 함께 읽고 잘못된 출처를 거절한다', async () => {
  const data = JSON.parse(await fs.readFile(new URL('./fixtures/jazz.json', import.meta.url), 'utf8'));
  const details = JSON.parse(await fs.readFile(new URL('./fixtures/music-details.json', import.meta.url), 'utf8'));
  data.tracks[1].details = details;
  const read = () => readMusicSeries({ filename: 'jazz.json', data }).tracks;
  assert.equal(read()[0].details, undefined);
  assert.deepEqual(read()[1].details, details);
  for (const sources of [[], [details.artist.sources[0], { label: '잘못된 주소', url: 'javascript:alert(1)' }]]) {
    data.tracks[1].details = { ...details, artist: { ...details.artist, sources } };
    assert.throws(read, /jazz\.json.*2번째 곡의 출처/);
  }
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
