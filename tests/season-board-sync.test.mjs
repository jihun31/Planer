// 시즌 보드 유실 방지: 실제 훅(useSeasonBoard)·저장소·서비스를 메모리 Firestore에 붙여, 저장이 서버에 남기는 결과를 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { importService } from './helpers/fake-modules.mjs';
import { createHookRuntime } from './helpers/hook-runtime.mjs';
import { seasonEdit } from '../src/features/season/seasonEdits.mjs';
import { normalizeSeasonBoard, SUBQUEST_XP } from '../src/features/season/seasonModel.mjs';

const BOARD = 'seasonBoards/alice';
const tick = () => new Promise(resolve => setImmediate(resolve));
const settle = async () => { for (let i = 0; i < 25; i++) await tick(); };
const firebaseError = code => Object.assign(new Error(code), { name: 'FirebaseError', code });

// 기기에 적어 둔 것(localStorage)
const disk = new Map();
const workingStorage = {
  get length() { return disk.size; },
  key: i => [...disk.keys()][i],
  getItem: key => disk.get(key) ?? null,
  setItem: (key, value) => { disk.set(key, value); },
  removeItem: key => { disk.delete(key); },
};
test.beforeEach(() => {
  disk.clear();
  Object.defineProperty(globalThis, 'localStorage', { value: workingStorage, configurable: true, writable: true });
});

const savedBoard = (extra = {}) => normalizeSeasonBoard({
  season: { number: 1, title: '겨울', startDate: '2026-11-01', endDate: '2026-12-31', focusStatIds: [] },
  stats: [{ id: 'study', name: '공부', kind: 'multi', xp: 0, seasonXp: 0, rankIdx: 1, rankHours: 20 }],
  skillBook: { study: [{ id: 'sk', name: '문법', icon: '📘', items: [] }] },
  activeQuests: [{ id: 'q1', title: '강의', statId: 'study', rewardXp: 80, subquests: [{ id: 's1', title: '1강', done: false }, { id: 's2', title: '2강', done: false }] }],
  vault: [{ id: 'v0', title: '기타' }],
  ...extra,
});

// 기기 여러 대가 함께 쓰는 서버. 문서마다 저장 순서(updatedAt)가 있고, 읽은 뒤 바뀐 문서에 저장하면 거절한다.
function createServer(board = savedBoard()) {
  const server = { docs: {}, clock: 0, commits: 0 };
  const stamp = () => String(++server.clock).padStart(12, '0');
  server.write = writes => {
    const now = stamp();
    for (const { ref, data } of writes) {
      server.docs[ref] = Object.fromEntries(Object.entries(structuredClone(data)).map(([key, value]) => [key, value === 'NOW' ? now : value]));
    }
  };
  server.commit = (reads, writes) => {
    if (reads.some(({ ref, version }) => version !== server.docs[ref]?.updatedAt)) throw firebaseError('aborted');
    server.write(writes);
    if (writes.length) server.commits++;
  };
  server.board = (uid = 'alice') => normalizeSeasonBoard(server.docs[`seasonBoards/${uid}`]);
  // 다른 기기가 저장한 것
  server.change = change => server.write([{ ref: BOARD, data: { ...change(server.board()), updatedAt: 'NOW' } }]);
  if (board) server.write([{ ref: BOARD, data: { ...board, updatedAt: 'NOW' } }]);
  return server;
}

