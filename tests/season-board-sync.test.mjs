// 시즌 보드 유실 방지: 실제 훅(useSeasonBoard)과 서비스(seasonService)를 메모리 Firestore에 붙여, 저장이 서버에 남기는 결과를 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { importService } from './helpers/fake-modules.mjs';
import { createHookRuntime } from './helpers/hook-runtime.mjs';
import { normalizeSeasonBoard, setSubquestDone, SUBQUEST_XP } from '../src/features/season/seasonModel.mjs';

const BOARD = 'seasonBoards/alice';
const tick = () => new Promise(resolve => setImmediate(resolve));
const settle = async () => { for (let i = 0; i < 20; i++) await tick(); };
const firebaseError = code => Object.assign(new Error(code), { name: 'FirebaseError', code });

const savedBoard = () => ({
  ...normalizeSeasonBoard({
    season: { number: 1, title: '겨울', focusStatIds: [] },
    stats: [{ id: 'study', name: '공부', kind: 'multi', xp: 0, seasonXp: 0, rankIdx: 1 }],
    activeQuests: [{ id: 'q1', title: '강의', statId: 'study', subquests: [{ id: 's1', title: '1강', done: false }, { id: 's2', title: '2강', done: false }] }],
    vault: [{ id: 'v0', title: '기타' }],
  }),
  updatedAt: 'OLD',
});

// 기기 여러 대가 함께 쓰는 서버. offline인 기기의 batch는 기기 캐시에만 남고 goOnline() 때 순서대로 전송된다.
function createServer(docs = { [BOARD]: savedBoard() }) {
  const server = { docs: structuredClone(docs), commits: 0 };
  server.board = () => normalizeSeasonBoard(server.docs[BOARD]);
  return server;
}

async function openDevice(server, { cache = structuredClone(server.docs), online = true, commitError = null } = {}) {
  const device = { online, watchers: [], queue: [], cache, commitError, transactionRuns: 0 };
  const snapshotOf = (data, metadata) => ({ exists: () => data !== undefined, data: () => structuredClone(data), metadata });
  const apply = (docs, writes) => {
    for (const { type, ref, data } of writes) {
      if (type === 'update' && !docs[ref]) throw firebaseError('not-found');
      docs[ref] = structuredClone(type === 'update' ? { ...docs[ref], ...data } : data);
    }
  };
  const commitToServer = writes => { apply(server.docs, writes); server.commits++; };
  const collectWrites = () => {
    const writes = [];
    return { writes, set: (ref, data) => { writes.push({ type: 'set', ref, data }); }, update: (ref, data) => { writes.push({ type: 'update', ref, data }); } };
  };
  const pending = () => device.queue.length > 0;
  device.receive = (fromCache = false) => {
    if (!fromCache && !pending()) device.cache = structuredClone(server.docs);
    device.watchers.at(-1).next(snapshotOf(device.cache[BOARD], { fromCache, hasPendingWrites: pending() }));
  };
  device.fail = code => device.watchers.at(-1).onError(firebaseError(code));
  device.goOnline = async () => {
    device.online = true;
    device.stuck = null;
    for (const { writes, resolve, reject } of device.queue.splice(0)) {
      try { commitToServer(writes); resolve(); } catch (err) { reject(err); }
    }
    await settle();
  };

  const runtime = createHookRuntime();
  const { useSeasonBoard } = await importService('src/features/season/useSeasonBoard.js', {
    ...runtime.react,
    db: {},
    doc: (_db, ...path) => path.join('/'),
    collection: (_db, ...path) => path.join('/'),
    getDocs: async () => ({ docs: [] }),
    serverTimestamp: () => 'NOW',
    onSnapshot: (ref, ...rest) => {
      const [next, onError] = typeof rest[0] === 'function' ? rest : rest.slice(1);
      const watcher = { ref, next, onError, stopped: false };
      device.watchers.push(watcher);
      return () => { watcher.stopped = true; };
    },
    getDocFromCache: async ref => {
      if (!(ref in device.cache)) throw firebaseError('unavailable');
      return snapshotOf(device.cache[ref] ?? undefined, { fromCache: true, hasPendingWrites: pending() });
    },
    writeBatch: () => {
      const batch = collectWrites();
      return { ...batch, commit: () => {
        if (device.online && !device.stuck && !pending()) return Promise.resolve().then(() => commitToServer(batch.writes));
        apply(device.cache, batch.writes);
        return new Promise((resolve, reject) => { device.queue.push({ writes: batch.writes, resolve, reject }); });
      } };
    },
    // 실제 SDK처럼 FirebaseError가 아닌 오류는 다시 시도하지 않는다.
    runTransaction: async (_db, run) => {
      for (let attempt = 1; ; attempt++) {
        device.transactionRuns++;
        const tx = collectWrites();
        try {
          const result = await run({ ...tx, get: async ref => {
            await tick();
            await device.stuck;
            if (!device.online) throw firebaseError(device.readError ?? 'unavailable');
            return snapshotOf(server.docs[ref], { fromCache: false, hasPendingWrites: false });
          } });
          if (tx.writes.length) {
            const lostReply = device.commitError;
            device.commitError = null;
            if (lostReply?.code === 'permission-denied') throw lostReply;
            commitToServer(tx.writes);
            device.afterCommit?.();
            if (lostReply) throw lostReply; // 서버에는 저장됐는데 응답만 끊긴 경우
          }
          return result;
        } catch (err) {
          if (attempt >= 5 || err.name !== 'FirebaseError' || err.code === 'permission-denied') throw err;
        }
      }
    },
  });
  device.use = (uid = 'alice') => runtime.render(useSeasonBoard, uid);
  device.check = (subId = 's1') => device.use().updateBoard(prev => setSubquestDone(prev, 'q1', subId, true));
  device.close = () => runtime.close();
  device.use();
  return device;
}

