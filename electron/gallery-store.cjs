'use strict';

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');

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

function galleryError(code, message, extra) {
  return Object.assign(new Error(message), { code }, extra);
}

function stripInternal(item) {
  const copy = { ...item };
  delete copy._fingerprint;
  return copy;
}

function uniqueId(baseId, items) {
  let id = baseId;
  let suffix = 2;
  while (items.some(item => item.id === id)) id = `${baseId}-${suffix++}`;
  return id;
}

const newId = (title, fallback) => `${slugFromHint(title) || fallback}-${randomUUID().slice(0, 8)}`;

// works.json과 backlog.json은 모양이 같다: { version, updatedAt, [key]: [...] }
function createListFile({ getPath, key, normalize, fingerprint, prepare }) {
  let lastWrittenText = null;
  const withFingerprint = item => ({ ...item, _fingerprint: fingerprint(item) });

  async function readText() {
    try {
      return await fs.readFile(getPath(), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  async function read() {
    const name = path.basename(getPath());
    const text = await readText();
    if (text === null) return { text, updatedAt: null, items: [], unreadable: [], extraRoot: {} };

    let parsed;
    try {
      parsed = JSON.parse(text.replace(/^﻿/, ''));
    } catch (error) {
      throw galleryError('invalid-json', `${name} 형식이 올바르지 않습니다: ${error.message}`);
    }
    const root = Array.isArray(parsed) ? { [key]: parsed } : parsed;
    if (!root || typeof root !== 'object' || !Array.isArray(root[key])) {
      throw galleryError('invalid-json', `${name}에는 "${key}" 배열이 있어야 합니다.`);
    }

    const { version: _version, updatedAt, [key]: rawItems, ...extraRoot } = root;
    // 시각을 적지 않은 항목은 파일이 바뀐 시각으로 본다. 읽을 때마다 현재 시각을 넣으면 매번 외부에서 고친 것처럼 보인다.
    const now = (await fs.stat(getPath())).mtime.toISOString();
    const items = [];
    // 제목이 없어 화면에 보일 수 없는 항목도 저장할 때 지우지 않고 그대로 돌려 쓴다.
    const unreadable = [];
    const seenIds = new Set();
    rawItems.forEach((raw, index) => {
      const item = normalize(raw, { index, now });
      if (!item) {
        unreadable.push(raw);
        return;
      }
      let id = item.id;
      for (let suffix = 2; seenIds.has(id); suffix++) id = `${item.id}-${suffix}`;
      seenIds.add(id);
      items.push(withFingerprint({ ...item, id }));
    });
    return { text, updatedAt: typeof updatedAt === 'string' ? updatedAt : null, items, unreadable, extraRoot };
  }

  // 읽은 뒤 쓰기 직전까지 파일이 바뀌었으면 최신 내용에 change를 다시 적용한다.
  // change가 false를 돌려주면 쓰지 않는다.
  async function mutate(change) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const data = await read();
      if (change(data) === false) return data;

      const updatedAt = new Date().toISOString();
      const items = data.items.map(stripInternal);
      const text = `${JSON.stringify(
        { ...data.extraRoot, version: SCHEMA_VERSION, updatedAt, [key]: [...items, ...data.unreadable] },
        null,
        2,
      )}\n`;
      await prepare();
      const tempFile = `${getPath()}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`;
      try {
        await fs.writeFile(tempFile, text, 'utf8');
        if ((await readText()) !== data.text) continue;
        await fs.rename(tempFile, getPath());
        lastWrittenText = text;
      } finally {
        await fs.rm(tempFile, { force: true }).catch(() => {});
      }
      return { ...data, text, updatedAt, items: items.map(withFingerprint) };
    }
    throw galleryError('busy', '다른 프로그램이 파일을 계속 고치고 있습니다. 잠시 뒤 다시 시도해 주세요.');
  }

  return {
    read,
    mutate,
    changedOutside: async () => (await readText().catch(() => null)) !== lastWrittenText,
  };
}

function createGalleryStore(directory) {
  const getDir = typeof directory === 'function' ? directory : () => directory;
  const worksFilePath = () => path.join(getDir(), 'works.json');
  const backlogFilePath = () => path.join(getDir(), 'backlog.json');
  const coversDirPath = () => path.join(getDir(), 'covers');
  const readmeFilePath = () => path.join(getDir(), 'README.md');

  let queue = Promise.resolve();

  async function ensureScaffold() {
    await fs.mkdir(coversDirPath(), { recursive: true });
    const readme = await fs.readFile(readmeFilePath(), 'utf8').catch(error => (error.code === 'ENOENT' ? '' : null));
    // 예전 버전이 만든 안내서는 새 형식에 맞게 바꾼다. 제목이 다른 파일은 사용자가 쓴 것으로 보고 그대로 둔다.
    if (readme === null || readme === README_CONTENT || (readme && !readme.startsWith(README_HEADING))) return;
    await fs.writeFile(readmeFilePath(), README_CONTENT, 'utf8').catch(() => {});
  }

  const worksFile = createListFile({
    getPath: worksFilePath,
    key: 'works',
    normalize: normalizeWork,
    fingerprint: workFingerprint,
    prepare: ensureScaffold,
  });
  const backlogFile = createListFile({
    getPath: backlogFilePath,
    key: 'items',
    normalize: normalizeBacklogItem,
    fingerprint: backlogFingerprint,
    prepare: ensureScaffold,
  });

  function enqueue(fn) {
    const operation = queue.then(fn);
    queue = operation.catch(() => {});
    return operation;
  }

  function assertUnchanged(existing, options, message, currentKey) {
    const expected = typeof options.expectedFingerprint === 'string' ? options.expectedFingerprint : null;
    if (!options.force && expected && existing._fingerprint !== expected) {
      throw galleryError('conflict', message, { [currentKey]: existing });
    }
  }

  function assertRoom(items) {
    if (items.length >= MAX_WORKS) throw galleryError('limit', '저장할 수 있는 최대 작품 수에 도달했습니다.');
  }

  const isMoved = (item, moves) => moves.some(move => move.id === item.id && move.fingerprint === item._fingerprint);

  // 꺼내기는 (1) 갤러리에 표식(backlogMove)과 함께 추가 → (2) 보관함에서 제거 → (3) 표식 제거 순서다.
  // (1)까지만 되고 멈췄으면 여기서 나머지를 끝낸다. 끝내지 못한 표식을 돌려주며, 그 항목은 보관함에 보이지 않는다.
  async function settleMoves() {
    const moves = (await worksFile.read()).items.map(work => work.backlogMove).filter(Boolean);
    if (moves.length === 0) return [];
    try {
      await backlogFile.mutate(data => {
        const rest = data.items.filter(item => !isMoved(item, moves));
        if (rest.length === data.items.length) return false;
        data.items = rest;
        return true;
      });
      await worksFile.mutate(data => {
        for (const work of data.items) {
          if (moves.some(move => move.id === work.backlogMove?.id)) delete work.backlogMove;
        }
      });
      return [];
    } catch {
      return moves;
    }
  }

  async function readBacklog() {
    // works.json을 읽을 수 없어도 보관함은 보여 준다.
    const moves = await settleMoves().catch(() => []);
    const data = await backlogFile.read();
    return data.items.filter(item => !isMoved(item, moves));
  }

  function resolveCoverAbsolute(cover) {
    const safe = sanitizeCoverPath(cover);
    if (!safe) return null;
    const coversDir = path.resolve(coversDirPath());
    const target = path.resolve(getDir(), safe);
    if (!target.startsWith(coversDir + path.sep)) return null;
    return { safe, target };
  }

  return {
    getDataDir: () => getDir(),
    getWorksPath: worksFilePath,
    getCoversDir: coversDirPath,

    async load() {
      await queue;
      await ensureScaffold();
      const data = await worksFile.read();
      return {
        version: SCHEMA_VERSION,
        updatedAt: data.updatedAt,
        works: data.items,
        dataDir: getDir(),
        worksPath: worksFilePath(),
      };
    },

    upsertWork(input, options = {}) {
      return enqueue(async () => {
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
          throw galleryError('invalid-work', '작품 정보가 올바르지 않습니다.');
        }
        const title = typeof input.title === 'string' ? input.title.trim() : '';
        if (!title) throw galleryError('invalid-work', '작품 제목을 입력해 주세요.');

        const now = new Date().toISOString();
        const requestedId = sanitizeId(input.id);
        const createId = requestedId || newId(title, 'work');
        let savedId;
        const saved = await worksFile.mutate(data => {
          const index = requestedId ? data.items.findIndex(item => item.id === requestedId) : -1;
          if (index >= 0) {
            const existing = data.items[index];
            assertUnchanged(existing, options, '이 작품이 외부에서 수정되었습니다.', 'currentWork');
            savedId = existing.id;
            data.items[index] = normalizeWork(
              { ...stripInternal(existing), ...input, id: existing.id, createdAt: existing.createdAt, updatedAt: now },
              { now },
            );
            return;
          }
          assertRoom(data.items);
          savedId = uniqueId(createId, data.items);
          data.items.unshift(normalizeWork({ ...input, id: savedId, createdAt: now, updatedAt: now }, { now }));
        });
        return { work: saved.items.find(item => item.id === savedId), works: saved.items, updatedAt: saved.updatedAt };
      });
    },

    deleteWork(id, options = {}) {
      return enqueue(async () => {
        const safeId = sanitizeId(id);
        if (!safeId) throw galleryError('invalid-work', '삭제할 작품 ID가 올바르지 않습니다.');
        let deleted = false;
        const saved = await worksFile.mutate(data => {
          const index = data.items.findIndex(item => item.id === safeId);
          deleted = index >= 0;
          if (!deleted) return false;
          assertUnchanged(data.items[index], options, '이 작품이 외부에서 수정되어 삭제를 멈췄습니다.', 'currentWork');
          data.items.splice(index, 1);
          return true;
        });
        return { deleted, works: saved.items, updatedAt: saved.updatedAt };
      });
    },

    loadBacklog() {
      return enqueue(async () => {
        await ensureScaffold();
        return { items: await readBacklog() };
      });
    },

    addBacklogItem(input) {
      return enqueue(async () => {
        const title = typeof input?.title === 'string' ? input.title.trim() : '';
        if (!title) throw galleryError('invalid-item', '제목을 입력해 주세요.');
        const now = new Date().toISOString();
        const { type, genre, priority, memo } = input;
        const baseId = newId(title, 'item');
        await backlogFile.mutate(data => {
          assertRoom(data.items);
          const id = uniqueId(baseId, data.items);
          data.items.unshift(normalizeBacklogItem({ id, type, genre, title, priority, memo, createdAt: now, updatedAt: now }));
        });
        return { items: await readBacklog() };
      });
    },

    // patch에 든 필드만 최신 파일에 반영한다. 없는 항목을 새로 만들지 않아야 옮긴 항목이 되살아나지 않는다.
    updateBacklogItem(id, patch, options = {}) {
      return enqueue(async () => {
        const changes = {};
        for (const field of ['type', 'genre', 'title', 'priority', 'memo']) {
          if (typeof patch?.[field] === 'string') changes[field] = patch[field];
        }
        if (changes.title !== undefined && !changes.title.trim()) {
          throw galleryError('invalid-item', '제목을 입력해 주세요.');
        }
        await settleMoves().catch(() => {});
        await backlogFile.mutate(data => {
          const index = data.items.findIndex(item => item.id === id);
          if (index < 0) throw galleryError('not-found', '보관함에 없는 항목입니다. 이미 옮겼거나 지웠을 수 있습니다.');
          const existing = data.items[index];
          assertUnchanged(existing, options, '이 항목이 외부에서 수정되었습니다.', 'currentItem');
          data.items[index] = normalizeBacklogItem({
            ...stripInternal(existing),
            ...changes,
            updatedAt: new Date().toISOString(),
          });
        });
        return { items: await readBacklog() };
      });
    },

    deleteBacklogItem(id, options = {}) {
      return enqueue(async () => {
        await backlogFile.mutate(data => {
          const index = data.items.findIndex(item => item.id === id);
          if (index < 0) return false;
          assertUnchanged(data.items[index], options, '이 항목이 외부에서 수정되어 삭제를 멈췄습니다.', 'currentItem');
          data.items.splice(index, 1);
          return true;
        });
        return { items: await readBacklog() };
      });
    },

    moveBacklogItem(id, status) {
      return enqueue(async () => {
        if (!VALID_STATUSES.has(status)) throw galleryError('invalid-item', '갤러리로 옮길 상태를 골라 주세요.');
        const item = (await readBacklog()).find(entry => entry.id === id);
        if (!item) throw galleryError('not-found', '보관함에 없는 항목입니다. 이미 옮겼거나 지웠을 수 있습니다.');

        const { priority: _priority, _fingerprint: fingerprint, ...rest } = item;
        const now = new Date().toISOString();
        const saved = await worksFile.mutate(data => {
          assertRoom(data.items);
          data.items.unshift(normalizeWork({
            ...rest,
            id: uniqueId(item.id, data.items),
            status,
            createdAt: now,
            updatedAt: now,
            backlogMove: { id: item.id, fingerprint },
          }, { now }));
        });

        // 여기부터는 실패해도 옮긴 것으로 본다. 남은 정리는 다음에 보관함을 읽을 때 끝난다.
        const moves = await settleMoves().catch(() => [{ id: item.id, fingerprint }]);
        const left = (await backlogFile.read()).items.filter(entry => !isMoved(entry, moves));
        return { works: saved.items, items: left };
      });
    },

    async saveCover(data, hint = '') {
      let bytes;
      if (data instanceof ArrayBuffer) bytes = Buffer.from(data);
      else if (ArrayBuffer.isView(data)) bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
      else {
        const err = new Error('이미지 형식이 올바르지 않습니다.');
        err.code = 'format';
        throw err;
      }

      if (bytes.length === 0) {
        const err = new Error('비어 있는 이미지 파일입니다.');
        err.code = 'format';
        throw err;
      }
      if (bytes.length > MAX_COVER_BYTES) {
        const err = new Error('표지 이미지는 20MB 이하만 저장할 수 있습니다.');
        err.code = 'size';
        throw err;
      }

      const mime = detectImageMime(bytes);
      const ext = mime && MIME_TO_EXT[mime];
      if (!ext) {
        const err = new Error('PNG, JPG, WEBP, GIF, BMP, AVIF 이미지만 지원합니다.');
        err.code = 'format';
        throw err;
      }

      await ensureScaffold();
      const prefix = slugFromHint(hint) || 'cover';
      const fileName = `${prefix}-${randomUUID().slice(0, 8)}${ext}`;
      const target = path.join(coversDirPath(), fileName);
      let handle;
      try {
        handle = await fs.open(target, 'wx');
        await handle.writeFile(bytes);
        await handle.close();
        return {
          cover: `covers/${fileName}`,
          src: `data:${mime};base64,${bytes.toString('base64')}`,
        };
      } catch (error) {
        if (handle) {
          await handle.close().catch(() => {});
          await fs.unlink(target).catch(() => {});
        }
        const err = new Error('표지 이미지를 저장하지 못했습니다.');
        err.code = 'storage';
        err.cause = error;
        throw err;
      }
    },

    async readCover(cover) {
      const resolved = resolveCoverAbsolute(cover);
      if (!resolved) return null;
      let handle;
      try {
        handle = await fs.open(resolved.target, 'r');
        const { size } = await handle.stat();
        if (size === 0 || size > MAX_COVER_BYTES) return null;
        const bytes = await handle.readFile();
        const mime = bytes.length === size && detectImageMime(bytes);
        if (!mime) return null;
        return {
          cover: resolved.safe,
          src: `data:${mime};base64,${bytes.toString('base64')}`,
        };
      } catch {
        return null;
      } finally {
        await handle?.close().catch(() => {});
      }
    },

    watch(onExternalChange) {
      let watcher = null;
      let timer = null;
      const changedFiles = new Set();
      try {
        fsSync.mkdirSync(getDir(), { recursive: true });
        watcher = fsSync.watch(getDir(), (_eventType, filename) => {
          const name = filename?.toLowerCase();
          if (name && name !== 'works.json' && name !== 'backlog.json') return;
          if (name !== 'backlog.json') changedFiles.add(worksFile);
          if (name !== 'works.json') changedFiles.add(backlogFile);
          clearTimeout(timer);
          timer = setTimeout(async () => {
            const files = [...changedFiles];
            changedFiles.clear();
            const changed = await Promise.all(files.map(file => file.changedOutside()));
            if (changed.some(Boolean)) onExternalChange();
          }, 220);
        });
        watcher.on('error', () => {});
      } catch {
        return () => {};
      }
      return () => {
        clearTimeout(timer);
        try {
          watcher?.close();
        } catch {
          /* Ignore watcher close errors. */
        }
      };
    },
  };
}

