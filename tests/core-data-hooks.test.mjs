import test from 'node:test';
import assert from 'node:assert/strict';
import { importService } from './helpers/fake-modules.mjs';
import { createHookRuntime, createWatchers, flush } from './helpers/hook-runtime.mjs';

const firestore = (log = {}) => ({
  db: {},
  collection: (_db, name) => name,
  doc: (_db, name, id) => `${name}/${id}`,
  where: (field, op, value) => ({ field, op, value }),
  query: (name, ...filters) => ({ name, filters }),
  serverTimestamp: () => 'SERVER_TIME',
  onSnapshot: (q, next, onError) => { (log.snapshots ??= []).push({ q, next, onError }); return () => { log.stopped = (log.stopped ?? 0) + 1; }; },
  addDoc: async (name, data) => { (log.adds ??= []).push({ name, data }); },
  updateDoc: async (ref, data) => { (log.updates ??= []).push({ ref, data }); },
  deleteDoc: async ref => { (log.deletes ??= []).push(ref); },
});
const snap = rows => ({ docs: rows.map(({ id, ...data }) => ({ id, data: () => data })) });

test('할 일 서비스: 내 uid만 구독하고 미완료 → 최근 순으로 정렬하며, 저장 시 uid·완료 상태는 호출자가 못 바꾼다', async () => {
  const log = {};
  const service = await importService('src/features/tasks/taskService.js', firestore(log));
  const received = [];
  service.subscribeTasks('alice', rows => received.push(rows), assert.fail);
  assert.deepEqual(log.snapshots[0].q, { name: 'tasks', filters: [{ field: 'uid', op: '==', value: 'alice' }] });
  log.snapshots[0].next(snap([
    { id: 'done', completed: true, dueDate: '2026-01-01' },
    { id: 'late', completed: false, dueDate: '2026-12-31' },
    { id: 'none-old', completed: false, createdAt: { seconds: 1 } },
    { id: 'soon', completed: false, dueDate: '2026-12-01' },
    { id: 'none-new', completed: false, createdAt: { seconds: 9 } },
  ]));
  assert.deepEqual(received[0].map(task => task.id), ['soon', 'late', 'none-new', 'none-old', 'done'], '기한 있는 것이 먼저, 기한 없는 것은 최근 순, 완료는 맨 뒤');

  await service.addTask('alice', { title: '공부', uid: 'mallory', completed: true });
  assert.equal(log.adds[0].name, 'tasks');
  assert.equal(log.adds[0].data.uid, 'alice');
  assert.equal(log.adds[0].data.completed, false);
  assert.equal(log.adds[0].data.createdAt, 'SERVER_TIME');
  assert.equal(typeof log.adds[0].data.createdAtMs, 'number');

  await service.toggleTask('t1', false);
  await service.toggleTask('t2', true);
  assert.deepEqual(log.updates.map(update => [update.ref, update.data.completed]), [['tasks/t1', true], ['tasks/t2', false]]);
  await service.deleteTask('t1');
  assert.deepEqual(log.deletes, ['tasks/t1']);
});

test('메모(todos) 서비스: 내 uid만 구독하고 미완료·최근 순 정렬, uid·완료 상태는 호출자가 못 바꾼다', async () => {
  const log = {};
  const service = await importService('src/features/todos/todoService.js', firestore(log));
  const received = [];
  service.subscribeTodos('alice', rows => received.push(rows), assert.fail);
  assert.equal(log.snapshots[0].q.filters[0].value, 'alice');
  log.snapshots[0].next(snap([
    { id: 'old', completed: false, createdAt: { seconds: 1 } },
    { id: 'done', completed: true, createdAt: { seconds: 99 } },
    { id: 'new', completed: false, createdAt: { seconds: 5 } },
    { id: 'pending-write', completed: false },
  ]));
  assert.deepEqual(received[0].map(todo => todo.id), ['new', 'old', 'pending-write', 'done'], '미완료가 먼저, 서버 시간이 아직 없는 새 항목은 뒤쪽');
  await service.addTodo('alice', { title: 'x', uid: 'mallory', completed: true });
  assert.deepEqual([log.adds[0].data.uid, log.adds[0].data.completed], ['alice', false]);
  await service.updateTodo('t1', { title: '바꿈', dueDate: '2026-12-31', uid: 'mallory' });
  assert.deepEqual(log.updates[0], { ref: 'todos/t1', data: { title: '바꿈', dueDate: '2026-12-31' } }, '제목·날짜 외 필드는 저장하지 않는다');
});

async function loadCollectionHook(file, exportName, serviceNames) {
  const runtime = createHookRuntime();
  const { watchers, subscribe } = createWatchers();
  const writes = [];
  const fakes = { ...runtime.react };
  for (const name of serviceNames) fakes[name] = (...args) => { writes.push([name, ...args]); return Promise.resolve(); };
  const subscribeName = serviceNames.find(name => name.startsWith('subscribe'));
  fakes[subscribeName] = subscribe;
  const module = await importService(file, fakes);
  return { runtime, watchers, writes, use: uid => runtime.render(module[exportName], uid) };
}

