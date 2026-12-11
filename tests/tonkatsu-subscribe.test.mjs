import test from 'node:test';
import assert from 'node:assert/strict';
import { importService } from './helpers/fake-modules.mjs';

async function subscribe(today) {
  const watchers = [];
  const { subscribeTonkatsu } = await importService('src/features/tonkatsu/tonkatsuService.js', {
    db: {}, collection: (_db, name) => name, doc: (_db, name, id) => ({ name, id }),
    where: (field, op, value) => ({ field, op, value }),
    query: (name, ...filters) => ({ name, filters }),
    onSnapshot: (ref, next) => {
      const watcher = { ref, stopped: false, send: (rows) => next({ docs: rows.map(({ id, ...data }) => ({ id, data: () => data })) }) };
      watchers.push(watcher);
      return () => { watcher.stopped = true; };
    },
    addDoc() {}, deleteDoc() {}, deleteField() {}, serverTimestamp() {}, setDoc() {}, updateDoc() {}, writeBatch() {},
  });
  const received = {};
  const stop = subscribeTonkatsu('me', today, (name, rows) => { received[name] = rows; }, assert.fail);
  const filter = (watcher, field) => watcher.ref.filters?.find((f) => f.field === field);
  const of = (name) => watchers.filter((w) => w.ref.name === name);
  const byDate = () => of('checkIns').filter((w) => filter(w, 'date'));
  const byPlan = () => of('checkIns').filter((w) => filter(w, 'planId'));
  return { watchers, received, stop, filter, of, byDate, byPlan };
}

test('인증 기록은 내 것 중 최근 날짜만 구독한다', async () => {
  for (const [today, since] of [
    ['2026-12-11', '2026-12-01'], // 어제가 속한 달 1일
    ['2026-12-02', '2026-11-30'], // 월 초에는 어제가 속한 주 월요일
    ['2026-12-01', '2026-11-01'], // 1일에는 지난달 전체(월간 계획 정산)
  ]) {
    const { byDate, of, filter } = await subscribe(today);
    const dates = byDate().flatMap((w) => filter(w, 'date').value);
    assert.equal(dates[0], since, today);
    assert.equal(dates.at(-1), today);
    assert.ok(byDate().every((w) => filter(w, 'date').value.length <= 30 && filter(w, 'ownerId').value === 'me'));
    assert.equal(of('checkIns').length, byDate().length, '날짜 조건 없는 전체 구독은 없다');
  }
});

test('최근 기록이 없는 N일 반복 계획만 이전 기록을 더 읽는다', async () => {
  const { watchers, received, stop, of, byDate, byPlan, filter } = await subscribe('2026-12-11');
  of('plans')[0].send([
    { id: 'fresh', category: 'Interval', status: 'active' },
    { id: 'stale', category: 'Interval', status: 'active' },
    { id: 'removed', category: 'Interval', status: 'deleted' },
    { id: 'daily', category: 'Daily', status: 'active' },
  ]);
  byDate()[0].send([{ id: 'fresh_2026-12-10', planId: 'fresh', date: '2026-12-10' }]);
  assert.deepEqual(byPlan().map((w) => filter(w, 'planId').value), ['stale']);
  assert.equal(received.checkIns, undefined, '이전 기록이 오기 전에는 알리지 않는다');
  byPlan()[0].send([{ id: 'stale_2026-10-20', planId: 'stale', date: '2026-10-20' }]);
  assert.deepEqual(received.checkIns.map((c) => c.id), ['fresh_2026-12-10', 'stale_2026-10-20']);
  stop();
  assert.ok(watchers.every((w) => w.stopped));
});