async function openDevice(server, { uid = 'alice' } = {}) {
  const device = { online: true, watchers: [], attempts: 0, readError: 'unavailable', auth: { currentUser: { uid } } };
  const snapshotOf = (data, metadata) => ({ exists: () => data !== undefined, data: () => structuredClone(data), metadata });
  // 구독이 보드를 전한다. 인자를 주지 않으면 지금 서버의 보드다.
  device.receive = ({ docs = server.docs, fromCache = false } = {}) => {
    const { ref, next } = device.watchers.at(-1);
    next(snapshotOf(docs[ref], { fromCache, hasPendingWrites: false }));
  };
  device.disconnect = (docs = server.docs) => { device.online = false; device.receive({ docs, fromCache: true }); };
  device.connect = async () => { device.online = true; device.receive(); await settle(); };
  device.fail = code => device.watchers.at(-1).onError(firebaseError(code));

  const runtime = createHookRuntime();
  const { useSeasonBoard } = await importService('src/features/season/useSeasonBoard.js', {
    ...runtime.react,
    db: {},
    auth: device.auth,
    doc: (_db, ...path) => path.join('/'),
    collection: (_db, ...path) => path.join('/'),
    getDocs: async () => ({ docs: [] }),
    serverTimestamp: () => 'NOW',
    onSnapshot: (ref, _options, next, onError) => {
      const watcher = { ref, next, onError, stopped: false };
      device.watchers.push(watcher);
      return () => { watcher.stopped = true; };
    },
    // 실제 SDK처럼 읽은 문서가 바뀌지 않았는지 확인하며 저장하고(쓸 것이 없어도), FirebaseError인 일시 오류만 다시 시도한다.
    runTransaction: async (_db, run) => {
      for (let attempt = 1; ; attempt++) {
        device.attempts++;
        const reads = [], writes = [];
        try {
          const result = await run({
            set: (ref, data) => { writes.push({ ref, data }); },
            get: async ref => {
              await tick();
              await device.stuck;
              if (!device.online) throw firebaseError(device.readError);
              reads.push({ ref, version: server.docs[ref]?.updatedAt });
              return snapshotOf(server.docs[ref], { fromCache: false, hasPendingWrites: false });
            },
          });
          await tick();
          if (!device.online) throw firebaseError('unavailable');
          if (writes.length && device.refuse?.()) throw firebaseError('permission-denied');
          server.commit(reads, writes);
          if (writes.length) {
            const afterCommit = device.afterCommit;
            device.afterCommit = null;
            await afterCommit?.();
          }
          return result;
        } catch (err) {
          if (attempt >= 5 || err.name !== 'FirebaseError' || err.code === 'permission-denied') throw err;
        }
      }
    },
  });
  // 다음 저장은 서버에 들어가지만 응답이 끊긴다. 그 사이 meanwhile이 일어난다.
  device.loseReply = meanwhile => { device.afterCommit = async () => { await meanwhile?.(); throw firebaseError('unavailable'); }; };
  device.use = (user = uid) => {
    device.auth.currentUser = user ? { uid: user } : null;
    return runtime.render(useSeasonBoard, user);
  };
  device.save = (type, values, toClosedSeason) => device.use().updateBoard(seasonEdit(type, values), toClosedSeason);
  device.check = (done = true, subId = 's1') => device.save('setSubquestDone', { questId: 'q1', subId, done });
  device.addVault = title => device.save('addVaultItem', { item: { title } });
  device.close = () => runtime.close();
  device.use();
  return device;
}

async function connectedDevice(server) {
  const device = await openDevice(server);
  device.receive();
  return device;
}

const addVault = title => board => ({ ...board, vault: [...board.vault, { id: title, title }] });
const vault = board => board.vault.map(item => item.title);
const subDone = (board, subId = 's1') => board.activeQuests[0]?.subquests.find(sub => sub.id === subId).done;
const xp = board => board.stats[0]?.xp;
const nextSeason = { title: '봄', startDate: '2027-01-01', endDate: '2027-02-28', focusStatIds: [], compass: {}, vaultQuestIds: [] };
const record = board => ({ number: board.season.number, title: board.season.title });
const closeSeason = device => device.save('closeSeason', { number: 1, next: nextSeason }, record);

// ===== 보드를 받기 전 =====

