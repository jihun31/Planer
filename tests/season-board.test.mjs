import test from 'node:test';
import assert from 'node:assert/strict';
import { importService } from './helpers/fake-modules.mjs';
import { createHookRuntime, createWatchers, flush } from './helpers/hook-runtime.mjs';

async function loadService() {
  const calls = { snapshots: [], writes: [], commits: 0, reads: [], docs: {} };
  const service = await importService('src/features/season/seasonService.js', {
    db: {},
    doc: (_db, ...path) => path.join('/'),
    collection: (_db, ...path) => path.join('/'),
    getDocs: async ref => { calls.reads.push(ref); return { docs: [1, 3, 2].map(number => ({ data: () => ({ number }) })) }; },
    onSnapshot: (ref, _options, next, onError) => { const watcher = { ref, next, onError, stopped: false }; calls.snapshots.push(watcher); return () => { watcher.stopped = true; }; },
    runTransaction: async (_db, run) => {
      const result = await run({ get: async ref => ({ exists: () => ref in calls.docs, data: () => calls.docs[ref] }), set: (ref, data) => { calls.writes.push({ ref, data }); } });
      calls.commits++;
      return result;
    },
    serverTimestamp: () => 'SERVER_TIME',
  });
  return { service, calls };
}

test('시즌 보드 구독: uid가 없으면 Firestore를 열지 않고, 문서가 없거나 깨져도 빈 보드로 정규화한다', async () => {
  const { service, calls } = await loadService();
  const stop = service.subscribeSeasonBoard(null, () => assert.fail('uid 없이 콜백이 불리면 안 된다'), assert.fail);
  stop();
  assert.equal(calls.snapshots.length, 0);

  const boards = [], errors = [];
  const unsubscribe = service.subscribeSeasonBoard('alice', board => boards.push(board), error => errors.push(error));
  assert.equal(calls.snapshots[0].ref, 'seasonBoards/alice');
  calls.snapshots[0].next({ exists: () => false, data: () => undefined, metadata: { fromCache: false } });
  assert.deepEqual(boards[0], { season: null, stats: [], skillBook: {}, seasonPromotions: [], activeQuests: [], completedQuests: [], vault: [], sharedQuestIds: [] });
  calls.snapshots[0].next({ exists: () => true, data: () => ({ season: { title: '겨울' }, stats: 'broken', activeQuests: { 0: 'x' }, vault: null }), metadata: { fromCache: true } });
  assert.equal(boards[1].season.title, '겨울');
  assert.deepEqual([boards[1].stats, boards[1].activeQuests, boards[1].vault], [[], [], []]);
  const failure = new Error('permission-denied');
  calls.snapshots[0].onError(failure);
  assert.deepEqual(errors, [failure]);
  unsubscribe();
  assert.equal(calls.snapshots[0].stopped, true);
});

