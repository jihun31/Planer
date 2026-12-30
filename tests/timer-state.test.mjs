// 타이머 기록 하나의 상태·기기 사본·처리권(timerSaves). 창마다 모듈을 새로 불러와 두 창과 다시 켠 앱을 흉내 낸다. Web Locks는 Node 것을 쓴다.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as firestore from 'firebase/firestore';
import { deleteApp, initializeApp } from 'firebase/app';
import { setTimeout as pause } from 'node:timers/promises';
import { importWithFakes } from './helpers/fake-modules.mjs';
import { timerSegments } from '../src/features/planner/scheduleTime.mjs';

const UID = 'alice', MINUTE = 60000;
const metadata = { activityId: 'math', activityName: '수학' };
const locks = globalThis.navigator.locks;
let nextStart = new Date(2026, 9, 12, 4, 30).getTime();

let stored, failWrites, failReads;
const storage = new Proxy({
  getItem: key => { if (failReads) throw Error('storage unavailable'); return stored.get(key) ?? null; },
  setItem: (key, value) => { if (failWrites) throw Error('quota'); stored.set(key, value); },
  removeItem: key => { stored.delete(key); },
}, { ownKeys: () => [...stored.keys()], getOwnPropertyDescriptor: (_target, key) => (stored.has(key) ? { configurable: true, enumerable: true, value: stored.get(key) } : undefined) });
const settled = () => pause(60);
const keyOf = data => `planer:timer:v1:${UID}:${data.control ? 'control' : 'planner'}:${data.startTs}`;
const seed = data => stored.set(keyOf(data), JSON.stringify({ seenTs: data.startTs + 60 * MINUTE, ...data }));
const kept = data => JSON.parse(stored.get(keyOf(data)) ?? 'null');
// 04:30~05:30이라 05:00에서 두 조각으로 나뉜다. 테스트마다 다른 날이라 잠금이 겹치지 않는다.
function newRecord() {
  nextStart += 24 * 60 * MINUTE;
  return { startTs: nextStart, control: false, metadata, segments: timerSegments(nextStart, nextStart + 60 * MINUTE) };
}

beforeEach(() => {
  stored = new Map(); failWrites = false; failReads = false;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false, locks }, configurable: true });
});

// 창 하나. records: 서버·캐시에 있는 기록을 흉내 내는 timerRecords.
async function openTab({ find = async () => null, save = async () => {}, sent = async () => {}, fakes } = {}) {
  const reports = [], watches = [];
  globalThis.window = { electronAPI: { setTimerRunning: (...state) => reports.push(state) }, addEventListener() {}, removeEventListener() {} };
  const tab = await importWithFakes('src/features/planner/timerSaves.js', {
    react: { useSyncExternalStore: (_subscribe, read) => read() },
    ...(fakes ?? { '/timerRecords': { findTimerRecord: find, saveTimerRecord: save, previewTimerRecord: async (_uid, data) => data, watchOverlaps: () => () => {}, pendingWritesSettled: sent, watchTimerRecord: (_uid, _timer, onState, onError) => {
      const watch = { onState, onError, stopped: false }; watches.push(watch); return () => { watch.stopped = true; };
    } } }),
  });
  const items = () => tab.useTimerSaves();
  return { ...tab, reports, watches, items, close: tab.openTimerSaves(UID),
    // 이 창이 처리하는 기록의 상태(다른 창이 쥐고 있어 기다리는 것은 뺀다)
    statuses: () => items().filter(item => item.lock.owned).map(item => item.status), guard: () => reports.at(-1) ?? [false, false] };
}

test('1. 다시 켠 뒤 찾은 기록도 조회·대기 중에는 설치 종료를, 거절되면 창 닫기를 막는다', async () => {
  const data = newRecord(); seed(data);
  let answer;
  const tab = await openTab({ find: () => new Promise(resolve => { answer = resolve; }) });
  assert.deepEqual(tab.guard(), [false, true], '첫 조회가 끝나기 전에 설치 종료를 허락했다');
  await settled(); answer('queued'); await settled();
  assert.deepEqual([tab.statuses(), tab.guard()], [['queued'], [false, true]]);
  tab.watches[0].onState(null); await settled();
  assert.deepEqual([tab.statuses(), tab.guard()], [['rejected'], [true, false]]);
  assert.ok(kept(data), '거절된 기록의 사본을 지웠다');
  tab.discardTimerSave(tab.items()[0]);
  assert.deepEqual([tab.statuses(), tab.guard(), kept(data)], [[], [false, false], null]);
  tab.close();
});

