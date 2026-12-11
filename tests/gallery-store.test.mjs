import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const {
  createGalleryStore,
  registerGalleryIpc,
  detectImageMime,
  sanitizeCoverPath,
} = require('../electron/gallery-store.cjs');

const VALID_PNG = Buffer.from([
  137, 80, 78, 71, 13, 10, 26, 10,
  0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 144, 119, 83, 222,
]);
const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1]);

async function withTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'planer-gallery-test-'));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('empty gallery folder creates README.md and persists added/updated/deleted works across reloads', async () => {
  await withTempDir(async dir => {
    const store = createGalleryStore(dir);
    const initial = await store.load();
    assert.deepEqual(initial.works, []);
    assert.equal(fsSync.existsSync(path.join(dir, 'README.md')), true);
    assert.equal(fsSync.existsSync(path.join(dir, 'covers')), true);

    const added = await store.upsertWork({
      type: 'book',
      title: '듄 1',
      creator: '프랭크 허버트',
      year: 1965,
      status: 'in_progress',
      rating: 4,
      progress: '210/600쪽',
      memo: '사막 행성 묘사가 인상적이다.',
    });
    assert.equal(added.work.title, '듄 1');
    assert.equal(added.work.type, 'book');
    assert.equal(added.work.status, 'in_progress');
    assert.equal(added.work.rating, 4);

    // 새 스토어 인스턴스로 다시 읽어도 그대로 남아 있어야 한다.
    const reloaded = await createGalleryStore(dir).load();
    assert.equal(reloaded.works.length, 1);
    assert.equal(reloaded.works[0].id, added.work.id);
    assert.equal(reloaded.works[0].progress, '210/600쪽');

    const updated = await store.upsertWork(
      { ...reloaded.works[0], status: 'done', rating: 5, progress: '완독' },
      { expectedFingerprint: reloaded.works[0]._fingerprint },
    );
    assert.equal(updated.work.status, 'done');
    assert.equal(updated.work.rating, 5);
    assert.equal(updated.work.progress, '완독');

    const removed = await store.deleteWork(updated.work.id, { expectedFingerprint: updated.work._fingerprint });
    assert.equal(removed.deleted, true);
    assert.deepEqual((await createGalleryStore(dir).load()).works, []);
  });
});

test('external Claude edits to works.json are preserved when the gallery saves another work, and same-work conflicts are detected', async () => {
  await withTempDir(async dir => {
    const store = createGalleryStore(dir);
    const first = await store.upsertWork({
      id: 'dune-1',
      type: 'book',
      title: '듄 1',
      creator: '프랭크 허버트',
      status: 'in_progress',
      rating: 4,
    });

    // Claude가 디스크의 works.json을 직접 수정해 새 작품을 추가하고 extra 필드를 남긴다.
    const worksPath = path.join(dir, 'works.json');
    const disk = JSON.parse(await fs.readFile(worksPath, 'utf8'));
    disk.works.push({
      id: 'interstellar',
      type: '영화',
      title: '인터스텔라',
      creator: '크리스토퍼 놀란',
      year: 2014,
      cover: 'interstellar.jpg',
      status: '다 봄',
      rating: 4.5,
      memo: '음악과 우주 연출',
      tags: ['SF'],
    });
    await fs.writeFile(worksPath, JSON.stringify(disk, null, 2), 'utf8');

    // 페이지가 오래된 목록을 보고 있는 상태에서 dune-1만 수정해도 Claude가 추가한 인터스텔라가 지워지지 않아야 한다.
    const afterUpdate = await store.upsertWork(
      { id: 'dune-1', type: 'book', title: '듄 1', creator: '프랭크 허버트', status: 'done', rating: 5 },
      { expectedFingerprint: first.work._fingerprint },
    );
    assert.equal(afterUpdate.works.length, 2);
    const movie = afterUpdate.works.find(item => item.id === 'interstellar');
    assert.ok(movie, 'Claude가 추가한 작품이 보존되어야 합니다');
    assert.equal(movie.type, 'movie');
    assert.equal(movie.status, 'done');
    assert.equal(movie.cover, 'covers/interstellar.jpg');
    assert.deepEqual(movie.tags, ['SF']);

    // 이제 Claude가 같은 작품(dune-1)을 외부에서 수정한다.
    const disk2 = JSON.parse(await fs.readFile(worksPath, 'utf8'));
    const target = disk2.works.find(item => item.id === 'dune-1');
    target.memo = 'Claude가 추가한 해설 메모';
    target.updatedAt = '2026-12-02T05:00:00.000Z';
    await fs.writeFile(worksPath, JSON.stringify(disk2, null, 2), 'utf8');

    // 이전 fingerprint로 저장을 시도하면 덮어쓰지 않고 conflict 에러를 낸다.
    await assert.rejects(
      store.upsertWork(
        { id: 'dune-1', type: 'book', title: '듄 1', status: 'done', memo: '내 메모' },
        { expectedFingerprint: afterUpdate.work._fingerprint },
      ),
      error => error.code === 'conflict' && error.currentWork?.memo === 'Claude가 추가한 해설 메모',
    );

    // force: true를 주면 의도적으로 덮어쓸 수 있다.
    const forced = await store.upsertWork(
      { id: 'dune-1', type: 'book', title: '듄 1', status: 'done', memo: '내 메모' },
      { expectedFingerprint: afterUpdate.work._fingerprint, force: true },
    );
    assert.equal(forced.work.memo, '내 메모');
  });
});