test('보드를 받기 전 할 일 체크는 기기에 적어 두고, 보드가 오면 정확히 한 번 적용한다', async () => {
  const server = createServer(), device = await openDevice(server);
  await device.check();
  await settle();
  assert.deepEqual([server.commits, device.attempts, disk.size], [0, 0, 1], '보드를 받기 전에 저장했거나 적어 두지 않았다');

  await device.connect();
  assert.deepEqual([server.commits, subDone(server.board()), xp(server.board()), vault(server.board())], [1, true, SUBQUEST_XP, ['기타']]);
  device.receive();
  device.receive();
  await settle();
  assert.deepEqual([server.commits, xp(server.board()), disk.size], [1, SUBQUEST_XP, 0], '스냅샷이 다시 와도 또 적용하지 않는다');
  assert.equal(subDone(device.use().board), true);
  device.close();
});

test('이른 체크는 그 단계가 없는 옛 캐시를 먼저 받아도 지우지 않고, 서버 보드에 적용한다', async () => {
  const server = createServer(), device = await openDevice(server);
  await device.check();
  device.disconnect({ [BOARD]: { ...savedBoard({ activeQuests: [] }), updatedAt: '' } });
  await settle();
  assert.equal(disk.size, 1, '캐시만 보고 처리한 것으로 지웠다');
  await device.connect();
  assert.deepEqual([subDone(server.board()), device.use().problem], [true, null]);
  device.close();
});

test('구독 오류 상태의 체크는 저장하지 않고, 구독을 다시 연결해 보드가 오면 한 번 적용한다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const server = createServer(), device = await connectedDevice(server);
  device.fail('permission-denied');
  await device.check();
  await settle();
  assert.equal(server.commits, 0, '오류 상태에서 저장했다');

  t.mock.timers.tick(30_000);
  assert.equal(device.watchers.length, 2, '구독을 다시 연결하지 않았다');
  assert.equal(device.watchers[0].stopped, true);
  await device.connect();
  assert.deepEqual([server.commits, subDone(server.board()), xp(server.board())], [1, true, SUBQUEST_XP]);
  assert.equal(device.use().error, null);
  device.close();
});

test('캐시에 보드가 없는 채 오프라인이면 없는 계정으로 단정하지 않고, 서버가 답하면 풀린다', async () => {
  const server = createServer(), device = await openDevice(server);
  device.disconnect({});
  await settle();
  assert.equal(device.use().ready, false, '있는지 모르는 보드를 없다고 보면 첫 시즌 폼이 보인다');
  await device.connect();
  assert.deepEqual([device.use().ready, device.use().board.season.title], [true, '겨울']);
  device.close();
});

// ===== 계정 전환·재시작·거절 =====

test('계정이 바뀌면 적어 둔 체크를 새 계정에 적용하지 않고, 원래 계정으로 돌아오면 이어서 한다', async () => {
  const server = createServer(), device = await openDevice(server);
  server.write([{ ref: 'seasonBoards/bob', data: { ...savedBoard(), updatedAt: 'NOW' } }]);
  await device.check();
  device.use('bob');
  await device.connect();
  assert.deepEqual([server.commits, subDone(server.board('bob')), device.use('bob').ready], [0, false, true]);

  device.use('alice');
  await device.connect();
  assert.deepEqual([subDone(server.board()), subDone(server.board('bob'))], [true, false]);
  device.close();
});

test('저장하는 중에 로그아웃해 거절돼도 적어 둔 것이 남아, 다시 로그인하면 저장된다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  device.refuse = () => device.auth.currentUser === null;
  const checked = device.check();
  device.use(null);
  assert.equal(await checked, null);
  await settle();
  assert.deepEqual([server.commits, disk.size], [0, 1]);
  assert.equal(device.use(null).problem, null);
  device.use('alice');
  await device.connect();
  assert.deepEqual([subDone(server.board()), disk.size], [true, 0]);
  device.close();
});

test('적어 둔 채 앱을 껐다 켜도 이어서 저장하고, 읽을 수 없는 기록은 버린다', async () => {
  const server = createServer(), before = await openDevice(server);
  before.disconnect();
  await before.addVault('꺼지기 전');
  await before.check();
  before.close();
  disk.set('planer-season-edit:alice:0', '{깨짐');
  disk.set('planer-season-edit:alice:1', '{"type":"없는 작업","args":{"now":1}}');

  const device = await connectedDevice(server);
  await settle();
  assert.deepEqual([vault(server.board()), subDone(server.board()), disk.size], [['기타', '꺼지기 전'], true, 0]);
  device.close();
});