const addVault = id => prev => ({ ...prev, vault: [...prev.vault, { id, title: id }] });
const vaultIds = board => board.vault.map(item => item.id);
const subDone = (board, subId = 's1') => board.activeQuests[0]?.subquests.find(sub => sub.id === subId).done;
const xp = board => board.stats[0]?.xp;

test('보드를 받기 전 할 일 체크는 저장하지 않고, 보드가 오면 정확히 한 번 적용한다', async () => {
  const server = createServer(), device = await openDevice(server);
  const checked = device.check();
  await settle();
  assert.equal(server.commits, 0, '보드를 받기 전에 저장했다');
  assert.equal(server.board().season?.title, '겨울', '빈 보드가 서버를 덮었다');

  device.receive();
  await checked;
  await settle();
  assert.deepEqual([server.commits, subDone(server.board()), xp(server.board()), vaultIds(server.board())], [1, true, SUBQUEST_XP, ['v0']]);
  device.receive();
  device.receive();
  await settle();
  assert.deepEqual([server.commits, xp(server.board())], [1, SUBQUEST_XP], '스냅샷이 다시 와도 또 적용하지 않는다');
  assert.equal(subDone(device.use().board), true);
  device.close();
});

test('구독 오류 상태의 체크는 저장하지 않고, 구독을 다시 연결해 보드가 오면 한 번 적용한다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const server = createServer(), device = await openDevice(server);
  device.fail('permission-denied');
  const checked = device.check();
  await settle();
  assert.equal(server.commits, 0, '오류 상태에서 저장했다');
  assert.equal(server.board().season?.title, '겨울', '빈 보드가 서버를 덮었다');

  t.mock.timers.tick(30_000);
  assert.equal(device.watchers.length, 2, '구독을 다시 연결하지 않았다');
  assert.equal(device.watchers[0].stopped, true);
  device.receive();
  await checked;
  assert.deepEqual([server.commits, subDone(server.board()), xp(server.board())], [1, true, SUBQUEST_XP]);
  assert.equal(device.use().error, null);
  device.close();
});

test('받은 뒤 구독이 끊겨도 옛 보드로 저장하지 않고 다시 받을 때까지 미룬다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const server = createServer(), device = await openDevice(server);
  device.receive();
  device.fail('unavailable');
  const checked = device.check();
  await settle();
  assert.equal(server.commits, 0);
  t.mock.timers.tick(30_000);
  device.receive();
  await checked;
  assert.equal(subDone(server.board()), true);
  device.close();
});

test('다른 기기가 바꾼 내용을 아직 못 받은 기기가 저장해도 그 내용이 남는다', async () => {
  const server = createServer();
  const pc = await openDevice(server), phone = await openDevice(server);
  pc.receive();
  phone.receive();
  await pc.use().updateBoard(addVault('from-pc'));
  await phone.check();
  assert.deepEqual(vaultIds(server.board()), ['v0', 'from-pc'], 'PC에서 추가한 항목이 사라졌다');
  assert.equal(subDone(server.board()), true);
  assert.deepEqual(vaultIds(phone.use().board), ['v0', 'from-pc'], '저장한 최신 보드를 화면에도 보여 준다');
  pc.close();
  phone.close();
});