test('a work Claude added without timestamps can be edited without a false conflict', async () => {
  await withTempDir(async dir => {
    await fs.writeFile(path.join(dir, 'works.json'), JSON.stringify({ works: [{ id: 'a', type: 'book', title: '가' }] }));
    const store = createGalleryStore(dir);
    const { works } = await store.load();
    await new Promise(resolve => setTimeout(resolve, 10));
    const saved = await store.upsertWork({ id: 'a', title: '나' }, { expectedFingerprint: works[0]._fingerprint });
    assert.equal(saved.work.title, '나');
  });
});

test('malformed works.json is reported as invalid-json and never overwritten on save', async () => {
  await withTempDir(async dir => {
    const store = createGalleryStore(dir);
    const worksPath = path.join(dir, 'works.json');
    await fs.writeFile(worksPath, '{ broken json', 'utf8');

    await assert.rejects(store.load(), error => error.code === 'invalid-json');
    await assert.rejects(store.upsertWork({ type: 'book', title: '테스트' }), error => error.code === 'invalid-json');
    assert.equal(await fs.readFile(worksPath, 'utf8'), '{ broken json');
  });
});

test('cover storage validates image bytes, blocks path traversal, and enforces IPC origin checks', async () => {
  await withTempDir(async dir => {
    const store = createGalleryStore(dir);
    const handlers = {};
    const openedPaths = [];
    registerGalleryIpc({
      ipcMain: { handle: (channel, handler) => { handlers[channel] = handler; } },
      shell: { openPath: async target => { openedPaths.push(target); return ''; } },
      fromGallery: event => event.gallery === true,
      store,
    });

    const allowed = { gallery: true };
    const denied = { gallery: false };

    assert.equal((await handlers['gallery:load'](denied)).code, 'forbidden');
    assert.equal((await handlers['gallery:save-cover'](denied, VALID_PNG.buffer)).code, 'forbidden');
    assert.equal((await handlers['gallery:save-cover'](allowed, new TextEncoder().encode('not-an-image').buffer)).code, 'format');
    assert.equal((await handlers['gallery:save-cover'](allowed, new ArrayBuffer(0))).code, 'format');

    assert.equal(detectImageMime(VALID_PNG), 'image/png');
    assert.equal(detectImageMime(VALID_JPEG), 'image/jpeg');
    assert.equal(sanitizeCoverPath('../secret.png'), '');
    assert.equal(sanitizeCoverPath('C:/Windows/win.ini'), '');
    assert.equal(sanitizeCoverPath('covers/dune-1.jpg'), 'covers/dune-1.jpg');

    const saved = await handlers['gallery:save-cover'](allowed, VALID_PNG, '듄 1');
    assert.equal(saved.ok, true);
    assert.match(saved.cover, /^covers\/.+\.png$/);
    assert.ok(saved.src.startsWith('data:image/png;base64,'));

    const read = await handlers['gallery:read-cover'](allowed, saved.cover);
    assert.equal(read.ok, true);
    assert.equal(read.src, saved.src);

    assert.equal((await handlers['gallery:read-cover'](allowed, '../outside.png')).ok, false);
    assert.equal((await handlers['gallery:read-cover'](denied, saved.cover)).ok, false);

    const openResult = await handlers['gallery:open-folder'](allowed);
    assert.equal(openResult.ok, true);
    assert.deepEqual(openedPaths, [dir]);
  });
});