test('서버가 할 일 체크를 거절하면 되돌리고 알린다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  device.refuse = () => true;
  device.use().postEdit('setSubquestDone', { questId: 'q1', subId: 's1', done: true });
  await settle();
  assert.deepEqual([device.use().problem, subDone(device.use().board), disk.size], ['refused', false, 0]);
  device.use().dismissProblem();
  assert.equal(device.use().problem, null);
  device.close();
});

test('앞 저장만 거절되면 그 변경만 되돌리고 뒤 저장은 남긴다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  let refused = 0;
  device.refuse = () => refused++ === 0;
  const first = device.addVault('거절'), second = device.addVault('남음');
  await assert.rejects(first, /permission-denied/);
  await second;
  assert.deepEqual([vault(server.board()), vault(device.use().board)], [['기타', '남음'], ['기타', '남음']]);
  assert.equal(device.use().error, null, '저장 실패는 불러오기 오류가 아니다');
  device.close();
});

// ===== 여러 기기 =====

test('다른 기기가 바꾼 내용을 아직 못 받은 기기가 저장해도 그 내용이 남는다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  server.change(addVault('PC'));
  await device.check();
  assert.deepEqual([vault(server.board()), subDone(server.board()), vault(device.use().board)], [['기타', 'PC'], true, ['기타', 'PC']]);
  device.close();
});

test('두 기기가 동시에 저장하면 늦은 쪽이 다시 읽어 둘 다 남는다', async () => {
  const server = createServer();
  const pc = await connectedDevice(server), phone = await connectedDevice(server);
  await Promise.all([pc.addVault('PC'), phone.check()]);
  assert.deepEqual([vault(server.board()), subDone(server.board()), server.commits], [['기타', 'PC'], true, 2]);
  assert.ok(pc.attempts + phone.attempts > 2, '충돌이 일어나지 않았다');
  pc.close();
  phone.close();
});

test('바뀐 것이 없으면 쓰지 않고, 고칠 대상이 없어졌으면 null을 돌려준다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  await device.check();
  await device.check();
  assert.deepEqual([server.commits, xp(server.board())], [1, SUBQUEST_XP], '같은 완료를 두 번 세면 안 된다');
  server.change(board => ({ ...board, activeQuests: [], vault: [] }));
  assert.equal(await device.save('renameVaultItem', { itemId: 'v0', title: '새 이름' }), null);
  assert.equal(await device.check(), null);
  assert.equal(server.commits, 1);
  device.close();
});

// ===== 응답이 끊긴 저장 =====

const lostReplies = {
  addVaultItem: [{ item: { title: '내 것' } }, board => vault(board).filter(title => title === '내 것').length, 1],
  addSubquest: [{ questId: 'q1', title: '3강' }, board => board.activeQuests[0].subquests.length, 3],
  addStat: [{ stat: { name: '운동', kind: 'single' }, today: '2026-12-01' }, board => board.stats.length, 2],
  addSkill: [{ statId: 'study', icon: '✨', name: '말하기' }, board => board.skillBook.study.length, 2],
  addMilestone: [{ statId: 'study', skillId: 'sk', title: '1권', difficulty: 2 }, board => board.skillBook.study[0].items.length, 1],
  promoteVaultItem: [{ itemId: 'v0', tier: 'main', today: '2026-12-01' }, board => [board.activeQuests.length, board.vault.length], [2, 1]],
  moveQuestToVault: [{ questId: 'q1' }, board => [board.activeQuests.length, board.vault.length], [0, 3]],
  completeQuest: [{ questId: 'q1', finalLabel: '끝', today: '2026-12-01' }, board => [board.completedQuests.length, xp(board)], [1, 80]],
  rankUp: [{ statId: 'study', fromRank: 1, today: '2026-12-01' }, board => [board.stats[0].rankIdx, xp(board), board.seasonPromotions.length], [2, 60, 1]],
};
for (const [type, [values, read, expected]] of Object.entries(lostReplies)) {
  test(`${type}: 저장된 뒤 응답이 끊긴 사이 다른 기기가 바꿔도 한 번만 적용한다`, async () => {
    const server = createServer(), device = await connectedDevice(server);
    device.loseReply(() => server.change(addVault('다른 기기')));
    assert.ok(await device.save(type, values));
    assert.deepEqual(read(server.board()), expected);
    assert.ok(vault(server.board()).includes('다른 기기'));
    device.close();
  });
}