test('바뀐 것이 없으면 쓰지 않는다: 없는 퀘스트, 이미 완료한 단계, 다른 기기가 먼저 완료한 단계', async () => {
  const server = createServer();
  const pc = await openDevice(server), phone = await openDevice(server);
  pc.receive();
  phone.receive();
  await pc.use().updateBoard(prev => setSubquestDone(prev, 'none', 's1', true));
  await pc.use().updateBoard(prev => ({ ...prev, vault: [...prev.vault] }));
  assert.equal(server.commits, 0);
  await pc.check();
  await pc.check();
  await phone.check();
  assert.deepEqual([server.commits, xp(server.board())], [1, SUBQUEST_XP], '같은 완료를 두 번 세면 안 된다');
  pc.close();
  phone.close();
});

test('빠르게 이어서 바꾸면 모두 남고, 앞 저장의 늦은 스냅샷이 화면을 되돌리지 않는다', async () => {
  const server = createServer(), device = await openDevice(server);
  device.receive();
  const first = device.use().updateBoard(addVault('a'));
  const second = device.use().updateBoard(addVault('b'));
  assert.deepEqual(vaultIds(device.use().board), ['v0', 'a', 'b'], '저장을 기다리지 않고 화면에 먼저 보인다');
  await first;
  device.receive();
  assert.deepEqual(vaultIds(device.use().board), ['v0', 'a', 'b'], '저장 중인 변경이 화면에서 사라졌다');
  await second;
  assert.deepEqual(vaultIds(server.board()), ['v0', 'a', 'b']);
  assert.deepEqual(vaultIds(device.use().board), ['v0', 'a', 'b']);
  device.close();
});

test('저장하는 사이 도착한 다른 기기의 변경도 저장이 끝나면 화면에 보인다', async () => {
  const server = createServer(), device = await openDevice(server);
  device.receive();
  // 내 저장이 서버에 들어간 뒤, 그 응답을 받기 전에 다른 기기의 변경이 도착한다.
  device.afterCommit = () => {
    server.docs[BOARD].vault.push({ id: 'later', title: 'later' });
    device.receive();
  };
  await device.check();
  await settle();
  assert.deepEqual(vaultIds(device.use().board), ['v0', 'later']);
  device.close();
});

test('앞 저장만 거절되면 그 변경만 되돌리고 뒤 저장은 남긴다', async () => {
  const server = createServer(), device = await openDevice(server, { commitError: firebaseError('permission-denied') });
  device.receive();
  const refused = device.use().updateBoard(addVault('refused'));
  const kept = device.use().updateBoard(addVault('kept'));
  await assert.rejects(refused, /permission-denied/);
  await kept;
  assert.deepEqual(vaultIds(server.board()), ['v0', 'kept']);
  assert.deepEqual(vaultIds(device.use().board), ['v0', 'kept']);
  assert.equal(device.use().error, null, '저장 실패는 불러오기 오류가 아니다');
  device.close();
});

test('서버에 저장됐는데 응답만 끊기면 다시 시도해도 두 번 적용하지 않는다', async () => {
  const server = createServer(), device = await openDevice(server, { commitError: firebaseError('unavailable') });
  device.receive();
  await device.use().updateBoard(addVault('once'));
  assert.equal(device.transactionRuns, 2);
  assert.deepEqual([server.commits, vaultIds(server.board())], [1, ['v0', 'once']]);
  device.close();
});

