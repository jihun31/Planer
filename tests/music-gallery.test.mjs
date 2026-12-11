import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readMusicFiles } from '../electron/music-files.cjs';
import { nextMorningTrack, readMusicSeries, musicUrl } from '../src/features/music/musicModel.mjs';
import { chordGroups, getMusicLesson, musicStoryParts, studyBasics, studyChords, studyTerms } from '../src/features/music/musicTheory.mjs';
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

test('format 2 설명은 옛 앱이 읽는 세 칸을 남기고 아티스트 소개를 생략할 수 있으며 가사 링크를 담는다', async () => {
  const data = JSON.parse(await fs.readFile(new URL('./fixtures/jazz.json', import.meta.url), 'utf8'));
  const old = JSON.parse(await fs.readFile(new URL('./fixtures/music-details.json', import.meta.url), 'utf8'));
  const lyrics = { label: '나무위키', url: 'https://namu.wiki/w/Re:Re:#s-5' };
  const read = details => {
    data.tracks[0].details = details;
    return readMusicSeries({ filename: 'jazz.json', data }).tracks[0].details;
  };
  assert.deepEqual(read({ ...old, format: 2, lyrics }), { ...old, format: 2, lyrics });
  const { artist: _artist, ...withoutArtist } = old;
  assert.deepEqual(read({ ...withoutArtist, format: 2 }).artist, { text: old.artistIntro, sources: old.background.sources });
  assert.throws(() => read(withoutArtist), /아티스트 배경/);
  assert.throws(() => read({ ...old, format: 3 }), /format/);
  assert.throws(() => read({ ...old, format: 2, lyrics: { label: '가사', url: 'javascript:alert(1)' } }), /출처/);
  // 형식을 올리지 않은 설명의 모양은 전과 같다.
  assert.deepEqual(read({ ...old, lyrics }), old);
});

test('시리즈 파일의 공부 카드는 새 설명에서 링크되고 코드가 있을 때만 소리 예시가 생긴다', async () => {
  const data = JSON.parse(await fs.readFile(new URL('./fixtures/jazz.json', import.meta.url), 'utf8'));
  const read = lessons => readMusicSeries({ filename: 'jazz.json', data: { ...data, lessons } });
  assert.equal(readMusicSeries({ filename: 'jazz.json', data }).lessons, undefined);
  const cards = read([
    { title: '파워 팝', description: '힘찬 팝이에요.' },
    { title: '파워 코드', description: '두 음 코드예요.', role: '록 반주에 써요.', chords: ['E', 'E5', 'G#m7'] },
  ]).lessons;
  const story = '파워 팝의 파워 코드 E5를 들어요. 《파워 팝》은 제목이에요.';
  assert.deepEqual(musicStoryParts(story, cards).filter(part => part.lesson).map(part => part.text), ['파워 팝', '파워 코드', 'E5']);
  assert.deepEqual(musicStoryParts(story).filter(part => part.lesson).map(part => part.text), ['E5']);
  assert.equal(getMusicLesson('파워 팝', cards).examples, undefined);
  const power = getMusicLesson('파워 코드', cards);
  assert.equal(power.example, 'E → E5 → G#m7');
  assert.deepEqual(power.events.map(event => event.notes), [[52, 56, 59], [52, 59], [56, 59, 63, 66]]);
  assert.deepEqual(getMusicLesson('E5').events.at(-1).notes, [52, 59]);
  for (const lessons of [
    [{ title: '도미넌트', description: '겹쳐요.' }], [{ title: 'Am7', description: '겹쳐요.' }], [{ title: '코드', description: '겹쳐요.' }],
    [cards[0], cards[0]], [{ title: '설명 없음' }], [{ title: '틀린 코드', description: '예시', chords: ['H7'] }],
  ]) assert.throws(() => read(lessons), /jazz\.json.*공부 카드/);
});

test('add9 코드는 용어 카드 없이 코드로 알아보고 기타 갈래에 모은다', () => {
  assert.deepEqual(musicStoryParts('Eadd9에서 B로 가요.').filter(part => part.lesson).map(part => part.text), ['Eadd9', 'B']);
  assert.deepEqual(getMusicLesson('Eadd9').events.at(-1).notes, [52, 56, 59, 66]);
  assert.equal(getMusicLesson('Eadd9').basicRef, '2. 기본 화음 (장·단화음)');
  assert.ok(chordGroups.find(([label]) => label === '기타')[1].includes('Eadd9'));
});

test('코드 모아보기는 목록의 모든 코드를 네 갈래로 나눈다', () => {
  assert.deepEqual(chordGroups.map(([label]) => label), ['장·단화음', '7화음', '9화음', '기타']);
  assert.deepEqual(chordGroups.flatMap(([, symbols]) => symbols).sort(), [...studyChords].sort());
  assert.ok(chordGroups.every(([, symbols]) => symbols.length > 1));
});
