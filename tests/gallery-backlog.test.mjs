import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createGalleryStore, registerGalleryIpc, README_CONTENT } = require('../electron/gallery-store.cjs');
// 저장소가 실제로 쓰는 fs 객체. 중간 실패를 만들 때 함수를 잠시 바꾼다.
const storeFs = require('node:fs/promises');

async function withStore(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'planer-backlog-test-'));
  const file = name => path.join(dir, name);
  const readJson = async name => JSON.parse(await fs.readFile(file(name), 'utf8'));
  const writeJson = (name, data) => fs.writeFile(file(name), JSON.stringify(data, null, 2), 'utf8');
  try {
    return await fn({ dir, store: createGalleryStore(dir), file, readJson, writeJson });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

// 지정한 파일만 저장할 수 없는 상태에서 fn을 실행한다.
async function withLocked(name, fn) {
  const original = storeFs.rename;
  storeFs.rename = async (from, to) => {
    if (path.basename(to) === name) throw Object.assign(new Error('locked'), { code: 'EPERM' });
    return original(from, to);
  };
  try {
    return await fn();
  } finally {
    storeFs.rename = original;
  }
}

test('제목만 적어도 종류 없음·보통으로 저장되고, 메모·우선순위 변경이 다시 열어도 남는다', async () => {
  await withStore(async ({ dir, store }) => {
    const added = await store.addBacklogItem({ title: '  산나비 ' });
    const [item] = added.items;
    assert.deepEqual([item.title, item.type, item.priority, item.memo], ['산나비', '', 'normal', '']);

    await store.updateBacklogItem(item.id, { priority: 'high' });
    await store.updateBacklogItem(item.id, { memo: '친구 추천', type: 'comic' });
    const [reloaded] = (await createGalleryStore(dir).loadBacklog()).items;
    assert.deepEqual(
      [reloaded.id, reloaded.title, reloaded.type, reloaded.priority, reloaded.memo],
      [item.id, '산나비', 'comic', 'high', '친구 추천'],
    );

    await assert.rejects(store.addBacklogItem({ title: '  ' }), { code: 'invalid-item' });
    await assert.rejects(store.updateBacklogItem(item.id, { title: ' ' }), { code: 'invalid-item' });
    assert.deepEqual((await store.deleteBacklogItem(item.id)).items, []);
    assert.deepEqual((await createGalleryStore(dir).loadBacklog()).items, []);
  });
});

test('보관함은 works.json과 분리되어 갤러리에 보이지 않고, 한쪽이 손상돼도 다른 쪽은 열린다', async () => {
  await withStore(async ({ store, file }) => {
    const [{ id }] = (await store.addBacklogItem({ title: '보관' })).items;
    assert.deepEqual((await store.load()).works, []);

    await fs.writeFile(file('works.json'), '{ broken', 'utf8');
    await assert.rejects(store.moveBacklogItem(id, 'planned'), { code: 'invalid-json' });
    assert.equal((await store.loadBacklog()).items.length, 1);

    await fs.rm(file('works.json'));
    await fs.writeFile(file('backlog.json'), '{ broken', 'utf8');
    assert.deepEqual((await store.load()).works, []);
    await assert.rejects(store.loadBacklog(), { code: 'invalid-json' });
    await assert.rejects(store.addBacklogItem({ title: '새 항목' }), { code: 'invalid-json' });
    assert.equal(await fs.readFile(file('backlog.json'), 'utf8'), '{ broken');
  });
});

test('종류의 한글 이름을 알아듣고, 없어진 종류와 예전 웹소설도 읽는다', async () => {
  await withStore(async ({ store, writeJson }) => {
    await writeJson('works.json', {
      version: 1,
      works: ['book', 'movie', 'drama', 'anime', 'comic', '애니', '드라마', '만화', '소설', 'game', '음악', '기타', 'webnovel', '웹소설', '인터넷 소설']
        .map(type => ({ id: `w-${type}`, type, title: type, status: 'done' })),
    });
    const { works } = await store.load();
    assert.deepEqual(
      works.map(work => work.type),
      ['book', 'movie', 'drama', 'anime', 'comic', 'anime', 'drama', 'comic', 'book', 'book', 'book', 'book', 'book', 'book', 'book'],
    );
    assert.deepEqual(works.slice(-3).map(work => work.genre), ['webnovel', 'webnovel', 'webnovel']);

    await writeJson('backlog.json', {
      items: [{ title: 'ㄱ', type: '만화', priority: '낮음' }, { title: 'ㄴ', type: '종류 없음' }, { title: 'ㄷ' }, { title: 'ㄹ', type: '책', priority: '본 것' }, { title: 'ㅁ', type: 'game' }, { title: 'ㅂ', type: 'webnovel' }],
    });
    assert.deepEqual(
      (await store.loadBacklog()).items.map(item => [item.type, item.genre, item.priority]),
      [['comic', '', 'low'], ['', '', 'normal'], ['', '', 'normal'], ['book', '', 'seen'], ['', '', 'normal'], ['book', 'webnovel', 'normal']],
    );
  });
});

test('책 분류는 책에만 붙고, 꺼낼 때 갤러리로 함께 옮겨진다', async () => {
  await withStore(async ({ dir, store, writeJson }) => {
    await writeJson('backlog.json', {
      items: [
        { id: 'a', title: '노인과 바다', type: 'book', genre: '문학' },
        { id: 'b', title: '모르는 분류', type: 'book', genre: '요리' },
        { id: 'c', title: '영화', type: 'movie', genre: 'literature' },
        { id: 'd', title: '예전 항목', type: 'book' },
        { id: 'e', title: '역행자', type: 'book', genre: '에세이' },
        { id: 'f', title: '수필집', type: 'book', genre: 'essay' },
      ],
    });
    assert.deepEqual((await store.loadBacklog()).items.map(item => item.genre), ['literature', '', '', '', 'essay', 'essay']);

    await store.updateBacklogItem('d', { genre: 'investing' });
    const reopened = createGalleryStore(dir);
    assert.equal((await reopened.loadBacklog()).items.find(item => item.id === 'd').genre, 'investing');

    const moved = await reopened.moveBacklogItem('d', 'planned');
    assert.equal(moved.works[0].genre, 'investing');
    const [work] = (await reopened.load()).works;
    const changed = await reopened.upsertWork({ id: work.id, title: work.title, type: 'movie', genre: 'investing' });
    assert.equal(changed.work.genre, '');

    const added = await reopened.addBacklogItem({ title: '이기적 유전자', type: 'book', genre: 'science' });
    assert.equal(added.items[0].genre, 'science');
  });
});

test('Claude가 파일을 고친 뒤 앱이 저장해도 서로의 변경이 남는다', async () => {
  await withStore(async ({ store, readJson, writeJson }) => {
    const [item] = (await store.addBacklogItem({ title: '원래 항목' })).items;

    const disk = await readJson('backlog.json');
    disk.items[0].memo = 'Claude가 쓴 메모';
    disk.items.push({ title: 'Claude가 넣은 항목', tags: ['보존'] }, { name: '제목을 잘못 적은 항목' });
    await writeJson('backlog.json', disk);

    // 화면은 옛 목록을 보고 있지만 우선순위만 고치므로 Claude의 메모와 새 항목이 남아야 한다.
    const { items } = await store.updateBacklogItem(item.id, { priority: 'high' });
    assert.deepEqual([items[0].memo, items[0].priority], ['Claude가 쓴 메모', 'high']);
    assert.deepEqual(items[1].tags, ['보존']);
    assert.deepEqual((await readJson('backlog.json')).items[2], { name: '제목을 잘못 적은 항목' });

    // 같은 항목을 통째로 고칠 때는 멈추고 최신 내용을 알려 준다.
    const stale = { expectedFingerprint: item._fingerprint };
    await assert.rejects(
      store.updateBacklogItem(item.id, { memo: '내 메모' }, stale),
      error => error.code === 'conflict' && error.currentItem.memo === 'Claude가 쓴 메모',
    );
    const forced = await store.updateBacklogItem(item.id, { memo: '내 메모' }, { ...stale, force: true });
    assert.equal(forced.items[0].memo, '내 메모');
  });
});

test('앱이 읽고 쓰는 사이에 파일이 바뀌면 최신 내용에 다시 적용한다', async () => {
  await withStore(async ({ dir, store, file, readJson, writeJson }) => {
    await store.addBacklogItem({ title: '먼저 있던 것' });
    const originalWrite = storeFs.writeFile;
    storeFs.writeFile = async (target, ...rest) => {
      if (String(target).startsWith(file('backlog.json'))) {
        storeFs.writeFile = originalWrite;
        const disk = await readJson('backlog.json');
        disk.items.push({ id: 'claude', title: '그 사이 Claude가 넣은 것' });
        await writeJson('backlog.json', disk);
      }
      return originalWrite(target, ...rest);
    };
    try {
      await store.addBacklogItem({ title: '앱이 넣은 것' });
    } finally {
      storeFs.writeFile = originalWrite;
    }
    assert.deepEqual(
      (await readJson('backlog.json')).items.map(item => item.title),
      ['앱이 넣은 것', '먼저 있던 것', '그 사이 Claude가 넣은 것'],
    );
    assert.deepEqual((await fs.readdir(dir)).filter(name => name.endsWith('.tmp')), []);
  });
});

test('꺼내면 메모와 함께 고른 상태로 갤러리에 들어가고 보관함에서 빠진다', async () => {
  await withStore(async ({ store, readJson, writeJson }) => {
    await writeJson('works.json', { works: [{ id: 'dune', type: 'book', title: '듄', status: 'done', memo: '기존' }] });
    await writeJson('backlog.json', {
      items: [
        { id: 'dune', type: 'drama', title: '99.9', priority: 'high', memo: '김요팬 추천', tags: ['법정'] },
        { id: 'none', title: '컷' },
      ],
    });

    const moved = await store.moveBacklogItem('dune', 'in_progress');
    assert.deepEqual(moved.items.map(item => item.id), ['none']);
    const { works } = await readJson('works.json');
    assert.equal(works.length, 2);
    assert.deepEqual(
      [works[0].id, works[0].type, works[0].title, works[0].status, works[0].memo, works[0].tags, works[0].cover],
      ['dune-2', 'drama', '99.9', 'in_progress', '김요팬 추천', ['법정'], ''],
    );
    assert.equal('priority' in works[0] || 'backlogMove' in works[0], false);
    assert.equal(works[1].memo, '기존');

    // 종류가 없던 항목은 갤러리에서 "책"이 된다.
    assert.equal((await store.moveBacklogItem('none', 'done')).works[0].type, 'book');
    await assert.rejects(store.moveBacklogItem('none', 'done'), { code: 'not-found' });
    await assert.rejects(store.updateBacklogItem('none', { title: '되살리기' }), { code: 'not-found' });
    assert.equal((await readJson('works.json')).works.length, 3);
  });
});

test('꺼내기 첫 단계(갤러리 저장)가 실패하면 보관함에 그대로 남는다', async () => {
  await withStore(async ({ store }) => {
    const [item] = (await store.addBacklogItem({ title: '항목', memo: '메모' })).items;
    await withLocked('works.json', () => assert.rejects(store.moveBacklogItem(item.id, 'planned'), { code: 'EPERM' }));
    assert.deepEqual((await store.load()).works, []);
    assert.equal((await store.loadBacklog()).items[0].memo, '메모');
  });
});

test('꺼내기가 중간에 끊겨도 항목이 사라지거나 두 번 생기지 않는다', async () => {
  await withStore(async ({ dir, store, readJson }) => {
    const [item] = (await store.addBacklogItem({ title: '항목', memo: '메모' })).items;
    await withLocked('backlog.json', async () => {
      // 갤러리에는 저장됐고 보관함에서 지우지 못했다. 화면에는 한 번만 보인다.
      const moved = await store.moveBacklogItem(item.id, 'planned');
      assert.deepEqual([moved.works.length, moved.items.length], [1, 0]);
      assert.equal((await readJson('backlog.json')).items.length, 1);
      await assert.rejects(store.moveBacklogItem(item.id, 'planned'), { code: 'not-found' });
    });

    // 앱을 다시 열면 남은 정리가 끝난다.
    assert.deepEqual((await createGalleryStore(dir).loadBacklog()).items, []);
    assert.deepEqual((await readJson('backlog.json')).items, []);
    const { works } = await readJson('works.json');
    assert.deepEqual([works.length, works[0].memo, 'backlogMove' in works[0]], [1, '메모', false]);
  });
});

test('꺼내기가 끊긴 사이 고친 항목은 지우지 않는다', async () => {
  await withStore(async ({ store, readJson, writeJson }) => {
    const [item] = (await store.addBacklogItem({ title: '항목' })).items;
    await withLocked('backlog.json', () => store.moveBacklogItem(item.id, 'planned'));
    const disk = await readJson('backlog.json');
    disk.items[0].memo = '나중에 쓴 메모';
    await writeJson('backlog.json', disk);
    assert.equal((await store.loadBacklog()).items[0].memo, '나중에 쓴 메모');
  });
});

test('예전 안내서는 새 형식으로 바꾸고, 사용자가 쓴 README는 건드리지 않는다', async () => {
  await withStore(async ({ store, file }) => {
    await fs.writeFile(file('README.md'), '# 작품 갤러리 데이터 폴더\n\n예전 안내', 'utf8');
    await store.load();
    const readme = await fs.readFile(file('README.md'), 'utf8');
    assert.equal(readme, README_CONTENT);
    assert.match(readme, /backlog\.json/);

    await fs.writeFile(file('README.md'), '# 내 메모\n', 'utf8');
    await store.loadBacklog();
    assert.equal(await fs.readFile(file('README.md'), 'utf8'), '# 내 메모\n');
  });
});

test('외부 변경만 알리고 앱이 방금 쓴 것은 알리지 않는다', async () => {
  await withStore(async ({ store, readJson, writeJson }) => {
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    await store.addBacklogItem({ title: '처음' });
    await pause(100);
    let notified = 0;
    const stop = store.watch(() => { notified += 1; });
    try {
      await store.addBacklogItem({ title: '앱이 추가' });
      await pause(500);
      assert.equal(notified, 0);
      const disk = await readJson('backlog.json');
      disk.items.push({ title: 'Claude가 추가' });
      await writeJson('backlog.json', disk);
      for (let i = 0; i < 60 && !notified; i++) await pause(50);
      assert.ok(notified >= 1);
    } finally {
      stop();
    }
  });
});

test('보관함 IPC는 갤러리 창에서만 받고 오류를 결과로 돌려준다', async () => {
  await withStore(async ({ store }) => {
    const handlers = {};
    registerGalleryIpc({
      ipcMain: { handle: (channel, handler) => { handlers[channel] = handler; } },
      shell: {},
      fromGallery: event => event.gallery === true,
      store,
    });
    const channels = Object.keys(handlers).filter(channel => channel.startsWith('gallery:backlog-'));
    assert.equal(channels.length, 5);
    for (const channel of channels) assert.equal((await handlers[channel]({})).code, 'forbidden');

    const allowed = { gallery: true };
    assert.equal((await handlers['gallery:backlog-add'](allowed, undefined)).code, 'invalid-item');
    const added = await handlers['gallery:backlog-add'](allowed, { title: '항목' });
    assert.equal(added.ok, true);
    const { id } = added.items[0];
    const conflict = await handlers['gallery:backlog-update'](allowed, id, { memo: 'x' }, { expectedFingerprint: '옛것' });
    assert.deepEqual([conflict.code, conflict.currentItem.title], ['conflict', '항목']);
    assert.equal((await handlers['gallery:backlog-move'](allowed, id, 'bogus')).code, 'invalid-item');
  });
});
