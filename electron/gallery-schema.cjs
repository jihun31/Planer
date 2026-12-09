'use strict';
// 작품 갤러리 데이터 모양: 스키마 상수, 데이터 폴더 README, 들어온 값을 정리하는 함수들.
// 파일 읽기·쓰기와 IPC는 gallery-store.cjs가 맡는다.

const path = require('node:path');
const { createHash } = require('node:crypto');

const SCHEMA_VERSION = 1;
const MAX_COVER_BYTES = 20 * 1024 * 1024;
const MAX_WORKS = 5000;

const VALID_TYPES = new Set(['book', 'webnovel', 'movie', 'drama', 'anime', 'comic', 'game', 'music', 'other']);
const VALID_STATUSES = new Set(['planned', 'in_progress', 'done']);

const TYPE_ALIASES = {
  book: 'book',
  books: 'book',
  책: 'book',
  도서: 'book',
  소설: 'book',
  webnovel: 'webnovel',
  'web novel': 'webnovel',
  웹소설: 'webnovel',
  '웹 소설': 'webnovel',
  인터넷소설: 'webnovel',
  '인터넷 소설': 'webnovel',
  movie: 'movie',
  movies: 'movie',
  film: 'movie',
  영화: 'movie',
  drama: 'drama',
  tv: 'drama',
  드라마: 'drama',
  anime: 'anime',
  애니: 'anime',
  애니메이션: 'anime',
  comic: 'comic',
  comics: 'comic',
  manga: 'comic',
  만화: 'comic',
  웹툰: 'comic',
  game: 'game',
  games: 'game',
  게임: 'game',
  music: 'music',
  album: 'music',
  song: 'music',
  음악: 'music',
  앨범: 'music',
  음반: 'music',
  other: 'other',
  etc: 'other',
  기타: 'other',
};

const STATUS_ALIASES = {
  planned: 'planned',
  plan: 'planned',
  todo: 'planned',
  want: 'planned',
  '볼 예정': 'planned',
  '읽을 예정': 'planned',
  '들을 예정': 'planned',
  예정: 'planned',
  in_progress: 'in_progress',
  'in-progress': 'in_progress',
  reading: 'in_progress',
  watching: 'in_progress',
  listening: 'in_progress',
  doing: 'in_progress',
  '보는 중': 'in_progress',
  '읽는 중': 'in_progress',
  '듣는 중': 'in_progress',
  진행중: 'in_progress',
  '진행 중': 'in_progress',
  done: 'done',
  completed: 'done',
  finished: 'done',
  '다 봄': 'done',
  '다 읽음': 'done',
  '다 들음': 'done',
  완독: 'done',
  완료: 'done',
};

const PRIORITY_ALIASES = {
  high: 'high',
  높음: 'high',
  normal: 'normal',
  보통: 'normal',
  low: 'low',
  낮음: 'low',
  // 이미 봤지만 감상을 아직 안 써서 보관함에 남겨 둔 것
  seen: 'seen',
  '본 것': 'seen',
};

// 책에만 붙는 분류. 빈 문자열이 "분류 없음"이다.
const GENRE_ALIASES = {
  literature: 'literature',
  문학: 'literature',
  소설: 'literature',
  essay: 'essay',
  에세이: 'essay',
  수필: 'essay',
  investing: 'investing',
  '투자·경제': 'investing',
  투자: 'investing',
  경제: 'investing',
  humanities: 'humanities',
  '심리·인문': 'humanities',
  심리: 'humanities',
  인문: 'humanities',
  science: 'science',
  '과학·기술': 'science',
  과학: 'science',
  기술: 'science',
};

const KNOWN_WORK_KEYS = new Set([
  'id',
  'type',
  'genre',
  'title',
  'creator',
  'year',
  'cover',
  'status',
  'rating',
  'progress',
  'memo',
  'createdAt',
  'updatedAt',
]);