test('1. 저장을 시작한 순간부터(휴식·복구 창 포함) 보호하고, 서버가 받으면 푼다', async () => {
  const data = { ...newRecord(), control: true };
  const tab = await openTab();
  let done;
  const sending = tab.sendTimerRecord(UID, data, () => new Promise(resolve => { done = resolve; }));
  assert.deepEqual([tab.guard(), kept(data).segments], [[true, false], data.segments]);
  await settled(); done();
  assert.equal(await sending, 'saved');
  assert.deepEqual([tab.guard(), kept(data)], [[false, false], null]);
  tab.close();
});

test('2. 기기 사본을 쓰지 못하면 기기에 저장했다고 하지 않고 서버가 받을 때까지 보호한다', async () => {
  const data = newRecord();
  const tab = await openTab();
  failWrites = true;
  let done, result = null;
  tab.sendTimerRecord(UID, data, (_data, { onQueued }) => { onQueued(); return new Promise(resolve => { done = resolve; }); }).then(value => { result = value; });
  await pause(100);
  assert.deepEqual([result, tab.guard()], [null, [true, false]]);
  assert.equal(tab.items()[0].kept, false, '화면이 저장 공간 문제를 알릴 수 없다');
  done(); await settled();
  assert.deepEqual([result, tab.guard()], ['saved', [false, false]]);
  tab.close();
});

test('2. 저장소를 읽지 못하면 사본을 지우지 않고, 깨진 값만 지운다', async () => {
  const data = newRecord(), broken = `planer:timer:v1:${UID}:planner:1`;
  seed(data); stored.set(broken, '{broken');
  failReads = true;
  (await openTab()).close();
  assert.ok(stored.has(keyOf(data)) && stored.has(broken), '읽기 실패로 사본을 지웠다');
  failReads = false;
  const tab = await openTab(); await settled();
  assert.deepEqual([stored.has(broken), tab.statuses()], [false, ['rejected']]);
  tab.close();
});

test('3. 확인하지 못한 것은 거절과 구분하고, 다시 확인하면 이어서 지켜본다', async () => {
  const data = newRecord(); seed(data);
  let state = 'queued', sends = 0;
  const tab = await openTab({ save: async () => { sends += 1; }, find: async () => { if (state === 'error') throw Error('unavailable'); return state; } });
  await settled();
  tab.watches[0].onError(Error('permission-denied')); await settled();
  assert.deepEqual([tab.statuses(), tab.guard(), tab.watches[0].stopped], [['unverified'], [false, true], true]);
  state = 'error'; tab.recheckTimerSave(tab.items()[0]); await settled();
  assert.deepEqual([tab.statuses(), Boolean(kept(data)), sends], [['unverified'], true, 0]);
  state = 'queued'; tab.recheckTimerSave(tab.items()[0]); await settled();
  assert.deepEqual(tab.statuses(), ['queued']);
  tab.watches[1].onState('synced'); await settled();
  assert.deepEqual([tab.statuses(), kept(data), sends], [[], null, 0]);
  tab.close();
});

test('3. 이 기기의 캐시에 없으면 서버에 물어본 뒤에만 거절로 본다', async () => {
  for (const [server, expected] of [['synced', []], [null, ['rejected']], ['offline', ['unverified']]]) {
    const data = newRecord(); seed(data);
    const tab = await openTab({ find: async (_uid, _timer, options) => {
      if (!options?.server) return null;
      if (server === 'offline') throw Error('unavailable');
      return server;
    } });
    await settled();
    assert.deepEqual([tab.statuses(), Boolean(kept(data))], [expected, expected.length > 0], `서버: ${server}`);
    tab.close(); stored.clear();
  }
});

test('4. 나뉜 기록의 조각을 지워도 다른 조각의 사본은 남고, 지운 조각은 되살리지 않는다', async () => {
  const data = newRecord(); seed(data);
  const sent = [];
  const tab = await openTab({ find: async () => 'queued', save: async (_uid, value) => { sent.push(value.segments); } });
  await settled();
  tab.forgetDeletedRecord(UID, `${UID}_timer_${data.startTs}_0`);
  assert.deepEqual(kept(data)?.segments, [null, data.segments[1]]);
  tab.watches[0].onState(null); await settled();
  assert.deepEqual(tab.statuses(), ['rejected'], '지우지 않은 조각의 거절을 알리지 않았다');
  await tab.retryTimerSave(tab.items()[0]);
  assert.deepEqual([sent, tab.statuses(), kept(data)], [[[null, data.segments[1]]], [], null]);
  tab.close();
});