test('응답이 끊긴 채 오프라인이 되면 옛 화면으로 덮지 않고, 연결되면 확인만 한다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  server.change(addVault('다른 기기'));
  device.loseReply(() => { device.online = false; });
  assert.ok(await device.addVault('내 것'), '기기에 적어 둔 작업은 연결을 기다리지 않는다');
  assert.deepEqual([vault(server.board()), disk.size], [['기타', '다른 기기', '내 것'], 1]);
  server.change(addVault('그 뒤'));
  await device.connect();
  assert.deepEqual([vault(server.board()), server.commits, disk.size], [['기타', '다른 기기', '내 것', '그 뒤'], 1, 0]);
  device.close();
});

test('서버가 답하지 않으면 5초 뒤 화면을 풀어 주고, 늦게 온 답으로 또 저장하지 않는다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const server = createServer(), device = await connectedDevice(server);
  let answer;
  device.stuck = new Promise(resolve => { answer = resolve; });
  let done = false;
  const saving = device.addVault('느림').then(() => { done = true; });
  await settle();
  assert.equal(done, false);
  t.mock.timers.tick(5_000);
  await saving;
  assert.deepEqual([server.commits, disk.size, vault(device.use().board)], [0, 1, ['기타', '느림']]);
  answer();
  await settle();
  assert.deepEqual([vault(server.board()), server.commits, disk.size], [['기타', '느림'], 1, 0]);
  device.close();
});

test('놓아준 뒤 대상이 없어진 것을 알게 되면 알린다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  device.disconnect();
  assert.ok(await device.save('renameVaultItem', { itemId: 'v0', title: '새 이름' }));
  server.change(board => ({ ...board, vault: [] }));
  await device.connect();
  assert.deepEqual([device.use().problem, vault(device.use().board)], ['gone', []]);
  device.close();
});

test('일시 오류는 종류가 달라도 적어 두고 다시 시도하며, 권한 오류는 바로 알린다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const code of ['cancelled', 'resource-exhausted', 'deadline-exceeded', 'unauthenticated', 'auth/network-request-failed']) {
    const server = createServer(), device = await connectedDevice(server);
    device.online = false;
    device.readError = code;
    assert.ok(await device.check(), code);
    assert.deepEqual([device.attempts, disk.size], [1, 1], code);
    device.online = true;
    t.mock.timers.tick(5_000);
    await settle();
    assert.deepEqual([subDone(server.board()), disk.size], [true, 0], code);
    device.close();
  }
  const device = await connectedDevice(createServer());
  device.online = false;
  device.readError = 'permission-denied';
  await assert.rejects(device.check(), /permission-denied/);
  assert.deepEqual([disk.size, subDone(device.use().board)], [0, false]);
  device.close();
});

// ===== 오프라인 편집 =====

test('오프라인 편집: 바로 보이고 기기에 남으며, 연결되면 다른 기기의 변경 위에 순서대로 적용한다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  device.disconnect();
  await device.check();
  await device.check(true, 's2');
  await device.addVault('오프라인');
  assert.deepEqual([subDone(device.use().board, 's2'), vault(device.use().board), disk.size, device.attempts], [true, ['기타', '오프라인'], 3, 0]);
  server.change(addVault('PC'));
  await device.connect();
  assert.deepEqual([subDone(server.board()), subDone(server.board(), 's2'), xp(server.board())], [true, true, SUBQUEST_XP * 2]);
  assert.deepEqual(vault(server.board()), ['기타', 'PC', '오프라인']);
  device.close();
});

