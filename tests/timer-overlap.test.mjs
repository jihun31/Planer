// 아직 서버가 받지 않은 기록과 겹쳐 뺀 시간. 상대 기록이 거절되면 그 시간을 타이머 기록으로 되돌리는지 본다.
// Firestore 대역: 쓰기는 기기에 바로 보이고(보내는 중), settle로 서버가 받거나 거절한다. 거절하면 기기에서도 사라진다.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { importWithFakes } from './helpers/fake-modules.mjs';
import { timerSegments } from '../src/features/planner/scheduleTime.mjs';

const UID = 'alice', MINUTE = 60000;
const locks = globalThis.navigator.locks;
let stored, server, nextStart = new Date(2026, 9, 12, 10).getTime();
// 시간이 아니라 이벤트 루프를 여러 번 돌려 기다린다(PC가 바빠도 같은 만큼 진행한다).
const wait = async () => { for (let i = 0; i < 20; i++) await pause(2); };

function fakeServer() {
  const docs = new Map(), writes = [], listeners = new Set();
  let online = false;
  const snapshot = ({ dates }, fromCache) => ({ metadata: { fromCache }, docs: [...docs].filter(([, { data }]) => dates.includes(data.date))
    .map(([id, { data, pending }]) => ({ id, data: () => data, metadata: { hasPendingWrites: pending } })) });
  const emit = () => listeners.forEach(send => send());
  const write = entries => new Promise((resolve, reject) => {
    entries.forEach(([id, data]) => docs.set(id, { data, pending: true }));
    writes.push({ ids: entries.map(([id]) => id), entries, resolve, reject }); emit();
  });
  const firestore = {
    collection: () => null, where: (field, _op, value) => ({ [field === 'date' ? 'dates' : field]: value }), query: (_collection, ...parts) => Object.assign({}, ...parts),
    doc: (_db, _name, id) => id, serverTimestamp: () => 0,
    getDocs: async q => snapshot(q, !online), getDocsFromCache: async q => snapshot(q, true),
    getDocsFromServer: async q => { if (!online) throw Error('unavailable'); return snapshot(q, false); },
    getDocFromCache: async id => ({ metadata: { hasPendingWrites: docs.get(id).pending } }),
    onSnapshot: (q, _options, next) => { const send = () => next(snapshot(q, !online)); listeners.add(send); queueMicrotask(send); return () => listeners.delete(send); },
    writeBatch: () => { const entries = []; return { set: (id, data) => entries.push([id, data]), commit: () => write(entries) }; },
  };
  return { firestore, writes,
    manual: (id, segment) => { write([[id, { uid: UID, kind: 'study', ...segment }]]).catch(() => {}); },
    remove: id => { docs.delete(id); emit(); },
    // 서버가 그 기록이 든 쓰기를 받거나(true) 거절한다(false).
    async settle(id, accepted) {
      online = true;
      const { ids, resolve, reject } = writes.findLast(item => item.ids.includes(id));
      ids.forEach(item => { if (!accepted) docs.delete(item); else if (docs.has(item)) docs.get(item).pending = false; });
      emit(); if (accepted) resolve(); else reject(Error('permission-denied'));
      await wait();
    },
    minutes: prefix => [...docs].filter(([id]) => id.startsWith(prefix)).map(([id, { data }]) => [id.slice(prefix.length), data.startMin, data.endMin]) };
}

async function openTab() {
  const reports = [], fakes = { react: { useSyncExternalStore: (_subscribe, read) => read() }, 'firebase/firestore': server.firestore, '/firebase/config': { db: {} } };
  globalThis.window = { electronAPI: { setTimerRunning: (...state) => reports.push(state) }, addEventListener() {}, removeEventListener() {} };
  const saves = await importWithFakes('src/features/planner/timerSaves.js', fakes);
  const { saveTimerRecord } = await importWithFakes('src/features/planner/timerRecords.js', fakes);
  const close = saves.openTimerSaves(UID); await wait();
  return { ...saves, close, statuses: () => saves.useTimerSaves().map(item => item.status), guard: () => reports.at(-1) ?? [false, false],
    stop: data => saves.sendTimerRecord(UID, data, (value, options) => saveTimerRecord(UID, value, options)) };
}