function registerGalleryIpc({ ipcMain, shell, fromGallery, store }) {
  ipcMain.handle('gallery:load', async event => {
    if (!fromGallery(event)) return { ok: false, code: 'forbidden' };
    try {
      const data = await store.load();
      return { ok: true, ...data };
    } catch (error) {
      return {
        ok: false,
        code: error.code || 'read-failed',
        message: error.message || '작품 목록을 불러오지 못했습니다.',
        dataDir: store.getDataDir(),
        worksPath: store.getWorksPath(),
      };
    }
  });

  ipcMain.handle('gallery:upsert', async (event, work, options) => {
    if (!fromGallery(event)) return { ok: false, code: 'forbidden' };
    try {
      const result = await store.upsertWork(work, options && typeof options === 'object' ? options : {});
      return { ok: true, ...result };
    } catch (error) {
      return {
        ok: false,
        code: error.code || 'save-failed',
        message: error.message || '작품을 저장하지 못했습니다.',
        ...(error.currentWork ? { currentWork: error.currentWork } : {}),
      };
    }
  });

  ipcMain.handle('gallery:delete', async (event, id, options) => {
    if (!fromGallery(event)) return { ok: false, code: 'forbidden' };
    try {
      const result = await store.deleteWork(id, options && typeof options === 'object' ? options : {});
      return { ok: true, ...result };
    } catch (error) {
      return {
        ok: false,
        code: error.code || 'delete-failed',
        message: error.message || '작품을 삭제하지 못했습니다.',
        ...(error.currentWork ? { currentWork: error.currentWork } : {}),
      };
    }
  });

  const backlogHandlers = {
    'gallery:backlog-load': () => store.loadBacklog(),
    'gallery:backlog-add': input => store.addBacklogItem(input),
    'gallery:backlog-update': (id, patch, options) => store.updateBacklogItem(id, patch, options || {}),
    'gallery:backlog-delete': (id, options) => store.deleteBacklogItem(id, options || {}),
    'gallery:backlog-move': (id, status) => store.moveBacklogItem(id, status),
  };
  for (const [channel, run] of Object.entries(backlogHandlers)) {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!fromGallery(event)) return { ok: false, code: 'forbidden' };
      try {
        return { ok: true, ...(await run(...args)) };
      } catch (error) {
        return {
          ok: false,
          code: error.code || 'backlog-failed',
          message: error.message || '보관함을 처리하지 못했습니다.',
          ...(error.currentItem ? { currentItem: error.currentItem } : {}),
        };
      }
    });
  }

  ipcMain.handle('gallery:save-cover', async (event, data, hint) => {
    if (!fromGallery(event)) return { ok: false, code: 'forbidden' };
    try {
      const result = await store.saveCover(data, typeof hint === 'string' ? hint : '');
      return { ok: true, ...result };
    } catch (error) {
      return {
        ok: false,
        code: error.code || 'storage',
        message: error.message || '표지 이미지를 저장하지 못했습니다.',
      };
    }
  });

  ipcMain.handle('gallery:read-cover', async (event, cover) => {
    if (!fromGallery(event)) return { ok: false, code: 'forbidden' };
    const result = await store.readCover(cover);
    return result ? { ok: true, ...result } : { ok: false, code: 'not-found' };
  });

  ipcMain.handle('gallery:open-folder', async event => {
    if (!fromGallery(event)) return { ok: false, code: 'forbidden' };
    try {
      await store.load().catch(() => {});
      const errorText = await shell.openPath(store.getDataDir());
      return errorText ? { ok: false, code: 'open-failed', message: errorText } : { ok: true };
    } catch {
      return { ok: false, code: 'open-failed' };
    }
  });
}

module.exports = {
  SCHEMA_VERSION,
  README_CONTENT,
  detectImageMime,
  normalizeType,
  normalizeStatus,
  normalizeYear,
  normalizeRating,
  sanitizeCoverPath,
  normalizeWork,
  workFingerprint,
  normalizeBacklogItem,
  createGalleryStore,
  registerGalleryIpc,
};