test('4. 기록을 모두 지우면 거절로 알리지 않는다(다른 창에서 지운 것도)', async () => {
  const data = newRecord(); seed(data);
  const tab = await openTab({ find: async () => 'queued' }); await settled();
  for (const index of [0, 1]) tab.forgetDeletedRecord(UID, `${UID}_timer_${data.startTs}_${index}`);
  tab.watches[0].onState(null); await settled();
  assert.deepEqual([tab.statuses(), kept(data), tab.guard()], [[], null, [false, false]]);
  tab.close();

  const other = newRecord(); seed(other);
  const a = await openTab({ find: async () => 'queued' }), b = await openTab(); await settled();
  for (const index of [0, 1]) b.forgetDeletedRecord(UID, `${UID}_timer_${other.startTs}_${index}`);
  a.watches[0].onState(null); await settled();
  assert.deepEqual([a.statuses(), b.statuses()], [[], []]);
  a.close(); b.close();
});

test('5. 상태가 바뀌어도 한 창만 처리하고, 처리하던 창이 버리면 다른 창에 남지 않는다', async () => {
  const data = newRecord(); seed(data);
  let sends = 0;
  const find = async () => 'queued', save = async () => { sends += 1; };
  const a = await openTab({ find, save }); await settled();
  const b = await openTab({ find: async () => null, save }); await settled();
  a.watches[0].onState(null); await settled();
  assert.deepEqual([a.statuses(), b.statuses()], [['rejected'], []], '두 창이 모두 처리권을 가졌다');
  // 잠금을 기다리는 창은 버리지도 다시 저장하지도 못한다.
  b.discardTimerSave(b.items()[0]); await b.retryTimerSave(b.items()[0]);
  assert.deepEqual([Boolean(kept(data)), sends], [true, 0]);
  a.discardTimerSave(a.items()[0]); await settled();
  assert.deepEqual([a.items().length, b.items().length, kept(data)], [0, 0, null]);
  a.close(); b.close();
});

test('5. 처리하던 창이 꺼지면 다른 창이 이어받고, 사본이 사라진 기록은 다시 저장하지 않는다', async () => {
  const data = newRecord(); seed(data);
  let sends = 0;
  const save = async () => { sends += 1; };
  const a = await openTab({ save }), b = await openTab({ save }); await settled();
  a.close(); await settled();
  assert.deepEqual(b.statuses(), ['rejected']);
  const item = b.items()[0];
  stored.clear();
  await b.retryTimerSave(item);
  assert.deepEqual([sends, b.items().length], [0, 0]);
  b.close();
});

test('3. 다른 창이 저장하는 기록은 다시 보내지 않고, 그 창의 사본도 덮지 않는다', async () => {
  const data = { ...newRecord(), control: true }, longer = { ...data, segments: timerSegments(data.startTs, data.startTs + 70 * MINUTE) };
  let sends = 0, done;
  const a = await openTab(), b = await openTab();
  const save = (_data, { onQueued }) => { sends += 1; onQueued(); return new Promise(resolve => { done = resolve; }); };
  await a.sendTimerRecord(UID, data, save);
  assert.equal(await b.sendTimerRecord(UID, longer, save), 'elsewhere');
  assert.deepEqual([sends, a.statuses(), b.statuses(), kept(data).segments], [1, ['queued'], [], data.segments]);
  // 같은 창에서 다시 불러도 보내는 중이면 한 번만 보낸다.
  assert.deepEqual([await a.sendTimerRecord(UID, longer, save), sends], ['queued', 1]);
  done(); await settled();
  assert.deepEqual([a.items().length, b.items().length, kept(data)], [0, 0, null]);
  a.close(); b.close();
});

