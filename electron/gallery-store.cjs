'use strict';

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');

const SCHEMA_VERSION = 1;
const MAX_COVER_BYTES = 20 * 1024 * 1024;
const MAX_WORKS = 5000;

const VALID_TYPES = new Set(['book', 'movie', 'music', 'other']);
const VALID_STATUSES = new Set(['planned', 'in_progress', 'done']);

const TYPE_ALIASES = {
  book: 'book',
  books: 'book',
  책: 'book',
  도서: 'book',
  소설: 'book',
  만화: 'book',
  movie: 'movie',
  movies: 'movie',
  film: 'movie',
  영화: 'movie',
  드라마: 'movie',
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

const KNOWN_WORK_KEYS = new Set([
  'id',
  'type',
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

const README_CONTENT = `# 작품 갤러리 데이터 폴더

이 폴더는 Planner의 **작품 갤러리** 데이터를 저장합니다.
설치 폴더(\`AppData\\Local\\Programs\\Planer\`) 밖에 있어 앱이 자동 업데이트되어도 지워지지 않습니다.

## 폴더 구조

- \`works.json\`: 작품 목록 (UTF-8 JSON)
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
| \`type\` | 필수 | \`"book"\` \\| \`"movie"\` \\| \`"music"\` \\| \`"other"\` | 작품 종류 (책·영화·음악·기타). 한글(\`"책"\`, \`"영화"\`, \`"음악"\`, \`"기타"\`)도 인식합니다. |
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

## Claude가 작품을 추가·수정할 때 주의할 점

1. 표지 이미지는 반드시 \`covers/\` 폴더 안에 파일로 내려받고, \`cover\` 필드에는 \`"covers/파일명.jpg"\`처럼 상대 경로를 적으세요.
2. 기존 \`works\` 배열의 다른 항목은 유지하고 새 항목을 추가하거나 대상 항목만 고치세요.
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

  const extra = {};
  if (preserveUnknown) {
    for (const [key, value] of Object.entries(raw)) {
      if (!KNOWN_WORK_KEYS.has(key)) extra[key] = value;
    }
  }

  return {
    ...extra,
    id,
    type: normalizeType(raw.type),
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

function createGalleryStore(directory) {
  const getDir = typeof directory === 'function' ? directory : () => directory;
  const worksFilePath = () => path.join(getDir(), 'works.json');
  const coversDirPath = () => path.join(getDir(), 'covers');
  const readmeFilePath = () => path.join(getDir(), 'README.md');

  let queue = Promise.resolve();
  let lastSelfWriteAt = 0;

  async function ensureScaffold() {
    const dir = getDir();
    await fs.mkdir(dir, { recursive: true });
    await fs.mkdir(coversDirPath(), { recursive: true });
    try {
      await fs.access(readmeFilePath());
    } catch (error) {
      if (error.code === 'ENOENT') {
        await fs.writeFile(readmeFilePath(), README_CONTENT, 'utf8').catch(() => {});
      }
    }
  }

  async function readRawData() {
    const file = worksFilePath();
    let text;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') {
        return { version: SCHEMA_VERSION, updatedAt: null, works: [], extraRoot: {}, exists: false };
      }
      throw error;
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      const invalid = new Error(`works.json 형식이 올바르지 않습니다: ${error.message}`);
      invalid.code = 'invalid-json';
      throw invalid;
    }

    let rawWorks;
    let extraRoot = {};
    let updatedAt = null;
    if (Array.isArray(parsed)) {
      rawWorks = parsed;
    } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.works)) {
      rawWorks = parsed.works;
      updatedAt = typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null;
      for (const [key, value] of Object.entries(parsed)) {
        if (key !== 'version' && key !== 'updatedAt' && key !== 'works') extraRoot[key] = value;
      }
    } else {
      const invalid = new Error('works.json에는 "works" 배열이 있어야 합니다.');
      invalid.code = 'invalid-json';
      throw invalid;
    }

    const seenIds = new Set();
    const works = [];
    for (let i = 0; i < rawWorks.length && works.length < MAX_WORKS; i++) {
      const item = normalizeWork(rawWorks[i], { index: i });
      if (!item) continue;
      let uniqueId = item.id;
      let suffix = 2;
      while (seenIds.has(uniqueId)) {
        uniqueId = `${item.id}-${suffix++}`;
      }
      seenIds.add(uniqueId);
      works.push({ ...item, id: uniqueId, _fingerprint: workFingerprint({ ...item, id: uniqueId }) });
    }

    return {
      version: SCHEMA_VERSION,
      updatedAt,
      works,
      extraRoot,
      exists: true,
    };
  }

  function stripInternal(work) {
    const copy = { ...work };
    delete copy._fingerprint;
    return copy;
  }

  async function writeAtomicData(data) {
    await ensureScaffold();
    const file = worksFilePath();
    const now = new Date().toISOString();
    const payload = {
      ...data.extraRoot,
      version: SCHEMA_VERSION,
      updatedAt: now,
      works: data.works.map(stripInternal),
    };
    const tempFile = `${file}.${process.pid}.${Date.now()}.tmp`;
    lastSelfWriteAt = Date.now();
    await fs.writeFile(tempFile, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    await fs.rename(tempFile, file);
    lastSelfWriteAt = Date.now();
    return {
      version: SCHEMA_VERSION,
      updatedAt: now,
      works: payload.works.map(item => ({ ...item, _fingerprint: workFingerprint(item) })),
    };
  }

  function enqueue(fn) {
    const operation = queue.then(fn);
    queue = operation.catch(() => {});
    return operation;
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
    wasJustWrittenBySelf: (windowMs = 600) => Date.now() - lastSelfWriteAt < windowMs,

    async load() {
      await queue;
      await ensureScaffold();
      const data = await readRawData();
      return {
        version: data.version,
        updatedAt: data.updatedAt,
        works: data.works,
        dataDir: getDir(),
        worksPath: worksFilePath(),
      };
    },

    upsertWork(input, options = {}) {
      return enqueue(async () => {
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
          const err = new Error('작품 정보가 올바르지 않습니다.');
          err.code = 'invalid-work';
          throw err;
        }
        const title = typeof input.title === 'string' ? input.title.trim() : '';
        if (!title) {
          const err = new Error('작품 제목을 입력해 주세요.');
          err.code = 'invalid-work';
          throw err;
        }

        const current = await readRawData();
        const now = new Date().toISOString();
        const requestedId = sanitizeId(input.id);
        const existingIndex = requestedId ? current.works.findIndex(item => item.id === requestedId) : -1;

        if (existingIndex >= 0) {
          const existing = current.works[existingIndex];
          const expectedFingerprint = typeof options.expectedFingerprint === 'string' ? options.expectedFingerprint : null;
          if (!options.force && expectedFingerprint && existing._fingerprint !== expectedFingerprint) {
            const conflict = new Error('이 작품이 외부에서 수정되었습니다.');
            conflict.code = 'conflict';
            conflict.currentWork = existing;
            throw conflict;
          }

          const merged = normalizeWork(
            {
              ...stripInternal(existing),
              ...input,
              id: existing.id,
              createdAt: existing.createdAt,
              updatedAt: now,
            },
            { now, preserveUnknown: true },
          );
          current.works[existingIndex] = merged;
          const saved = await writeAtomicData(current);
          const savedWork = saved.works.find(item => item.id === existing.id);
          return { work: savedWork, works: saved.works, updatedAt: saved.updatedAt };
        }

        if (current.works.length >= MAX_WORKS) {
          const err = new Error('저장할 수 있는 최대 작품 수에 도달했습니다.');
          err.code = 'limit';
          throw err;
        }

        const baseId = requestedId || `${slugFromHint(title) || 'work'}-${randomUUID().slice(0, 8)}`;
        let newId = baseId;
        let suffix = 2;
        while (current.works.some(item => item.id === newId)) {
          newId = `${baseId}-${suffix++}`;
        }

        const created = normalizeWork(
          {
            ...input,
            id: newId,
            createdAt: now,
            updatedAt: now,
          },
          { now, preserveUnknown: true },
        );
        current.works.unshift(created);
        const saved = await writeAtomicData(current);
        const savedWork = saved.works.find(item => item.id === newId);
        return { work: savedWork, works: saved.works, updatedAt: saved.updatedAt };
      });
    },

    deleteWork(id, options = {}) {
      return enqueue(async () => {
        const safeId = sanitizeId(id);
        if (!safeId) {
          const err = new Error('삭제할 작품 ID가 올바르지 않습니다.');
          err.code = 'invalid-work';
          throw err;
        }
        const current = await readRawData();
        const index = current.works.findIndex(item => item.id === safeId);
        if (index < 0) {
          return { deleted: false, works: current.works, updatedAt: current.updatedAt };
        }
        const existing = current.works[index];
        const expectedFingerprint = typeof options.expectedFingerprint === 'string' ? options.expectedFingerprint : null;
        if (!options.force && expectedFingerprint && existing._fingerprint !== expectedFingerprint) {
          const conflict = new Error('이 작품이 외부에서 수정되어 삭제를 멈췄습니다.');
          conflict.code = 'conflict';
          conflict.currentWork = existing;
          throw conflict;
        }
        current.works.splice(index, 1);
        const saved = await writeAtomicData(current);
        return { deleted: true, works: saved.works, updatedAt: saved.updatedAt };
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
      try {
        fsSync.mkdirSync(getDir(), { recursive: true });
        watcher = fsSync.watch(getDir(), (_eventType, filename) => {
          if (filename && filename.toLowerCase() !== 'works.json') return;
          if (Date.now() - lastSelfWriteAt < 600) return;
          clearTimeout(timer);
          timer = setTimeout(() => {
            if (Date.now() - lastSelfWriteAt < 600) return;
            onExternalChange();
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
  createGalleryStore,
  registerGalleryIpc,
};