for (const [label, file, exportName, key, names] of [
  ['useTasks', 'src/features/tasks/useTasks.js', 'useTasks', 'tasks', ['subscribeTasks', 'addTask', 'deleteTask', 'toggleTask']],
  ['useTodos', 'src/features/todos/useTodos.js', 'useTodos', 'todos', ['subscribeTodos', 'addTodo', 'deleteTodo']],
]) {
  test(`${label}: 미로그인은 구독 없이 빈 목록, 로그인 후 로딩 → 데이터, 계정 전환 시 이전 데이터 숨김·구독 해제`, async () => {
    const { runtime, watchers, writes, use } = await loadCollectionHook(file, exportName, names);
    const loggedOut = use(null);
    await flush();
    assert.deepEqual([loggedOut[key], loggedOut.loading, loggedOut.error, watchers.length], [[], false, null, 0]);

    use('alice');
    await flush();
    assert.equal(use('alice').loading, true);
    watchers[0].next([{ id: 'a1' }]);
    assert.deepEqual(use('alice')[key], [{ id: 'a1' }]);

    const bob = use('bob');
    assert.deepEqual([bob[key], bob.loading], [[], true], '새 계정 데이터가 오기 전에는 이전 계정 데이터를 보이지 않는다');
    await flush();
    assert.equal(watchers[0].stopped, true);
    watchers[0].next([{ id: 'late-alice' }]);
    assert.deepEqual(use('bob')[key], []);

    const failure = new Error('permission-denied');
    watchers[1].onError(failure);
    assert.equal(use('bob').error, failure);
    assert.equal(use('bob').loading, false);

    await use('bob')[names[1]]({ title: '새 항목' });
    assert.deepEqual(writes[0], [names[1], 'bob', { title: '새 항목' }], '추가는 현재 계정 uid로 서비스에 넘긴다');
    runtime.close();
    assert.equal(watchers[1].stopped, true);
  });
}

test('useHabits: 습관·순서 구독을 합쳐 정렬하고, 쓰기는 현재 계정으로 넘기며, 정리하면 구독과 타이머가 모두 멈춘다', async () => {
  const runtime = createHookRuntime();
  const { watchers, subscribe } = createWatchers();
  const writes = [];
  const intervals = [], cleared = [];
  const realSet = globalThis.setInterval, realClear = globalThis.clearInterval;
  globalThis.setInterval = (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; };
  globalThis.clearInterval = id => cleared.push(id);
  try {
    const record = name => (...args) => { writes.push([name, ...args]); return Promise.resolve(); };
    const { useHabits } = await importService('src/features/habits/useHabits.js', {
      ...runtime.react,
      subscribeHabits: (uid, next, onError) => subscribe(`habits:${uid}`, next, onError),
      subscribeHabitOrder: (uid, next, onError) => subscribe(`order:${uid}`, next, onError),
      saveHabitOrder: record('saveOrder'), addHabit: record('add'), updateHabit: record('update'), setArchived: record('archive'),
      setHabitLog: record('log'), deleteHabit: record('delete'), setAutomaticity: record('auto'),
    });
    const loggedOut = runtime.render(useHabits, null);
    await flush();
    assert.deepEqual([loggedOut.habits, loggedOut.loading, watchers.length], [[], false, 0]);
    assert.equal(intervals.length, 1);
    assert.equal(intervals[0].ms, 60_000);

    runtime.render(useHabits, 'alice');
    await flush();
    assert.deepEqual(watchers.map(w => w.uid), ['habits:alice', 'order:alice']);
    watchers[0].next([{ id: 'a', name: 'A', order: 1, logs: {} }, { id: 'b', name: 'B', order: 2, logs: {} }]);
    watchers[1].next(['b', 'a']);
    const view = runtime.render(useHabits, 'alice');
    assert.deepEqual(view.habits.map(habit => habit.id), ['b', 'a'], '저장된 사용자 순서가 기본 정렬보다 우선한다');
    assert.equal(view.loading, false);

    await view.addHabit({ name: 'C' });
    await view.deleteHabit('a');
    await view.saveOrder(['a']);
    await view.archiveHabit('a');
    await view.restoreHabit('a');
    assert.deepEqual(writes, [['add', 'alice', { name: 'C' }], ['delete', 'alice', 'a'], ['saveOrder', 'alice', ['a']], ['archive', 'a', true], ['archive', 'a', false]]);

    const bob = runtime.render(useHabits, 'bob');
    assert.deepEqual([bob.habits, bob.loading], [[], true], '계정을 바꾸면 이전 계정 습관이 보이지 않는다');
    runtime.close();
    assert.ok(watchers.every(w => w.stopped), '계정 전환·정리 뒤 열린 구독이 남지 않는다');
    assert.deepEqual(cleared, [1], '하루 경계 확인 타이머는 정리 때 멈춘다');
  } finally {
    globalThis.setInterval = realSet;
    globalThis.clearInterval = realClear;
  }
});

test('useAuth: 처음엔 로딩, 로그인 상태가 오면 사용자와 함께 로딩 해제, 정리하면 구독을 해제한다', async () => {
  const runtime = createHookRuntime();
  let listener, stopped = false;
  const { useAuth } = await importService('src/features/auth/useAuth.js', {
    ...runtime.react, auth: { id: 'auth' },
    onAuthStateChanged: (auth, next) => { assert.deepEqual(auth, { id: 'auth' }); listener = next; return () => { stopped = true; }; },
  });
  assert.deepEqual(runtime.render(useAuth), { user: null, loading: true });
  listener({ uid: 'alice' });
  assert.deepEqual(runtime.render(useAuth), { user: { uid: 'alice' }, loading: false });
  listener(null);
  assert.deepEqual(runtime.render(useAuth), { user: null, loading: false }, '로그아웃하면 사용자가 비워진다');
  runtime.close();
  assert.equal(stopped, true);
});