test('3. 이전 저장의 늦은 승인이 새로 보내는 저장을 끝내지 않는다', async () => {
  const data = newRecord(), dones = [];
  const save = (_data, { onQueued }) => { onQueued(); return new Promise((resolve, reject) => { dones.push({ resolve, reject }); }); };
  const tab = await openTab();
  await tab.sendTimerRecord(UID, data, save);
  tab.close();
  // 다시 들어온 뒤 거절로 확인돼 다시 저장하는 중에 이전 저장의 답이 왔다.
  tab.openTimerSaves(UID); await settled();
  assert.deepEqual(tab.statuses(), ['rejected']);
  await tab.sendTimerRecord(UID, data, save);
  dones[0].resolve(); await settled();
  assert.deepEqual([tab.statuses(), Boolean(kept(data)), tab.guard()], [['queued'], true, [false, true]]);
  dones[1].reject(Error('permission-denied')); await settled();
  assert.deepEqual(tab.statuses(), ['rejected']);
  tab.close();
});

test('4. 바로 거절된 뒤 정지한 화면에서 다시 저장해도 그사이 지운 조각을 되살리지 않는다', async () => {
  const data = newRecord(), sent = [];
  const tab = await openTab();
  let reject;
  const stopping = tab.sendTimerRecord(UID, data, () => new Promise((_resolve, fail) => { reject = fail; }));
  await settled();
  tab.forgetDeletedRecord(UID, `${UID}_timer_${data.startTs}_0`);
  reject(Error('permission-denied'));
  await assert.rejects(stopping);
  await tab.sendTimerRecord(UID, data, async value => { sent.push(value.segments); });
  assert.deepEqual([sent, tab.items().length], [[[null, data.segments[1]]], 0]);
  tab.close();
});

test('5. 확인하지 못한 기록을 버려도 보내는 중인 쓰기가 남아 있으면 결과가 나올 때까지 설치 종료를 막는다', async () => {
  const data = newRecord(); seed(data);
  let state = 'queued', settle;
  const tab = await openTab({ find: async () => state, sent: () => new Promise(resolve => { settle = resolve; }) });
  await settled();
  tab.watches[0].onError(Error('permission-denied')); await settled();
  tab.discardTimerSave(tab.items()[0]); await settled();
  assert.deepEqual([tab.items().map(item => [item.status, item.alert]), tab.guard()], [[['queued', false]], [false, true]]);
  settle(); await settled();
  assert.deepEqual([tab.items().length, kept(data), tab.guard()], [0, null, [false, false]]);
  tab.close();

  // 보내는 중인 쓰기가 없으면 바로 버린다.
  const other = newRecord(); seed(other); state = null;
  const next = await openTab({ find: async (_uid, _timer, options) => { if (options?.server) throw Error('unavailable'); return state; } }); await settled();
  assert.deepEqual(next.statuses(), ['unverified']);
  next.discardTimerSave(next.items()[0]); await settled();
  assert.deepEqual([next.items().length, kept(other)], [0, null]);
  next.close();
});

test('6. 서버 조회가 끝나지 않으면 기한 뒤에 알리고, 확인 중에도 다시 확인할 수 있다', async t => {
  const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };
  const data = newRecord(); seed(data);
  let asked = 0, answer = () => new Promise(() => {});
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tab = await openTab({ find: async (_uid, _timer, options) => { if (!options?.server) return null; asked += 1; return answer(); } });
  await flush();
  assert.deepEqual([tab.statuses(), asked], [['checking'], 1]);
  t.mock.timers.tick(10000); await flush();
  assert.deepEqual([tab.statuses(), tab.items()[0].alert, tab.guard()], [['unverified'], true, [false, true]]);
  tab.recheckTimerSave(tab.items()[0]); await flush();
  answer = async () => 'synced';
  tab.recheckTimerSave(tab.items()[0]); await flush();
  assert.deepEqual([asked, tab.items().length, kept(data)], [3, 0, null]);
  tab.close();
});

test('6. 기기 캐시 확인이 한 번 실패해도 다시 읽어 저장 중에서 풀린다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let reads = 0, queued = false;
  const { commitTimer } = await importWithFakes('src/features/planner/timerCommit.js', { 'firebase/firestore': {
    getDocFromCache: async () => { reads += 1; if (reads === 1) throw Error('unavailable'); return { metadata: { hasPendingWrites: true } }; },
  } });
  void commitTimer({ commit: () => new Promise(() => {}) }, 'ref', () => { queued = true; });
  await new Promise(resolve => setImmediate(resolve)); t.mock.timers.tick(5000); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([reads, queued], [2, true]);
});