test('시즌 보드 저장: 계정 문서 하나에 허용 필드만, 개수 상한을 지켜 저장한다', async () => {
  const { service, calls } = await loadService();
  const many = (count, prefix) => Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}` }));
  await service.saveSeasonBoard('alice', () => ({
    season: { number: 1, title: '겨울' }, stats: many(40, 's'), skillTrees: { s0: [{ id: 'n1', title: '노드' }] }, seasonPromotions: many(120, 'p'),
    activeQuests: many(80, 'q'), completedQuests: many(150, 'c'), vault: many(150, 'v'), sharedQuestIds: many(50, 'z'),
    uid: 'mallory', extra: '규칙이 거절할 필드',
  }));
  const { ref, data } = calls.writes[0];
  assert.equal(ref, 'seasonBoards/alice');
  assert.deepEqual(Object.keys(data).sort(), ['activeQuests', 'completedQuests', 'season', 'seasonPromotions', 'sharedQuestIds', 'skillBook', 'stats', 'updatedAt', 'vault']);
  assert.deepEqual([data.stats.length, data.activeQuests.length, data.completedQuests.length, data.vault.length, data.sharedQuestIds.length, data.seasonPromotions.length], [30, 60, 100, 100, 30, 100]);
  assert.equal(data.skillBook.s0.length, 1, '옛 skillTrees만 있던 분야도 skillBook 첫 스킬로 옮겨 저장한다');
  assert.equal(data.updatedAt, 'SERVER_TIME');

  calls.docs['seasonBoards/alice'] = data;
  await service.saveSeasonBoard('alice', () => ({}));
  assert.equal(calls.writes[1].data.season, null, '빈 값도 빈 보드로 저장해 규칙 검사를 통과하는 모양을 유지한다');
  assert.deepEqual(calls.writes[1].data.stats, []);
});

test('시즌 마무리 저장: 새 보드와 지난 시즌 기록을 한 번에 저장하고, 지난 기록은 최근 것부터 읽는다', async () => {
  const { service, calls } = await loadService();
  calls.docs['seasonBoards/alice'] = { season: { number: 1, title: '기말고사' } };
  await service.saveSeasonBoard('alice', () => ({ season: { number: 2 } }), ({ season }) => ({ number: season.number, title: season.title }));
  assert.deepEqual(calls.writes.map(write => write.ref), ['seasonBoards/alice', 'seasonBoards/alice/history/1']);
  assert.deepEqual(calls.writes[1].data, { number: 1, title: '기말고사', savedAt: 'SERVER_TIME' });
  assert.equal(calls.commits, 1);
  assert.deepEqual((await service.fetchSeasonHistory('alice')).map(record => record.number), [3, 2, 1]);
  assert.deepEqual(calls.reads, ['seasonBoards/alice/history']);
});

async function loadHook(overrides = {}) {
  const runtime = createHookRuntime();
  const { watchers, subscribe } = createWatchers();
  const saves = [];
  let stored;
  const { useSeasonBoard } = await importService('src/features/season/useSeasonBoard.js', {
    ...runtime.react,
    subscribeSeasonBoard: (uid, next, onError) => {
      const stop = subscribe(uid, board => { watcher.board = board; next(board); }, onError);
      const watcher = watchers.at(-1);
      return stop;
    },
    fetchSeasonHistory: async () => [],
    // 서버의 보드. 구독이 전한 보드에서 시작해 저장할 때마다 바뀐다.
    saveSeasonBoard: async (uid, change, toClosedSeason) => {
      const prev = stored ?? watchers.at(-1).board;
      const board = change(prev);
      if (!board) return { board: prev, applied: false };
      saves.push({ uid, board, ...(toClosedSeason && { closedSeason: toClosedSeason(prev) }) });
      await overrides.save?.(uid, board);
      stored = board;
      return { board, applied: true };
    },
  });
  return { runtime, watchers, saves, use: uid => runtime.render(useSeasonBoard, uid) };
}

test('useSeasonBoard: 미로그인 상태는 빈 보드·불러오는 중이고 저장은 아무것도 하지 않는다', async () => {
  const { use, watchers, saves, runtime } = await loadHook();
  const view = use(null);
  await flush();
  assert.equal(view.board.season, null);
  assert.deepEqual([view.ready, view.error, watchers.length], [false, null, 0]);
  assert.equal(await view.updateBoard(prev => ({ ...prev, vault: [{ id: 'x' }] })), null);
  assert.equal(saves.length, 0);
  runtime.close();
});

test('useSeasonBoard: 구독 결과가 오면 ready가 되고, 구독 오류도 ready로 풀려 화면이 멈추지 않는다', async () => {
  const { use, watchers, runtime } = await loadHook();
  use('alice');
  assert.equal(use('alice').ready, false);
  watchers[0].next({ season: { title: '겨울' }, stats: [], skillTrees: {}, activeQuests: [], completedQuests: [], vault: [], sharedQuestIds: [] });
  const ready = use('alice');
  assert.equal(ready.ready, true);
  assert.equal(ready.board.season.title, '겨울');
  const failure = new Error('offline');
  watchers[0].onError(failure);
  const failed = use('alice');
  assert.deepEqual([failed.ready, failed.error], [true, failure]);
  runtime.close();
});

test('useSeasonBoard: 계정을 바꾸면 이전 구독을 끊고 이전 계정 보드·오류를 지운다', async () => {
  const { use, watchers, runtime } = await loadHook();
  use('alice');
  watchers[0].next({ season: { title: 'alice 시즌' }, stats: [], skillTrees: {}, activeQuests: [], completedQuests: [], vault: [], sharedQuestIds: [] });
  assert.equal(use('alice').board.season.title, 'alice 시즌');
  use('bob');
  assert.equal(watchers[0].stopped, true);
  assert.equal(watchers[1].uid, 'bob');
  assert.equal(use('bob').ready, false);
  // 로그아웃: 구독은 닫히고 보드는 비워진다
  watchers[1].next({ season: { title: 'bob 시즌' } });
  use('bob');
  use(null);
  assert.equal(watchers[1].stopped, true);
  assert.equal(use(null).board.season, null, '로그아웃하면 이전 계정 시즌이 남지 않아야 한다');
  runtime.close();
});

test('useSeasonBoard: 저장은 낙관적으로 화면에 먼저 반영하고, 실패하면 이전 보드로 되돌리고 오류를 던진다', async () => {
  let failNext = false;
  const { use, watchers, saves, runtime } = await loadHook({ save: async () => { if (failNext) throw new Error('write failed'); } });
  use('alice');
  watchers[0].next({ season: { title: '겨울' }, stats: [], skillTrees: {}, activeQuests: [], completedQuests: [], vault: [], sharedQuestIds: [] });
  const view = use('alice');
  const saved = await view.updateBoard(prev => ({ ...prev, vault: [{ id: 'v1' }] }));
  assert.deepEqual(saved.vault, [{ id: 'v1' }]);
  assert.deepEqual(saves[0], { uid: 'alice', board: saved });
  assert.deepEqual(use('alice').board.vault, [{ id: 'v1' }]);

  assert.equal(await view.updateBoard(() => null), null, '적용할 대상이 없으면 저장하지 않고, 저장한 것과 구분되게 null을 돌려준다');
  assert.equal(use('alice').board, saved);
  assert.equal(saves.length, 1);

  failNext = true;
  await assert.rejects(use('alice').updateBoard(prev => ({ ...prev, vault: [] })), /write failed/);
  const after = use('alice');
  assert.deepEqual(after.board.vault, [{ id: 'v1' }], '실패하면 저장 전 보드로 되돌아간다');
  assert.equal(after.error, null, '저장 실패는 부른 쪽이 받는다. error에 두면 목표 탭 전체가 불러오기 오류 화면에 갇힌다');
  runtime.close();
});

test('useSeasonBoard: 시즌 마무리 기록은 바꾸기 전 보드로 만든다', async () => {
  const { use, watchers, saves, runtime } = await loadHook();
  use('alice');
  watchers[0].next({ season: { number: 1 }, vault: [] });
  await use('alice').updateBoard(prev => ({ ...prev, season: { number: 2 } }), prev => ({ number: prev.season.number }));
  assert.equal(saves[0].board.season.number, 2);
  assert.deepEqual(saves[0].closedSeason, { number: 1 });
  runtime.close();
});

test('useSeasonBoard: 연속 저장은 앞 저장이 반영된 보드를 기준으로 한다', async () => {
  const { use, watchers, saves, runtime } = await loadHook();
  use('alice');
  watchers[0].next({ season: { title: '겨울' }, stats: [], skillTrees: {}, activeQuests: [], completedQuests: [], vault: [], sharedQuestIds: [] });
  const { updateBoard } = use('alice');
  await Promise.all([
    updateBoard(prev => ({ ...prev, vault: [...prev.vault, { id: 'a' }] })),
    updateBoard(prev => ({ ...prev, vault: [...prev.vault, { id: 'b' }] })),
  ]);
  assert.deepEqual(saves.at(-1).board.vault.map(item => item.id), ['a', 'b']);
  runtime.close();
});

test('useSeasonBoard: 저장이 늦게 실패해도 그 사이 바뀐 다른 계정 보드를 덮어쓰지 않는다', async () => {
  let rejectSave;
  const { use, watchers, runtime } = await loadHook({ save: () => new Promise((_, reject) => { rejectSave = reject; }) });
  use('alice');
  watchers[0].next({ season: { title: 'alice 시즌' }, stats: [], skillTrees: {}, activeQuests: [], completedQuests: [], vault: [], sharedQuestIds: [] });
  const pending = use('alice').updateBoard(prev => ({ ...prev, vault: [{ id: 'alice-private' }] }));
  use('bob');
  watchers[1].next({ season: { title: 'bob 시즌' }, stats: [], skillTrees: {}, activeQuests: [], completedQuests: [], vault: [], sharedQuestIds: [] });
  rejectSave(new Error('late failure'));
  await pending.catch(() => {});
  const bob = use('bob');
  assert.equal(bob.board.season.title, 'bob 시즌');
  assert.equal(bob.error, null);
  runtime.close();
});