const MIME_TO_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp',
  'image/avif': '.avif',
};

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const README_HEADING = '# 작품 갤러리 데이터 폴더\n';
const README_CONTENT = `${README_HEADING}
이 폴더는 Planner의 **작품 갤러리** 데이터를 저장합니다.
설치 폴더(\`AppData\\Local\\Programs\\Planer\`) 밖에 있어 앱이 자동 업데이트되어도 지워지지 않습니다.
이 안내서는 앱이 자동으로 다시 쓰므로 여기에 따로 적은 내용은 남지 않습니다.

## 폴더 구조

- \`works.json\`: 갤러리에 보이는 작품 목록 (UTF-8 JSON)
- \`backlog.json\`: 보관함. 볼까 싶은 것을 적어 두는 목록 (UTF-8 JSON)
- \`covers/\`: PC에 내려받아 둔 표지 이미지 파일들 (PNG, JPG, WEBP, GIF, BMP, AVIF)

## \`works.json\` 형식

\`\`\`json
{
  "version": 1,
  "updatedAt": "2026-12-02T04:00:00.000Z",
  "works": [
    {
      "id": "dune-1",
      "type": "book",
      "genre": "literature",
      "title": "듄 1",
      "creator": "프랭크 허버트",
      "year": 1965,
      "cover": "covers/dune-1.jpg",
      "status": "done",
      "rating": 4,
      "progress": "완독 (1/6권)",
      "memo": "세계관과 사막 생태계 묘사가 압도적이었다.",
      "createdAt": "2026-12-02T04:00:00.000Z",
      "updatedAt": "2026-12-02T04:00:00.000Z"
    }
  ]
}
\`\`\`

## 필드 설명

| 필드 | 필수 | 형식 / 허용 값 | 설명 |
| --- | --- | --- | --- |
| \`id\` | 권장 | 문자열 (예: \`"dune-1"\`) | 고유 식별자. 비워 두면 앱이 자동 부여합니다. |
| \`type\` | 필수 | \`"book"\` \\| \`"webnovel"\` \\| \`"movie"\` \\| \`"drama"\` \\| \`"anime"\` \\| \`"comic"\` \\| \`"game"\` \\| \`"music"\` \\| \`"other"\` | 작품 종류 (책·웹소설·영화·드라마·애니·만화·게임·음악·기타). 한글 이름도 인식합니다. |
| \`genre\` | 선택 | \`"literature"\` \\| \`"essay"\` \\| \`"investing"\` \\| \`"humanities"\` \\| \`"science"\` \\| \`""\` | 책 분류 (문학 / 에세이 / 투자·경제 / 심리·인문 / 과학·기술). 책에만 쓰고, 비워 두면 "분류 없음"입니다. 한글도 인식합니다. |
| \`title\` | 필수 | 문자열 | 작품 제목 |
| \`creator\` | 선택 | 문자열 | 저자, 감독, 아티스트 등 |
| \`year\` | 선택 | 숫자 또는 \`null\` | 출간·개봉·발매 연도 (예: \`1965\`) |
| \`cover\` | 선택 | 문자열 (예: \`"covers/dune-1.jpg"\`) | 이 폴더 기준 표지 이미지 상대 경로. 외부 URL 대신 \`covers/\`에 내려받아 넣으세요. |
| \`status\` | 필수 | \`"planned"\` \\| \`"in_progress"\` \\| \`"done"\` | 상태 (볼 예정 / 보는 중 / 다 봄). 한글도 인식합니다. |
| \`rating\` | 선택 | \`0.5\`~\`5\` 숫자 또는 \`null\` | 별점 (예: \`4\`, \`4.5\`, 미입력은 \`null\`) |
| \`progress\` | 선택 | 문자열 | 진행 상황 (예: \`"120/400쪽"\`, \`"3화까지"\`) |
| \`memo\` | 선택 | 문자열 | 감상 메모 (줄바꿈 \`\\n\` 가능) |
| \`createdAt\` | 선택 | ISO 8601 문자열 | 추가 시각 |
| \`updatedAt\` | 선택 | ISO 8601 문자열 | 마지막 수정 시각 |

## \`backlog.json\` 형식 (보관함)

\`\`\`json
{
  "version": 1,
  "updatedAt": "2026-12-02T04:00:00.000Z",
  "items": [
    {
      "id": "shinsei",
      "type": "book",
      "genre": "literature",
      "title": "신생",
      "priority": "normal",
      "memo": "김요팬 - 아카네 도슨트",
      "createdAt": "2026-12-02T04:00:00.000Z",
      "updatedAt": "2026-12-02T04:00:00.000Z"
    }
  ]
}
\`\`\`

| 필드 | 필수 | 형식 / 허용 값 | 설명 |
| --- | --- | --- | --- |
| \`id\` | 권장 | 문자열 | 고유 식별자. 비워 두면 앱이 자동 부여합니다. |
| \`type\` | 선택 | \`works.json\`과 같은 값 또는 \`""\` | 비워 두면 "종류 없음"입니다. 한글 이름도 인식합니다. |
| \`genre\` | 선택 | \`works.json\`과 같은 값 | 책 분류. 갤러리로 옮길 때 함께 옮깁니다. |
| \`title\` | 필수 | 문자열 | 제목 |
| \`priority\` | 선택 | \`"high"\` \\| \`"normal"\` \\| \`"low"\` \\| \`"seen"\` | 우선순위 (높음 / 보통 / 낮음). 비워 두면 보통입니다. \`"seen"\`은 "본 것": 이미 봤지만 감상을 아직 안 써서 보관함에 둔 항목입니다. |
| \`memo\` | 선택 | 문자열 | 왜·어떤 맥락에서 보려고 했는지 (줄바꿈 \`\\n\` 가능) |
| \`createdAt\` | 선택 | ISO 8601 문자열 | 적은 시각 |
| \`updatedAt\` | 선택 | ISO 8601 문자열 | 마지막 수정 시각 |

보관함에서 갤러리로 옮길 때는 **\`works.json\`에 먼저 추가하고, 저장된 것을 확인한 뒤 \`backlog.json\`에서 지우세요.** 메모는 작품의 \`memo\`로 함께 옮깁니다.
\`works.json\` 작품에 \`backlogMove\` 필드가 보이면 앱이 옮기는 중이라는 표시입니다. 건드리지 않으면 앱이 정리합니다.

## Claude가 작품을 추가·수정할 때 주의할 점

1. 표지 이미지는 반드시 \`covers/\` 폴더 안에 파일로 내려받고, \`cover\` 필드에는 \`"covers/파일명.jpg"\`처럼 상대 경로를 적으세요.
2. 파일을 고치기 직전에 다시 읽고, 목록 전체를 새로 쓰지 말고 대상 항목만 추가하거나 고치세요. 그래야 앱이 그 사이 저장한 내용이 지워지지 않습니다.
3. 수정한 항목의 \`updatedAt\`을 현재 ISO 시각으로 갱신하면 갤러리 창과 충돌 없이 자연스럽게 반영됩니다.
`;

