const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(value)
  && !/^__.*__$/.test(value);
const textField = (value, limit) => typeof value === 'string' && !!value.trim() && value.trim().length <= limit;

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
      story: track.story.trim(), videoId: track.videoId ?? '' };
  });
  return { id, name: data.series.trim(), tracks, digest };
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