test('체크를 저장한 직후 구독이 따라오기 전에 끊겨도, 해제가 서버까지 간다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  const beforeCheck = structuredClone(server.docs);
  await device.check(true);
  device.disconnect(beforeCheck);
  assert.equal(subDone(device.use().board), true, '저장한 체크가 옛 캐시로 되돌아갔다');
  await device.check(false);
  assert.equal(subDone(device.use().board), false);
  await device.connect();
  assert.deepEqual([subDone(server.board()), subDone(device.use().board)], [false, false]);
  device.close();
});

test('기기에 적을 수 없으면 서버에 저장될 때까지 저장됐다고 하지 않는다', async () => {
  globalThis.localStorage = { get length() { throw new Error('차단됨'); }, setItem() { throw new Error('차단됨'); } };
  const server = createServer(), device = await connectedDevice(server);
  device.disconnect();
  let done = false;
  const saving = device.check().then(() => { done = true; });
  await settle();
  assert.equal(done, false);
  await device.connect();
  await saving;
  assert.equal(subDone(server.board()), true);
  device.close();
});

// ===== 화면 순서 =====

test('빠르게 이어서 바꾸면 모두 남고, 앞 저장의 늦은 스냅샷이 화면을 되돌리지 않는다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  const first = device.addVault('a'), second = device.addVault('b');
  assert.deepEqual(vault(device.use().board), ['기타', 'a', 'b'], '저장을 기다리지 않고 화면에 먼저 보인다');
  await first;
  device.receive();
  assert.deepEqual(vault(device.use().board), ['기타', 'a', 'b'], '저장 중인 변경이 화면에서 사라졌다');
  await second;
  assert.deepEqual([vault(server.board()), vault(device.use().board)], [['기타', 'a', 'b'], ['기타', 'a', 'b']]);
  device.close();
});

test('저장 전후로 도착한 스냅샷은 순서대로만 받아들인다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  server.change(addVault('먼저'));
  const beforeMine = structuredClone(server.docs);
  // 내 저장이 읽고 있는 보드가 저장 도중에 구독으로도 도착한다.
  const saving = device.addVault('내 것');
  device.receive({ docs: beforeMine });
  await saving;
  assert.deepEqual(vault(device.use().board), ['기타', '먼저', '내 것']);
  device.receive({ docs: beforeMine });
  assert.deepEqual(vault(device.use().board), ['기타', '먼저', '내 것'], '늦게 온 옛 보드가 저장한 것을 지웠다');

  // 내 저장이 들어간 뒤, 그 응답보다 다른 기기의 변경이 먼저 도착한다.
  device.afterCommit = () => { server.change(addVault('나중')); device.receive(); };
  await device.check();
  assert.deepEqual([vault(device.use().board), subDone(device.use().board)], [['기타', '먼저', '내 것', '나중'], true]);
  device.close();
});

// ===== 첫 시즌·시즌 마무리·시즌 설정 =====

const firstSeason = { title: '내 시즌', startDate: '2026-12-01', endDate: '2027-01-31', focusStatIds: [], compass: {}, starterStats: true };

test('첫 시즌: 예전에 "없음"을 확인한 기기가 오프라인이면 만들지 않고, 그 사이 다른 기기가 만든 시즌을 덮지 않는다', async () => {
  const server = createServer(null), device = await connectedDevice(server);
  assert.deepEqual([device.use().ready, device.use().board.season], [true, null]);
  device.disconnect({});
  server.change(() => savedBoard());
  await assert.rejects(device.save('startFirstSeason', firstSeason), { code: 'season-board-offline' });
  assert.deepEqual([device.use().board.season, disk.size], [null, 0], '확인하지 않은 시즌을 보여 주거나 적어 두면 안 된다');

  // 연결됐지만 새 보드를 받기 전에 다시 눌러도 덮지 않는다.
  device.online = true;
  device.receive({ docs: {} });
  assert.equal(await device.save('startFirstSeason', firstSeason), null);
  assert.deepEqual([server.board().season.title, server.board().activeQuests.length, server.commits], ['겨울', 1, 0]);
  assert.equal(device.use().board.season.title, '겨울');
  device.close();
});