function detectImageMime(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) return null;
  if (bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  const ascii12 = bytes.toString('ascii', 0, 12);
  if (ascii12.startsWith('GIF87a') || ascii12.startsWith('GIF89a')) return 'image/gif';
  if (ascii12.startsWith('RIFF') && ascii12.endsWith('WEBP')) return 'image/webp';
  if (ascii12.startsWith('BM')) return 'image/bmp';
  if (bytes.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = bytes.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    const header = bytes.subarray(8, Math.min(bytes.length, 32)).toString('ascii');
    if (header.includes('avif') || header.includes('avis')) return 'image/avif';
  }
  return null;
}

function normalizeType(value) {
  if (typeof value !== 'string') return 'other';
  const key = value.trim().toLowerCase();
  return TYPE_ALIASES[key] || (VALID_TYPES.has(key) ? key : 'other');
}

// 보관함은 종류를 비워 둘 수 있다. 빈 문자열이 "종류 없음"이다.
function normalizeBacklogType(value) {
  const key = typeof value === 'string' ? value.trim() : '';
  return !key || key === 'none' || key === '없음' || key === '종류 없음' ? '' : normalizeType(key);
}

function normalizeGenre(value, type) {
  if (type !== 'book' || typeof value !== 'string') return '';
  return GENRE_ALIASES[value.trim().toLowerCase()] || '';
}

function normalizePriority(value) {
  return (typeof value === 'string' && PRIORITY_ALIASES[value.trim().toLowerCase()]) || 'normal';
}

function normalizeStatus(value) {
  if (typeof value !== 'string') return 'planned';
  const key = value.trim().toLowerCase();
  return STATUS_ALIASES[key] || (VALID_STATUSES.has(key) ? key : 'planned');
}

function normalizeYear(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(num) || num < 0 || num > 9999) return null;
  return num;
}

function normalizeRating(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(num) || num <= 0 || num > 5) return null;
  return Math.round(num * 2) / 2;
}

