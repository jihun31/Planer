import test from 'node:test';
import assert from 'node:assert/strict';
import * as firestore from 'firebase/firestore';
import { deleteApp, initializeApp } from 'firebase/app';
import { importService, importWithFakes } from './helpers/fake-modules.mjs';

const DATA = { startTs: 1_790_000_000_000, control: false, segments: [{ date: '2026-10-12', startMin: 120, endMin: 180 }], metadata: { activityId: 'a', activityName: '강의' } };

// timerSaves를 가짜 React로 불러온다. held: PC 앱에 알리는 상태(timer:running 값).
async function loadSaves() {
  const reports = [];
  globalThis.window = { electronAPI: { setTimerRunning: (running, unsynced) => reports.push([running, unsynced]) }, addEventListener() {}, removeEventListener() {} };
  const stored = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key),
  } });
  const module = await importWithFakes('src/features/planner/timerSaves.js', { react: { useSyncExternalStore: (_subscribe, read) => read() }, '/firebase/config': { db: {} } });
  return { ...module, reports, list: () => module.useTimerSaves().map(({ uid, status }) => [uid, status]) };
}
const setOnline = value => Object.defineProperty(globalThis, 'navigator', { value: { onLine: value }, configurable: true });
const flush = () => new Promise(resolve => setImmediate(resolve));

test('오프라인이면 기기에 보관된 것을 확인하자마자 풀어 주고, 서버가 받으면 목록에서 뺀다', async () => {
  setOnline(false);
  const { sendTimerRecord, reports, list } = await loadSaves();
  let send;
  assert.equal(await sendTimerRecord('alice', DATA, (_data, { onQueued }) => { onQueued(); return new Promise(resolve => { send = resolve; }); }), 'queued');
  assert.deepEqual(list(), [['alice', 'queued']]);
  assert.deepEqual(reports.at(-1), [false, true], '창 닫기는 막지 않고 설치 종료만 전송을 기다려야 한다');
  send(); await flush();
  assert.deepEqual(list(), []);
  assert.deepEqual(reports.at(-1), [false, false]);
});

test('온라인이면 서버 응답을 몇 초 기다리고, 그 안에 온 거절은 예외로 알린다', async t => {
  setOnline(true);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { sendTimerRecord, list } = await loadSaves();
  await assert.rejects(sendTimerRecord('alice', DATA, async (_data, { onQueued }) => { onQueued(); throw Error('permission-denied'); }), /permission-denied/);
  assert.equal(await sendTimerRecord('alice', DATA, async () => {}), 'saved');
  let result = null;
  sendTimerRecord('alice', DATA, (_data, { onQueued }) => { onQueued(); return new Promise(() => {}); }).then(value => { result = value; });
  await flush(); t.mock.timers.tick(3999); await flush();
  assert.equal(result, null, '응답을 기다리는 시간보다 먼저 풀렸다');
  t.mock.timers.tick(1); await flush();
  assert.equal(result, 'queued');
  assert.deepEqual(list(), [['alice', 'queued']]);
});

test('늦게 온 거절은 남아 있다가 다시 저장하면 없어지고, 계정이 바뀌면 이전 계정 몫을 놓는다', async () => {
  setOnline(false);
  const { sendTimerRecord, useTimerSaves, openTimerSaves, reports, list } = await loadSaves();
  const rejects = [], closeAlice = openTimerSaves('alice');
  const save = (_data, { onQueued }) => { onQueued(); return new Promise((_resolve, reject) => rejects.push(reject)); };
  await sendTimerRecord('alice', DATA, save);
  rejects[0](Error('permission-denied')); await flush();
  assert.deepEqual(list(), [['alice', 'rejected']]);
  assert.deepEqual(reports.at(-1), [true, false], '저장되지 않은 기록이 있으면 창을 닫을 때 물어야 한다');
  const { seenTs, ...saved } = useTimerSaves()[0].data;
  assert.deepEqual([JSON.parse(JSON.stringify(saved)), Number.isFinite(seenTs)], [DATA, true]);
  await sendTimerRecord('alice', DATA, async () => {});
  assert.deepEqual(list(), []);
  assert.deepEqual(reports.at(-1), [false, false]);

  await sendTimerRecord('alice', DATA, save);
  await sendTimerRecord('bob', DATA, save);
  closeAlice();
  assert.deepEqual(list(), [['bob', 'queued']]);
  // 계정이 바뀐 뒤에 기다리기를 끝낸 저장은 새 계정의 앱 종료를 막지 않는다.
  assert.equal(await sendTimerRecord('alice', { ...DATA, startTs: DATA.startTs + 1 }, save), 'queued');
  assert.deepEqual(list(), [['bob', 'queued']]);
  rejects[1](Error('permission-denied')); await flush();
  assert.deepEqual(list(), [['bob', 'queued']], '이전 계정의 거절이 새 계정 목록에 들어갔다');
});

