// 협동 레이드(friendGroups/{id}/raid/main) 저장: 멤버 여럿이 거의 동시에 쓸 때 기여도·로그가 사라지지 않는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importService } from './helpers/fake-modules.mjs';
import { plannerDate } from '../src/features/planner/scheduleTime.mjs';
import { computeRaidStudyDamage, computeRaidSyncPatch } from '../src/features/season/seasonModel.mjs';

const START = '2026-12-10';
const TODAY = '2026-12-12';
const study = hours => ({ days: { [START]: { minutes: Math.round(hours * 60) } }, today: TODAY, extraMinutes: 0 });

// Firestore 문서 하나를 흉내 낸다. updateDoc의 'a.b' 필드 경로는 중첩 필드만 바꾼다.
function fakeServer(initial) {
  const server = { raid: structuredClone(initial) };
  const applyUpdate = data => {
    const next = structuredClone(server.raid);
    for (const [key, value] of Object.entries(data)) {
      const parts = key.split('.');
      let target = next;
      for (const part of parts.slice(0, -1)) target = target[part] ??= {};
      target[parts.at(-1)] = value;
    }
    server.raid = next;
  };
  const snap = () => ({ exists: () => Boolean(server.raid), data: () => structuredClone(server.raid) });
  const fakes = {
    db: {},
    doc: () => ({}),
    onSnapshot: () => () => {},
    serverTimestamp: () => 'SERVER_TS',
    setDoc: async (_ref, data) => { server.raid = structuredClone(data); },
    updateDoc: async (_ref, data) => applyUpdate(data),
    runTransaction: async (_db, fn) => fn({ get: async () => snap(), update: (_ref, data) => applyUpdate(data) }),
    useCallback: fn => fn,
    useEffect: () => {},
    useState: init => [typeof init === 'function' ? init() : init, () => {}],
  };
  return { server, fakes };
}

const baseRaid = extra => ({
  active: true,
  bossEmoji: '🐉',
  bossName: '미루기 드래곤',
  targetHours: 10,
  daysTotal: 14,
  startDate: START,
  rewardText: '',
  penaltyText: '',
  contributions: {},
  logs: ['레이드 시작'],
  ...extra,
});

// useGroupBackgroundSync처럼 화면에 있던(조금 옛) 레이드 문서로 걸러 낸 뒤 내 공부 기록을 동기화한다.
async function syncAs(service, uid, name, screenRaid, hours) {
  const damageOf = raid => computeRaidStudyDamage({ ...study(hours), startDate: raid.startDate, daysTotal: raid.daysTotal });
  const patch = computeRaidSyncPatch({ raid: screenRaid, uid, memberName: name, rawDamage: damageOf(screenRaid) });
  if (patch) await service.syncGroupRaidContribution('g1', uid, name, damageOf);
}

test('두 멤버가 같은 화면에서 동시에 동기화해도 서로의 로그가 사라지지 않는다', async () => {
  const { server, fakes } = fakeServer(baseRaid({ contributions: { A: 1, B: 1 } }));
  const service = await importService('src/features/groups/useGroupRaid.js', fakes);
  const screen = structuredClone(server.raid);
  await syncAs(service, 'B', '비', screen, 2);
  await syncAs(service, 'A', '에이', screen, 2);
  assert.deepEqual(server.raid.contributions, { A: 2, B: 2 });
  assert.ok(server.raid.logs.some(line => line.startsWith('비님')), `B 로그가 남아야 한다: ${server.raid.logs}`);
  assert.ok(server.raid.logs.some(line => line.startsWith('에이님')), `A 로그가 남아야 한다: ${server.raid.logs}`);
});

test('설정을 저장해도 그사이 다른 멤버가 올린 기여도·로그는 되돌아가지 않는다', async () => {
  const { server, fakes } = fakeServer(baseRaid({ contributions: { A: 3, B: 4 } }));
  const service = await importService('src/features/groups/useGroupRaid.js', fakes);
  const screenA = structuredClone(server.raid);
  await syncAs(service, 'B', '비', structuredClone(server.raid), 5);
  const { saveSettings } = service.useGroupRaid('g1', 'A');
  await saveSettings({ ...screenA, bossName: '새 이름', targetHours: 20 });
  assert.equal(server.raid.bossName, '새 이름');
  assert.equal(server.raid.targetHours, 20);
  assert.deepEqual(server.raid.contributions, { A: 3, B: 5 });
  assert.ok(server.raid.logs.some(line => line.startsWith('비님')));
});