function sanitizeCoverPath(cover) {
  if (typeof cover !== 'string') return '';
  let trimmed = cover.trim().replace(/\\/g, '/');
  if (!trimmed) return '';
  if (/^[a-z]+:/i.test(trimmed) || trimmed.startsWith('/')) return '';
  trimmed = trimmed.replace(/^\.\//, '');
  if (!trimmed.includes('/')) trimmed = `covers/${trimmed}`;
  const normalized = path.posix.normalize(trimmed);
  if (!normalized.startsWith('covers/') || normalized.includes('..') || normalized === 'covers/') {
    return '';
  }
  const rest = normalized.slice('covers/'.length);
  if (!rest || rest.includes('/') || rest.includes('\0') || /[<>:"|?*]/.test(rest)) return '';
  return normalized;
}

function fallbackWorkId(raw, index) {
  const seed = JSON.stringify([raw?.type || '', raw?.title || '', raw?.creator || '', raw?.year ?? '', index]);
  return `work-${createHash('sha1').update(seed).digest('hex').slice(0, 12)}`;
}

function sanitizeId(id) {
  if (typeof id !== 'string') return '';
  const trimmed = id.trim();
  if (!trimmed || trimmed.length > 120) return '';
  return trimmed;
}

function normalizeWork(raw, { index = 0, now = new Date().toISOString(), preserveUnknown = true } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 300) : '';
  if (!title) return null;
  const id = sanitizeId(raw.id) || fallbackWorkId(raw, index);
  const createdAt = typeof raw.createdAt === 'string' && raw.createdAt.trim() ? raw.createdAt.trim() : now;
  const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt.trim() ? raw.updatedAt.trim() : createdAt;

  const type = normalizeType(raw.type);

  const extra = {};
  if (preserveUnknown) {
    for (const [key, value] of Object.entries(raw)) {
      if (!KNOWN_WORK_KEYS.has(key)) extra[key] = value;
    }
  }

  return {
    ...extra,
    id,
    type,
    genre: normalizeGenre(raw.genre, type),
    title,
    creator: typeof raw.creator === 'string' ? raw.creator.trim().slice(0, 300) : '',
    year: normalizeYear(raw.year),
    cover: sanitizeCoverPath(raw.cover),
    status: normalizeStatus(raw.status),
    rating: normalizeRating(raw.rating),
    progress: typeof raw.progress === 'string' ? raw.progress.trim().slice(0, 200) : '',
    memo: typeof raw.memo === 'string' ? raw.memo.slice(0, 20000) : '',
    createdAt,
    updatedAt,
  };
}

function workFingerprint(work) {
  return createHash('sha1')
    .update(JSON.stringify({
      type: work.type,
      genre: work.genre,
      title: work.title,
      creator: work.creator,
      year: work.year,
      cover: work.cover,
      status: work.status,
      rating: work.rating,
      progress: work.progress,
      memo: work.memo,
      updatedAt: work.updatedAt,
    }))
    .digest('hex');
}

function slugFromHint(hint) {
  if (typeof hint !== 'string') return '';
  return hint
    .trim()
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9가-힣_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function normalizeBacklogItem(raw, { index = 0, now = new Date().toISOString() } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 300) : '';
  if (!title) return null;
  const createdAt = typeof raw.createdAt === 'string' && raw.createdAt.trim() ? raw.createdAt.trim() : now;
  const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt.trim() ? raw.updatedAt.trim() : createdAt;
  const type = normalizeBacklogType(raw.type);
  return {
    ...raw,
    id: sanitizeId(raw.id) || fallbackWorkId(raw, index),
    type,
    genre: normalizeGenre(raw.genre, type),
    title,
    priority: normalizePriority(raw.priority),
    memo: typeof raw.memo === 'string' ? raw.memo.slice(0, 20000) : '',
    createdAt,
    updatedAt,
  };
}

// 내용이 같으면 같은 항목으로 본다(시각은 넣지 않는다).
function backlogFingerprint(item) {
  return createHash('sha1')
    .update(JSON.stringify([item.type, item.genre, item.title, item.priority, item.memo]))
    .digest('hex');
}

module.exports = {
  SCHEMA_VERSION,
  MAX_COVER_BYTES,
  MAX_WORKS,
  VALID_STATUSES,
  MIME_TO_EXT,
  README_HEADING,
  README_CONTENT,
  detectImageMime,
  sanitizeCoverPath,
  sanitizeId,
  normalizeWork,
  workFingerprint,
  slugFromHint,
  normalizeBacklogItem,
  backlogFingerprint,
};
