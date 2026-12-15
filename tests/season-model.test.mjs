import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withRecentGoal } from '../src/features/learning/learningStats.mjs';
import {
  applyStatXp,
  autoLayoutTree,
  buildSharedPartySummary,
  computeConstellationLayout,
  computeQuestProgress,
  computeRaidStudyDamage,
  computeRaidSyncPatch,
  effectiveNodeStatus,
  fmtHp,
  raidPaceGuide,
  seasonTimeMetrics,
  setSubquestDone,
  statInfo,
  wouldCreateCycle,
} from '../src/features/season/seasonModel.mjs';

test('statInfo와 applyStatXp는 100 XP 단위로 레벨을 올린다', () => {
  const stats = [{ id: 'invest', emoji: '📈', name: '투자', color: '#6366f1', xp: 90, seasonXp: 20, archived: false }];
  assert.deepEqual(statInfo(stats[0]), { lv: 1, inLv: 90, pct: 90 });
  const { stats: next, leveledUp } = applyStatXp(stats, 'invest', 25);
  assert.equal(next[0].xp, 115);
  assert.equal(next[0].seasonXp, 45);
  assert.equal(leveledUp?.lv, 2);
});

test('computeQuestProgress는 체크리스트·기록·매체 연동을 모두 계산한다', () => {
  const checkQ = { mode: 'check', subquests: [{ done: true }, { done: false }] };
  assert.equal(computeQuestProgress(checkQ).pct, 50);

  const recordQ = { mode: 'record', activityId: 'a1', target: 10, unit: '시간', startDate: '2026-12-01', dueDate: '2026-12-31' };
  const blocks = [
    { kind: 'study', activityId: 'a1', date: '2026-12-10', startMin: 600, endMin: 780 }, // 3시간
    { kind: 'study', activityId: 'a2', date: '2026-12-10', startMin: 600, endMin: 720 }, // 다른 활동
  ];
  assert.equal(computeQuestProgress(recordQ, { blocks }).pct, 30);

  const mediaQ = { mode: 'media', mediaId: 'm1', target: 20, unit: '강' };
  const mediaItems = [{ id: 'm1', done: 10, total: 20, unit: '강' }];
  assert.equal(computeQuestProgress(mediaQ, { mediaItems }).pct, 50);
});

test('스킬 트리 순환 감지, 자동 정렬, 별자리 레이아웃이 정상 동작한다', () => {
  const nodes = [
    { id: 'n1', parents: [], title: '기초', status: 'done' },
    { id: 'n2', parents: ['n1'], title: '중급', status: 'ready' },
    { id: 'n3', parents: ['n2'], title: '고급', status: 'locked' },
  ];
  assert.equal(effectiveNodeStatus(nodes[1], nodes), 'ready');
  assert.equal(effectiveNodeStatus(nodes[2], nodes), 'locked');
  assert.equal(wouldCreateCycle(nodes, 'n3', 'n1'), true);
  assert.equal(wouldCreateCycle(nodes, 'n1', 'n3'), false);

  const laid = autoLayoutTree(nodes);
  assert.ok(laid[0].x < laid[1].x && laid[1].x < laid[2].x);

  const stats = [{ id: 's1', emoji: '📈', name: '투자', color: '#6366f1', xp: 100, archived: false }];
  const cosmos = computeConstellationLayout(stats, { s1: laid }, [], {});
  assert.equal(cosmos.constellations.length, 1);
  assert.equal(cosmos.items.length, 3);
  assert.equal(cosmos.edges.length, 2);
});

test('시즌 경과, 파티 공유 요약, 레이드 HP/환산 문구가 정확하다', () => {
  const m = seasonTimeMetrics({ startDate: '2026-12-01', endDate: '2026-12-10' }, '2026-12-05');
  assert.equal(m.totalDays, 10);
  assert.equal(m.elapsedDays, 5);
  assert.equal(m.daysLeft, 5);

  const summary = buildSharedPartySummary({
    stats: [{ id: 's1', emoji: '📈', name: '투자', xp: 210, archived: false }],
    activeQuests: [{ id: 'q1', title: '강의', mode: 'check', subquests: [{ done: true }] }],
    sharedQuestIds: ['q1'],
  }, {});
  assert.equal(summary.topStat, '📈 투자 Lv.3');
  assert.equal(summary.sharedQuests.length, 1);

  assert.equal(fmtHp(12.5), '12.5 HP');
  assert.match(raidPaceGuide(120, 15, 4), /멤버 4명 · 15일 기준 → 1인당 총 30시간/);
});

test('withRecentGoal은 recentGoal이나 uid가 비었을 때 null을 섞지 않는다', () => {
  assert.deepEqual(withRecentGoal([], null, undefined), []);
  assert.deepEqual(withRecentGoal([], null, null), []);
  assert.deepEqual(withRecentGoal([], undefined, undefined), []);
});