test('레이드를 종료해도 기여도·로그는 그대로이고, 새 레이드는 기여도를 비우고 시작한다', async () => {
  const { server, fakes } = fakeServer(baseRaid({ contributions: { A: 3, B: 4 } }));
  const service = await importService('src/features/groups/useGroupRaid.js', fakes);
  const { start, end } = service.useGroupRaid('g1', 'A');
  await end();
  assert.equal(server.raid.active, false);
  assert.deepEqual(server.raid.contributions, { A: 3, B: 4 });
  await start({ ...server.raid, startDate: TODAY, logs: ['새 레이드'] });
  assert.equal(server.raid.active, true);
  assert.equal(server.raid.startDate, TODAY);
  assert.deepEqual(server.raid.contributions, {});
  assert.deepEqual(server.raid.logs, ['새 레이드']);
});

test('새 레이드가 그사이 시작됐으면 옛 시작일로 계산한 기여도를 새 레이드에 넣지 않는다', async () => {
  const { server, fakes } = fakeServer(baseRaid({ contributions: { A: 1 } }));
  const service = await importService('src/features/groups/useGroupRaid.js', fakes);
  const screen = structuredClone(server.raid);
  server.raid = baseRaid({ startDate: TODAY, contributions: {}, logs: ['새 레이드'] });
  await syncAs(service, 'A', '에이', screen, 2); // 공부 기록은 옛 시작일(START)에만 있다
  assert.deepEqual(server.raid.contributions, {});
  assert.deepEqual(server.raid.logs, ['새 레이드']);
});

// useGroupBackgroundSync의 레이드 동기화만 돌려, 켜 둔 타이머가 레이드에 넣는 기여도(HP)를 돌려준다.
async function runningDamage({ startTs, now, raid, blocks = [], days = {} }) {
  const sent = [];
  let state = 0;
  const { useGroupBackgroundSync } = await importService('src/features/groups/useGroupBackgroundSync.js', {
    // useState 차례: 그룹별 레이드, 지금 시각
    useState: () => [[{ g1: raid }, now][state++], () => {}], useRef: current => ({ current }), useMemo: make => make(),
    useEffect: (run, deps) => { if (deps?.includes(days)) run(); },
    useBaseDate: () => plannerDate(now), useRunningStudyTimer: () => ({ startTs }), useTimerQuestionOpen: () => false,
    writeFriendPresence: async () => {}, checkInFriendPlan: async () => {}, cancelFriendCheckIn: async () => {},
    subscribeGroupRaid: () => () => {},
    syncGroupRaidContribution: async (_group, _uid, _name, damageOf) => { sent.push(damageOf(raid)); },
  });
  const Sync = () => useGroupBackgroundSync({ uid: 'A', groups: [{ id: 'g1' }], learning: { ready: true, blocks, stats: { days, todayMinutes: 0 } } });
  Sync();
  return sent;
}
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();

test('전날부터 이어서 켠 타이머는 레이드 기간과 겹치는 시간만 기여도에 넣는다', async () => {
  const raid = baseRaid({ targetHours: 2, startDate: '2026-12-10', daysTotal: 1 });
  assert.deepEqual(await runningDamage({ startTs: at(10, 2, 30), now: at(10, 5, 30), raid }), [0.5]);
  assert.deepEqual(await runningDamage({ startTs: at(7, 9), now: at(10, 5, 30), raid }), [0.5], '여러 날 만에 이어서 켜도 같다');
  assert.deepEqual(await runningDamage({ startTs: at(10, 9), now: at(10, 10), raid }), [1]);
});

test('켜 둔 타이머 시간 중 이미 기록한 시간은 레이드 기여도에 두 번 넣지 않는다', async () => {
  const raid = baseRaid({ targetHours: 2, startDate: '2026-12-10' });
  const blocks = [{ kind: 'study', date: '2026-12-10', startMin: 60, endMin: 120 }, { kind: 'control', date: '2026-12-10', startMin: 120, endMin: 180 }];
  // 09:00~11:00을 켜 둔 동안 09:00~10:00은 이미 기록했다: 기록 1시간 + 나머지 1시간. 통제 기록은 공부 시간을 줄이지 않는다.
  assert.deepEqual(await runningDamage({ startTs: at(10, 9), now: at(10, 11), raid, blocks, days: { '2026-12-10': { minutes: 60 } } }), [2]);
});