beforeEach(() => {
  stored = new Map(); server = fakeServer();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new Proxy({
    getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: key => { stored.delete(key); },
  }, { ownKeys: () => [...stored.keys()], getOwnPropertyDescriptor: (_target, key) => (stored.has(key) ? { configurable: true, enumerable: true, value: stored.get(key) } : undefined) }) });
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false, locks }, configurable: true });
});
// 10:00~11:00(120~180분) 타이머
function timer(control = false) {
  nextStart += 24 * 60 * MINUTE;
  const [segment] = timerSegments(nextStart, nextStart + 60 * MINUTE);
  const data = { startTs: nextStart, control, metadata: { activityId: 'math', activityName: '수학' }, segments: [segment] };
  return { data, prefix: `${control ? 'control_' : ''}${UID}_timer_${nextStart}_`, part: (startMin, endMin) => ({ date: segment.date, startMin, endMin }) };
}

for (const control of [false, true]) test(`타이머는 받고 겹친 기록은 거절되면 뺐던 시간만 새 문서로 채운다(${control ? '통제' : '기록'})`, { timeout: 10000 }, async () => {
  const tab = await openTab(), { data, prefix, part } = timer(control);
  server.manual('manual', part(120, 150));
  assert.equal(await tab.stop(data), 'queued');
  assert.deepEqual(server.minutes(prefix), [['0', 150, 180]]);
  await server.settle('manual', false); await server.settle(`${prefix}0`, true);
  assert.deepEqual(server.minutes(prefix), [['0', 150, 180], ['1', 120, 150]]);
  assert.deepEqual(server.writes.at(-1).ids, [`${prefix}1`], '이미 받은 문서를 다시 썼다');
  assert.deepEqual([tab.statuses(), tab.guard(), stored.size], [['queued'], [false, true], 1]);
  await server.settle(`${prefix}1`, true);
  assert.deepEqual([tab.statuses(), tab.guard(), stored.size], [[], [false, false], 0]);
  tab.close();
});

test('겹친 기록과 타이머가 모두 거절되면 다시 저장할 때 원래 시간 전부를 남긴다', async () => {
  const tab = await openTab(), { data, prefix, part } = timer();
  server.manual('manual', part(120, 150));
  await tab.stop(data);
  await server.settle('manual', false); await server.settle(`${prefix}0`, false);
  const [item] = tab.useTimerSaves();
  assert.deepEqual([item.status, item.data.segments], ['rejected', [part(120, 180)]], '안내하는 분량이 실제로 남길 분량과 다르다');
  void tab.retryTimerSave(item); await wait();
  assert.deepEqual(server.minutes(prefix), [['0', 120, 180]]);
  tab.close();
});

test('모두 겹쳐 쓸 것이 없어도 상대 기록을 서버가 받기 전에는 사본과 보호를 유지한다', async () => {
  for (const accepted of [true, false]) {
    const tab = await openTab(), { data, prefix, part } = timer();
    server.manual(`manual${accepted}`, part(100, 200));
    assert.equal(await tab.stop(data), 'queued');
    assert.deepEqual([server.minutes(prefix), tab.statuses(), tab.guard(), stored.size], [[], ['queued'], [false, true], 1]);
    await server.settle(`manual${accepted}`, accepted);
    assert.deepEqual([server.minutes(prefix), stored.size], accepted ? [[], 0] : [[['1', 120, 180]], 1]);
    tab.close(); stored.clear();
  }
});

// 온라인에서 정지했다가 몇 초 안에 바로 거절된다.
async function stopRejected(tab, data, prefix) {
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, locks }, configurable: true });
  const failed = assert.rejects(tab.stop(data)); await wait();
  await server.settle(`${prefix}0`, false); await failed;
  assert.deepEqual(tab.useTimerSaves().map(item => [item.status, item.alert]), [['rejected', false]]);
}

test('바로 거절된 뒤 끝난 시각을 바꿔 다시 저장하면 바꾼 구간으로 겹침을 다시 계산해 남긴다', { timeout: 10000 }, async () => {
  for (const [first, second] of [[30, 60], [60, 15]]) {
    const tab = await openTab(), { data, prefix, part } = timer();
    server.manual(`before${first}`, part(110, 125)); await server.settle(`before${first}`, true);
    await stopRejected(tab, { ...data, segments: [part(120, 120 + first)] }, prefix);
    const saving = tab.stop({ ...data, segments: [part(120, 120 + second)] }); await wait();
    assert.deepEqual(server.minutes(prefix), [['0', 125, 120 + second]], `${first}분 → ${second}분`);
    await server.settle(`${prefix}0`, true);
    assert.deepEqual([await saving, tab.statuses(), stored.size], ['saved', [], 0]);
    tab.close();
  }
});