test('computeRaidStudyDamage는 레이드 기간 누적 공부 시간을 0.1 HP(6분) 단위로 환산한다', () => {
  const days = {
    '2026-12-14': { minutes: 120 }, // 시작일 이전 (제외)
    '2026-12-15': { minutes: 5 },   // 5분 → 0 HP
    '2026-12-16': { minutes: 6 },   // 5+6=11분 → 0.1 HP
    '2026-12-20': { minutes: 61 },  // +61=72분 → 1.2 HP
    '2026-12-29': { minutes: 60 },  // 14일(15~28) 이후 (제외)
  };
  assert.equal(computeRaidStudyDamage({ days, startDate: '2026-12-15', daysTotal: 14, today: '2026-12-20' }), 1.2);
  // 진행 중 타이머 6분 추가 → 78분 → 1.3 HP
  assert.equal(computeRaidStudyDamage({ days, startDate: '2026-12-15', daysTotal: 14, today: '2026-12-20', extraMinutes: 6 }), 1.3);
  // 5분 미만은 0 HP
  assert.equal(computeRaidStudyDamage({ days: { '2026-12-15': { minutes: 5 } }, startDate: '2026-12-15', daysTotal: 14, today: '2026-12-15' }), 0);
});

test('computeRaidSyncPatch는 변화가 있을 때만 패치를 만들고 내 기여도는 목표로 자르지 않는다', () => {
  const raid = {
    active: true,
    targetHours: 10,
    contributions: { u1: 1.2, u2: 8.5 },
    logs: ['기존 로그'],
  };
  // 변화 없음 → null
  assert.equal(computeRaidSyncPatch({ raid, uid: 'u1', memberName: '지민', rawDamage: 1.2 }), null);
  // 0.1 증가 → 1.3 (로그 추가)
  const inc = computeRaidSyncPatch({ raid, uid: 'u1', memberName: '지민', rawDamage: 1.3 });
  assert.equal(inc.nextMine, 1.3);
  assert.equal(inc.delta, 0.1);
  assert.equal(inc.nextLogs[0], '지민님이 집중으로 0.1 HP 데미지!');
  // 보스 남은 HP(10 - 8.5 = 1.5)를 넘어도 내 공부 기록 그대로 저장(넘는 부분은 화면에서만 자른다)
  const over = computeRaidSyncPatch({ raid, uid: 'u1', memberName: '지민', rawDamage: 3.0 });
  assert.equal(over.nextMine, 3);
  assert.equal(over.delta, 1.8);
  // 보스를 이미 잡았으면(합계 >= 목표) 더 쓰지 않는다
  const cleared = { ...raid, contributions: { u1: 3, u2: 8.5 } };
  assert.equal(computeRaidSyncPatch({ raid: cleared, uid: 'u1', memberName: '지민', rawDamage: 4 }), null);
  // 기록 삭제 등으로 줄어든 경우 → 로그 없이 수치만 갱신
  const dec = computeRaidSyncPatch({ raid, uid: 'u1', memberName: '지민', rawDamage: 0.8 });
  assert.equal(dec.nextMine, 0.8);
  assert.equal(dec.delta, -0.4);
  assert.deepEqual(dec.nextLogs, ['기존 로그']);
});

test('computeRaidSyncPatch는 다른 멤버와 동시에 저장돼 합계가 목표를 넘어도 이미 받은 내 기여도를 깎지 않는다', () => {
  // 목표 10에서 A 7·B 4가 거의 동시에 저장됨. A의 공부 기록은 그대로 7.
  const raid = { active: true, targetHours: 10, contributions: { A: 7, B: 4 }, logs: [] };
  const patch = computeRaidSyncPatch({ raid, uid: 'A', memberName: 'A', rawDamage: 7 });
  assert.ok(patch === null || patch.nextMine >= 7, `A 기여도가 ${patch?.nextMine}로 줄었다`);
  // 설정에서 목표를 낮춘 뒤에도 같다.
  const lowered = { active: true, targetHours: 8, contributions: { A: 5, B: 4 }, logs: [] };
  const patch2 = computeRaidSyncPatch({ raid: lowered, uid: 'A', memberName: 'A', rawDamage: 5 });
  assert.ok(patch2 === null || patch2.nextMine >= 5, `A 기여도가 ${patch2?.nextMine}로 줄었다`);
});

test('setSubquestDone은 세부 단계를 완료하면 능력치에 15 XP를 주고, 해제하면 XP는 그대로 둔다', () => {
  const board = {
    stats: [{ id: 'invest', xp: 10, seasonXp: 0 }],
    activeQuests: [
      { id: 'q1', statId: 'invest', subquests: [{ id: 's1', done: false }, { id: 's2', done: false }] },
      { id: 'q2', statId: 'invest', subquests: [{ id: 's1', done: false }] },
    ],
  };
  const done = setSubquestDone(board, 'q1', 's1', true);
  assert.equal(done.stats[0].xp, 25);
  assert.deepEqual(done.activeQuests[0].subquests.map(s => s.done), [true, false]);
  assert.equal(done.activeQuests[1], board.activeQuests[1]);
  const undone = setSubquestDone(done, 'q1', 's1', false);
  assert.equal(undone.stats[0].xp, 25);
  assert.deepEqual(undone.activeQuests[0].subquests.map(s => s.done), [false, false]);
  assert.equal(setSubquestDone(board, 'none', 's1', true), board);
});
