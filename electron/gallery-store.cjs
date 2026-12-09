'use strict';

const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const {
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
} = require('./gallery-schema.cjs');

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
  README_CONTENT,
  detectImageMime,
  sanitizeCoverPath,
  createGalleryStore,
  registerGalleryIpc,
};
