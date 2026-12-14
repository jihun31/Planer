import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withRecentGoal } from '../src/features/learning/learningStats.mjs';
import {
  applyStatXp,
  autoLayoutTree,
  buildSharedPartySummary,
  computeConstellationLayout,
  computeQuestProgress,
  effectiveNodeStatus,
  fmtHp,
  raidPaceGuide,
  seasonTimeMetrics,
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