test('첫 시즌: 연결돼 있으면 만들고, 만든 뒤 오는 스냅샷도 이어서 받는다', async () => {
  const server = createServer(null), device = await connectedDevice(server);
  device.loseReply();
  assert.equal((await device.save('startFirstSeason', firstSeason)).season.title, '내 시즌');
  assert.deepEqual([server.board().stats.length, server.commits], [4, 1]);
  server.change(addVault('다른 기기'));
  device.receive();
  assert.deepEqual(vault(device.use().board), ['다른 기기']);
  device.close();
});

test('시즌 마무리: 오프라인이면 하지 않고 나중에도 보내지 않는다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  device.disconnect();
  await assert.rejects(closeSeason(device), { code: 'season-board-offline' });
  await device.connect();
  assert.deepEqual([server.board().season.number, server.commits], [1, 0]);

  // 연결된 줄 알았는데 읽기부터 안 되는 경우
  device.online = false;
  await assert.rejects(closeSeason(device), { code: 'season-board-offline' });
  assert.equal(device.use().problem, null);
  device.close();
});

test('시즌 마무리: 다른 기기가 먼저 마무리했으면 새 시즌과 지난 결산을 건드리지 않고 null을 돌려준다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  const history = { number: 1, title: '먼저 남긴 결산' };
  server.change(board => ({ ...board, season: { ...board.season, number: 2, title: '다른 봄' }, completedQuests: [{ id: 'new', title: '새 완료' }] }));
  server.docs[`${BOARD}/history/1`] = history;
  assert.equal(await closeSeason(device), null);
  assert.deepEqual([server.board().season.title, server.board().completedQuests.length, server.docs[`${BOARD}/history/1`]], ['다른 봄', 1, history]);
  device.close();
});

test('시즌 마무리: 보드와 결산을 함께 저장하고, 이미 있는 결산은 덮지 않는다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  assert.equal((await closeSeason(device)).season.number, 2);
  assert.equal(server.docs[`${BOARD}/history/1`].title, '겨울');
  device.close();

  const again = createServer(), other = await connectedDevice(again);
  again.docs[`${BOARD}/history/1`] = { number: 1, title: '먼저 남긴 결산' };
  await closeSeason(other);
  assert.deepEqual([again.board().season.title, again.docs[`${BOARD}/history/1`].title], ['봄', '먼저 남긴 결산']);
  other.close();
});

test('시즌 마무리: 응답이 끊기면 저장됐다고도 실패했다고도 하지 않고, 연결되면 확인해 한 번만 끝낸다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  device.loseReply(() => { device.online = false; });
  let result = '대기';
  const closing = closeSeason(device).then(board => { result = board; });
  await settle();
  assert.deepEqual([result, device.use().problem], ['대기', 'unsure']);
  server.change(addVault('다른 기기'));
  await device.connect();
  await closing;
  assert.deepEqual([result.season.number, server.board().season.number, server.commits, device.use().problem], [2, 2, 1, null]);
  assert.deepEqual(vault(server.board()), ['기타', '다른 기기']);
  device.close();
});

test('시즌 설정: 창을 연 시즌이 이미 끝났으면 새 시즌에 옛 설정을 넣지 않는다', async () => {
  const server = createServer(), device = await connectedDevice(server);
  server.change(board => ({ ...board, season: { ...board.season, number: 2, title: '다른 봄' } }));
  assert.equal(await device.save('updateSeason', { ...firstSeason, number: 1, title: '고친 겨울' }), null);
  assert.equal(server.board().season.title, '다른 봄');
  device.close();
});