test('조각을 지운 뒤 거절되면, 끝난 시각을 바꿔도 같은 구간을 다시 저장해도 지운 시간은 되살리지 않는다', { timeout: 10000 }, async () => {
  for (const [end, expected] of [[200, [['0', 150, 200]]], [180, [['1', 150, 180]]]]) {
    const tab = await openTab(), { data, prefix, part } = timer();
    // 가운데(140~150분)가 이미 기록돼 두 조각으로 나뉘고, 앞 조각(120~140분)을 지운다.
    server.manual(`middle${end}`, part(140, 150)); await server.settle(`middle${end}`, true);
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, locks }, configurable: true });
    const failed = assert.rejects(tab.stop(data)); await wait();
    tab.forgetDeletedRecord(UID, `${prefix}0`); server.remove(`${prefix}0`);
    await server.settle(`${prefix}1`, false); await failed;
    void tab.stop({ ...data, segments: [part(120, end)] }); await wait();
    assert.deepEqual(server.minutes(prefix).map(([, ...times]) => times), expected.map(([, ...times]) => times));
    await server.settle(`${prefix}${server.minutes(prefix)[0][0]}`, true);
    tab.close(); stored.clear();
  }
});

test('저장하는 동안 기록을 모두 지웠으면 거절돼도 다시 저장하라고 하지 않는다', { timeout: 10000 }, async () => {
  const tab = await openTab(), { data, prefix } = timer();
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, locks }, configurable: true });
  const stopping = tab.stop(data).catch(() => 'failed'); await wait();
  tab.forgetDeletedRecord(UID, `${prefix}0`); server.remove(`${prefix}0`);
  await server.settle(`${prefix}0`, false);
  assert.deepEqual([await stopping, tab.statuses(), stored.size], ['saved', [], 0]);
  tab.close();
});

test('앱을 다시 켠 뒤에도 겹친 기록의 결과를 지켜본다(타이머를 먼저 받은 경우와 쓸 것이 없던 경우)', async () => {
  for (const [from, own] of [[150, true], [180, false]]) {
    const { data, prefix, part } = timer(), id = `manual${from}`;
    let tab = await openTab();
    server.manual(id, part(120, from));
    await tab.stop(data); tab.close();
    if (own) await server.settle(`${prefix}0`, true);
    tab = await openTab();
    assert.deepEqual([tab.statuses(), stored.size], [['queued'], 1]);
    await server.settle(id, false);
    assert.deepEqual(server.minutes(prefix), own ? [['0', 150, 180], ['1', 120, 150]] : [['1', 120, 180]]);
    // 채운 조각을 서버가 받기 전에 또 꺼져도, 먼저 받은 조각만 보고 끝난 것으로 치지 않는다.
    tab.close(); tab = await openTab();
    assert.deepEqual([tab.statuses(), stored.size], [['queued'], 1]);
    await server.settle(`${prefix}1`, false);
    assert.deepEqual(tab.statuses(), ['rejected']);
    tab.close(); stored.clear();
  }
});

test('사용자가 지운 시간은 되살리지 않는다: 지운 타이머 조각도, 지운 상대 기록도', async () => {
  const tab = await openTab(), first = timer();
  server.manual('manual', first.part(120, 150));
  await tab.stop(first.data);
  tab.forgetDeletedRecord(UID, `${first.prefix}0`); server.remove(`${first.prefix}0`);
  await server.settle('manual', false); await server.settle(`${first.prefix}0`, true);
  assert.deepEqual(server.minutes(first.prefix), [['1', 120, 150]], '지운 조각을 되살렸거나 뺐던 시간을 잃었다');
  await server.settle(`${first.prefix}1`, true);
  assert.deepEqual([tab.statuses(), stored.size], [[], 0]);

  const second = timer();
  server.manual('mine', second.part(120, 150));
  await tab.stop(second.data);
  tab.forgetDeletedRecord(UID, 'mine'); server.remove('mine');
  await server.settle(`${second.prefix}0`, true);
  assert.deepEqual([server.minutes(second.prefix), tab.statuses(), stored.size], [[['0', 150, 180]], [], 0]);
  tab.close();
});

test('기기 캐시에 상대 기록이 없는 것만으로는 거절로 보지 않고 서버와 맞춘 뒤에 정한다', async () => {
  const tab = await openTab(), { data, prefix, part } = timer();
  server.manual('manual', part(100, 200));
  await tab.stop(data);
  server.remove('manual'); await wait();
  assert.deepEqual([server.minutes(prefix), tab.statuses()], [[], ['queued']]);
  tab.close();
});