test('켜 둔 타이머: 화면이 사라지면 묻고, 이어서 켜면 같은 잠금으로 잇는다', async () => {
  const data = newRecord(); delete data.segments;
  const tab = await openTab();
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
  const stop = tab.startTimerRun(UID, data); await settled();
  assert.deepEqual([tab.statuses(), kept(data).startTs], [['running'], data.startTs]);
  stop();
  assert.deepEqual([tab.statuses(), tab.guard()], [['asking'], [false, false]]);
  const again = tab.startTimerRun(UID, data);
  assert.deepEqual(tab.statuses(), ['running']);
  await tab.sendTimerRecord(UID, { ...data, segments: timerSegments(data.startTs, data.startTs + 5 * MINUTE) }, async () => {});
  again();
  assert.deepEqual([tab.items().length, kept(data)], [0, null]);
  tab.close();
});

test('9. 범위를 벗어난 값 하나가 다른 복구를 막지 않고, 시작 시각이 멀쩡하면 물어본다', async () => {
  const data = newRecord(), good = newRecord();
  delete data.segments;
  seed({ ...data, seenTs: Number.MAX_SAFE_INTEGER });
  seed({ ...good, segments: [{ date: '2026-10-14', startMin: 0, endMin: 9e15 }] });
  stored.set(`planer:timer:v1:${UID}:planner:${Number.MAX_SAFE_INTEGER}`, JSON.stringify({ ...data, startTs: Number.MAX_SAFE_INTEGER, seenTs: 1 }));
  const tab = await openTab(); await settled();
  assert.deepEqual(tab.items().map(item => [item.status, item.data.startTs, item.data.seenTs, item.data.segments]),
    [['asking', data.startTs, data.startTs, undefined], ['asking', good.startTs, good.startTs + 60 * MINUTE, undefined]]);
  assert.equal(stored.size, 2);
  tab.close();
});

test('실제 Firestore: 나뉜 기록을 오프라인에서 저장하고 조각을 지워도 남은 조각을 같은 문서로 지켜본다', async () => {
  const app = initializeApp({ projectId: 'demo-planer-offline' }, 'timer-state');
  const db = firestore.getFirestore(app);
  await firestore.disableNetwork(db);
  try {
    const records = await importWithFakes('src/features/planner/timerRecords.js', { '/firebase/config': { db } });
    const tab = await openTab({ fakes: { '/firebase/config': { db } } });
    const data = newRecord();
    // 첫 조각은 이미 기록한 시간과 모두 겹친다: 문서 번호는 그대로 1이다.
    firestore.setDoc(firestore.doc(db, 'scheduleBlocks', 'manual'), { uid: UID, kind: 'study', ...data.segments[0] }).catch(() => {});
    assert.equal(await tab.sendTimerRecord(UID, data, (value, options) => records.saveTimerRecord(UID, value, options)), 'queued');
    const ids = async () => (await firestore.getDocsFromCache(firestore.collection(db, 'scheduleBlocks'))).docs.map(item => item.id).sort();
    assert.deepEqual(await ids(), [`${UID}_timer_${data.startTs}_1`, 'manual']);
    assert.deepEqual(kept(data).segments, [null, data.segments[1]]);
    await assert.rejects(records.findTimerRecord(UID, data, { server: true }));
    tab.close();
    // 다시 켠 앱: 캐시에서 찾아 지켜보고, 지우면 조용히 끝난다.
    const again = await openTab({ fakes: { '/firebase/config': { db } } }); await pause(100);
    assert.deepEqual(again.statuses(), ['queued']);
    again.forgetDeletedRecord(UID, `${UID}_timer_${data.startTs}_1`);
    firestore.deleteDoc(firestore.doc(db, 'scheduleBlocks', `${UID}_timer_${data.startTs}_1`)).catch(() => {});
    await pause(100);
    // 겹친 기록도 아직 보내는 중이라 뺐던 시간을 지켜보고, 그 기록까지 지우면 끝난다.
    assert.deepEqual([again.statuses(), kept(data).taken.map(({ id }) => id)], [['queued'], ['manual']]);
    again.forgetDeletedRecord(UID, 'manual');
    assert.deepEqual([again.items().length, kept(data)], [0, null]);
    again.close();
  } finally { await deleteApp(app); }
});