test('gallery preload, main preload, and gallery.html enforce minimal API and strict CSP', () => {
  const listeners = new Map();
  const invoked = [];
  let galleryApi = null;
  vm.runInNewContext(fsSync.readFileSync(path.join(root, 'electron/gallery-preload.cjs'), 'utf8'), {
    require: () => ({
      contextBridge: { exposeInMainWorld: (key, value) => { if (key === 'galleryAPI') galleryApi = value; } },
      ipcRenderer: {
        invoke: (channel, ...args) => { invoked.push({ channel, args }); return Promise.resolve({ ok: true }); },
        on: (channel, cb) => listeners.set(channel, cb),
        removeListener: (channel, cb) => { if (listeners.get(channel) === cb) listeners.delete(channel); },
      },
    }),
  });
  assert.deepEqual(Object.keys(galleryApi).sort(), [
    'addBacklogItem',
    'deleteBacklogItem',
    'deleteWork',
    'load',
    'loadBacklog',
    'moveBacklogItem',
    'onExternalChange',
    'openDataFolder',
    'readCover',
    'saveCover',
    'updateBacklogItem',
    'upsertWork',
  ]);
  let notified = false;
  const off = galleryApi.onExternalChange(() => { notified = true; });
  listeners.get('gallery:external-change')({ sender: 'privileged' });
  assert.equal(notified, true);
  off();
  assert.equal(listeners.size, 0);

  let mainApi = null;
  vm.runInNewContext(fsSync.readFileSync(path.join(root, 'electron/preload.cjs'), 'utf8'), {
    require: () => ({
      contextBridge: { exposeInMainWorld: (_key, value) => { mainApi = value; } },
      ipcRenderer: { invoke: channel => channel, send: () => {}, on: () => {}, removeListener: () => {} },
    }),
  });
  assert.equal(mainApi.galleryPageUrl(), 'gallery:page-url');

  const html = fsSync.readFileSync(path.join(root, 'electron/gallery.html'), 'utf8');
  assert.match(
    html,
    /<meta\s+http-equiv="Content-Security-Policy"\s+content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; form-action 'none';"/,
  );
  assert.match(html, /<link\s+rel="stylesheet"\s+href="\.\/gallery\.css">/);
  assert.match(html, /<script\s+src="\.\/gallery\.js"><\/script>/);
  assert.doesNotMatch(html, /<script(?:\s[^>]*)?>(?!\s*<\/script>)/);

  assert.match(html, /<script\s+src="\.\/gallery-backlog\.js"><\/script>/);
  for (const name of ['electron/gallery.js', 'electron/gallery-backlog.js']) {
    const js = fsSync.readFileSync(path.join(root, name), 'utf8');
    assert.doesNotMatch(js, /\.innerHTML\s*=/, `${name} must not assign innerHTML`);
  }
  assert.ok(fsSync.existsSync(path.join(root, 'electron/gallery.css')));
});
