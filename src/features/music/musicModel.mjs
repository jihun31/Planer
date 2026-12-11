import { getMusicLesson, isChordSymbol } from './musicTheory.mjs';

const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(value)
  && !/^__.*__$/.test(value);
const textField = (value, limit) => typeof value === 'string' && !!value.trim() && value.trim().length <= limit;

function readSources(sources, invalid) {
  if (!Array.isArray(sources) || sources.length < 1 || sources.length > 3)
    invalid('출처는 1~3개 넣어 주세요.');
  return sources.map(source => {
    if (!textField(source?.label, 160) || !textField(source?.url, 800)
      || !/^https:\/\/[A-Za-z0-9.-]+\/[^\s]*$/.test(source.url.trim()))
      invalid('출처마다 160자 이내의 이름과 HTTPS 주소를 적어 주세요.');
    return { label: source.label.trim(), url: source.url.trim() };
  });
}

function readDetails(details, invalid) {
  if (!details || typeof details !== 'object' || Array.isArray(details)) invalid('상세 설명 형식을 확인해 주세요.');
  const readText = (value, label, limit) => {
    if (!textField(value, limit)) invalid(`${label}은 1~${limit}자로 적어 주세요.`);
    return value.trim();
  };
  const section = (value, label) => ({
    text: readText(value?.text, label, 1600),
    sources: readSources(value.sources, invalid),
  });
  if (details.format !== undefined && details.format !== 2) invalid('format은 2로 적거나 생략해 주세요.');
  const merged = details.format === 2;
  const artistIntro = readText(details.artistIntro, '아티스트 한 줄 소개', 200);
  const songIntro = readText(details.songIntro, '곡 한 줄 소개', 240);
  // 옛 앱은 artist·background·interpretation의 text를 바로 읽는다. 새 형식에서도 세 칸을 유지하고,
  // 아티스트 소개를 생략한 곡은 한 줄 소개로 채운다(새 화면은 두 글이 같으면 구역을 숨긴다).
  const omitArtist = merged && details.artist === undefined;
  const artist = omitArtist ? null : section(details.artist, '아티스트 배경');
  const background = section(details.background, '곡 배경');
  return {
    ...(merged ? { format: 2 } : {}),
    artistIntro,
    songIntro,
    artist: artist ?? { text: artistIntro, sources: background.sources },
    background,
    interpretation: section(details.interpretation, '감상 해석'),
    listeningSources: readSources(details.listeningSources, invalid),
    ...(merged && details.lyrics !== undefined ? { lyrics: readSources([details.lyrics], invalid)[0] } : {}),
  };
}

function readLessons(lessons, fail) {
  if (!Array.isArray(lessons) || lessons.length > 60) fail('lessons는 공부 카드를 60개까지 담은 목록이어야 해요.');
  const titles = new Set();
  return lessons.map((lesson, i) => {
    const invalid = message => fail((i + 1) + '번째 공부 카드의 ' + message);
    const title = textField(lesson?.title, 30) ? lesson.title.trim() : invalid('title은 1~30자로 적어 주세요.');
    if (title === '코드' || titles.has(title) || getMusicLesson(title))
      invalid('title ‘' + title + '’은 이미 있는 항목이에요.');
    titles.add(title);
    const card = { title };
    for (const key of ['description', 'role', 'listening']) {
      if (lesson[key] === undefined && key !== 'description') continue;
      if (!textField(lesson[key], 600)) invalid(key + '는 1~600자로 적어 주세요.');
      card[key] = lesson[key].trim();
    }
    if (lesson.chords !== undefined) {
      const { chords } = lesson;
      if (!Array.isArray(chords) || chords.length < 1 || chords.length > 12
        || !chords.every(symbol => typeof symbol === 'string' && isChordSymbol(symbol)))
        invalid('chords는 C, F#m, Amaj7, E5 같은 코드를 1~12개 적어 주세요.');
      card.chords = [...chords];
    }
    return card;
  });
}

export function readMusicSeries({ filename, data, digest }) {
  const fail = message => { throw new Error(filename + ' — ' + message); };
  const id = filename.replace(/\.json$/i, '');
  if (!validId(id)) fail('파일 이름은 영문·숫자·밑줄·붙임표로 1~48자 안에 지어 주세요.');
  if (!textField(data?.series, 100)) fail('시리즈 이름은 1~100자로 적어 주세요.');
  if (!Array.isArray(data.tracks) || data.tracks.length < 1 || data.tracks.length > 100)
    fail('tracks에 곡을 1~100개 넣어 주세요.');
  const ids = new Set();
  const tracks = data.tracks.map((track, i) => {
    const invalid = message => fail((i + 1) + '번째 곡의 ' + message);
    if (!validId(track?.id) || ids.has(track.id)) invalid('id는 겹치지 않는 영문·숫자·밑줄·붙임표 1~48자여야 해요.');
    ids.add(track.id);
    for (const [key, label, limit] of [['title', '제목', 200], ['artist', '아티스트', 200],
      ['album', '앨범', 200], ['story', '이야기', 1600]]) {
      if (!textField(track[key], limit)) invalid(label + ' 항목은 1~' + limit + '자로 적어 주세요.');
    }
    if (track.videoId !== undefined && (typeof track.videoId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(track.videoId)))
      invalid('videoId는 유튜브 영상 ID 11자로 적거나 생략해 주세요.');
    return { id: track.id, title: track.title.trim(), artist: track.artist.trim(), album: track.album.trim(),
      story: track.story.trim(), videoId: track.videoId ?? '',
      ...(track.details === undefined ? {} : { details: readDetails(track.details, invalid) }) };
  });
  return { id, name: data.series.trim(), tracks, digest,
    ...(data.lessons === undefined ? {} : { lessons: readLessons(data.lessons, fail) }) };
}

// 오늘 카드가 이미 있으면 시리즈가 바뀌거나 순서가 바뀌어도 그대로 둔다.
export function nextMorningTrack(hasDay, series, reviews = []) {
  if (hasDay || !series) return null;
  const rated = new Set(reviews.filter(review => review.rating != null).map(review => review.id));
  const index = series.order.findIndex(id => !rated.has(id));
  return index < 0 ? null : { id: series.order[index], number: index + 1 };
}

export const reviewNoteLimit = 200;

export function legacyTrackMatches(series, card, track) {
  return series.name === card.seriesName && series.seen.includes(track.id)
    && ['title', 'artist', 'album'].every(field => track[field] === card.track[field]);
}

export function musicUrl(track) {
  const base = 'https://music.youtube.com/';
  return /^[a-zA-Z0-9_-]{11}$/.test(track.videoId) ? base + 'watch?v=' + track.videoId
    : base + 'search?' + new URLSearchParams({ q: track.artist + ' ' + track.title });
}