test('오프라인 편집: 바로 화면에 보이고 기기에 남으며, 연결되면 바꾼 칸만 보내 다른 기기의 변경을 지우지 않는다', async () => {
  const server = createServer();
  const phone = await openDevice(server, { online: false });
  phone.receive(true);
  let sent = false;
  const saving = phone.check().then(() => { sent = true; });
  await settle();
  assert.equal(subDone(phone.use().board), true);
  assert.equal(phone.queue.length, 1, '기기에 보관되지 않았다');
  assert.equal(sent, false, '서버에 닿기 전에는 저장이 끝났다고 하지 않는다');

  // 연결이 돌아왔지만 앞 저장이 아직 전송 전이면, 뒤 저장도 같은 줄에 세워 순서를 지킨다.
  phone.online = true;
  phone.receive(true);
  const runs = phone.transactionRuns;
  const later = phone.check('s2');
  await settle();
  assert.equal(phone.transactionRuns, runs, '전송 전 변경이 있는데 서버의 옛 보드를 기준으로 저장했다');
  assert.equal(phone.queue.length, 2);

  server.docs[BOARD].vault.push({ id: 'from-pc', title: 'PC' });
  await phone.goOnline();
  await Promise.all([saving, later]);
  assert.deepEqual([subDone(server.board()), subDone(server.board(), 's2'), xp(server.board())], [true, true, SUBQUEST_XP * 2]);
  assert.deepEqual(vaultIds(server.board()), ['v0', 'from-pc']);
  assert.equal(server.docs[BOARD].updatedAt, 'NOW');
  phone.close();
});

test('연결된 것처럼 보이지만 서버가 답하지 않으면 5초 뒤 기기에 저장한다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const server = createServer(), device = await openDevice(server);
  device.receive();
  let release;
  device.stuck = new Promise(resolve => { release = resolve; });
  const saving = device.check();
  await settle();
  assert.equal(device.queue.length, 0);
  t.mock.timers.tick(5_000);
  await settle();
  assert.equal(device.queue.length, 1, '기기에 저장하지 않았다');
  release();
  await device.goOnline();
  await saving;
  assert.deepEqual([server.commits, xp(server.board())], [1, SUBQUEST_XP], '늦게 온 응답으로 또 저장하면 안 된다');
  device.close();
});

test('서버를 읽다 난 일시 오류는 종류가 달라도 기기에 저장하고, 권한 오류는 저장하지 않고 알린다', async () => {
  for (const code of ['cancelled', 'resource-exhausted', 'deadline-exceeded', 'auth/network-request-failed']) {
    const server = createServer(), device = await openDevice(server, { online: false });
    device.readError = code;
    device.receive(true);
    const saving = device.check();
    saving.catch(() => {});
    await settle();
    assert.deepEqual([device.queue.length, device.transactionRuns], [1, 1], code);
    await device.goOnline();
    await saving;
    assert.equal(subDone(server.board()), true, code);
    device.close();
  }
  const device = await openDevice(createServer(), { online: false });
  device.readError = 'permission-denied';
  device.receive(true);
  await assert.rejects(device.check(), /permission-denied/);
  assert.deepEqual([device.queue.length, subDone(device.use().board)], [0, false]);
  device.close();
});

test('캐시에 보드가 없는 채 오프라인이면 빈 보드로 단정하지 않고, 서버가 답하면 풀린다', async () => {
  const server = createServer(), device = await openDevice(server, { cache: {}, online: false });
  device.receive(true);
  await settle();
  assert.equal(device.use().ready, false, '있는지 모르는 보드를 없다고 보면 첫 시즌 폼이 서버 보드를 덮을 수 있다');
  device.online = true;
  device.receive();
  await settle();
  assert.deepEqual([device.use().ready, device.use().board.season.title], [true, '겨울']);
  device.close();

  // 서버가 "없다"고 확인해 준 새 계정은 오프라인에서도 첫 시즌을 만들 수 있다.
  const fresh = createServer({}), newbie = await openDevice(fresh, { cache: { [BOARD]: null }, online: false });
  newbie.watchers[0].next({ exists: () => false, data: () => undefined, metadata: { fromCache: true, hasPendingWrites: false } });
  await settle();
  assert.equal(newbie.use().ready, true);
  const saving = newbie.use().updateBoard(prev => ({ ...prev, season: { number: 1, title: '첫 시즌' } }));
  await settle();
  assert.equal(newbie.use().board.season.title, '첫 시즌');
  await newbie.goOnline();
  await saving;
  assert.equal(fresh.board().season.title, '첫 시즌');
  newbie.close();
});

test('보드를 받기 전에 계정이 바뀌면 미뤄 둔 변경을 새 계정에 적용하지 않는다', async () => {
  const server = createServer(), device = await openDevice(server);
  const checked = device.check();
  device.use('bob');
  assert.equal(await checked, null);
  device.watchers[1].next({ exists: () => true, data: () => savedBoard(), metadata: { fromCache: false, hasPendingWrites: false } });
  await settle();
  assert.equal(server.commits, 0);
  device.close();
});