test('실제 Firestore: 네트워크가 끊겨 있으면 저장은 끝나지 않지만 기기에 보관된 뒤 onQueued를 부른다', async () => {
  const app = initializeApp({ projectId: 'demo-planer-offline' }, 'timer-offline');
  const db = firestore.getFirestore(app);
  await firestore.disableNetwork(db);
  try {
    for (const [file, name, id] of [['plannerService', 'saveTimer', 'alice_timer_'], ['controlService', 'saveControlTimer', 'control_alice_timer_']]) {
      const { [name]: save } = await importWithFakes(`src/features/planner/${file}.js`, { '/firebase/config': { db } });
      let settled = false, queuedDoc = null;
      const queued = new Promise(resolve => {
        save('alice', { ...DATA, metadata: { activityId: 'a' } }, { onQueued: resolve }).then(() => { settled = true; }, () => { settled = true; });
      });
      await queued;
      queuedDoc = await firestore.getDocFromCache(firestore.doc(db, 'scheduleBlocks', `${id}${DATA.startTs}_0`));
      assert.equal(queuedDoc.data().endMin, 180);
      assert.equal(queuedDoc.metadata.hasPendingWrites, true);
      assert.equal(settled, false);
    }
  } finally { await deleteApp(app); }
});

test('실제 Firestore: 보내지 못한 기록을 다시 켠 뒤에도 찾고, 계정·종류가 다른 타이머와 섞지 않는다', async () => {
  const app = initializeApp({ projectId: 'demo-planer-offline' }, 'timer-find');
  const db = firestore.getFirestore(app);
  await firestore.disableNetwork(db);
  try {
    const { findTimerRecord, saveTimerRecord, watchTimerRecord } = await importWithFakes('src/features/planner/timerRecords.js', { '/firebase/config': { db } });
    assert.equal(await findTimerRecord('alice', DATA), null);
    for (const endMin of [180, 180]) {
      await new Promise(resolve => { saveTimerRecord('alice', { ...DATA, segments: [{ ...DATA.segments[0], endMin }] }, { onQueued: resolve }).catch(() => {}); });
    }
    assert.equal(await findTimerRecord('alice', DATA), 'queued');
    assert.equal(await findTimerRecord('alice', { ...DATA, control: true }), null);
    assert.equal(await findTimerRecord('bob', DATA), null);
    assert.equal(await findTimerRecord('alice', { ...DATA, startTs: DATA.startTs + 1 }), null);
    const cached = await firestore.getDocsFromCache(firestore.collection(db, 'scheduleBlocks'));
    assert.equal(cached.size, 1, '다시 저장하면서 기록이 늘었다');
    let stop;
    const state = await new Promise(resolve => { stop = watchTimerRecord('alice', DATA, resolve); });
    stop();
    assert.equal(state, 'queued');
  } finally { await deleteApp(app); }
});

test('통제 타이머: 공부 기록 확인이 늦으면 기기에 보관된 기록으로 겹친 시간을 빼고 저장한다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const writes = [];
  const { useControl } = await importService('src/features/planner/useControl.js', {
    db: {}, usePlannerRecords: () => ({ controlActivities: [], studyActivities: [], controlBlocks: [], studyBlocks: [] }),
    collection: (_db, name) => name, where: (...parts) => parts, query: (...parts) => parts,
    getDocs: () => new Promise(() => {}),
    getDocsFromCache: async () => ({ docs: [{ id: 'study', metadata: { hasPendingWrites: false }, data: () => ({ date: '2026-10-12', kind: 'study', startMin: 120, endMin: 150 }) }] }),
    doc: (_db, _name, id) => id, serverTimestamp: () => 0,
    writeBatch: () => ({ set: (id, data) => writes.push([id, data.startMin, data.endMin]), commit: async () => {} }),
  });
  const saving = useControl('alice', 2026, 9, '2026-10-12').saveTimer({ ...DATA, control: true });
  await flush(); t.mock.timers.tick(2000);
  await saving;
  assert.deepEqual(writes, [[`control_alice_timer_${DATA.startTs}_0`, 150, 180]]);
});
