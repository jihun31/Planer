import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withRecentGoal } from '../src/features/learning/learningStats.mjs';
import {
  addSkill,
  addStat,
  applyStatXp,
  buildSharedPartySummary,
  canRankUp,
  completedCount,
  completeLinkedMilestone,
  completeQuest,
  computeQuestProgress,
  computeRaidStudyDamage,
  computeRaidSyncPatch,
  convertStatToSingle,
  deleteSubSkill,
  difficultyOfXp,
  domainPct,
  domainRawPts,
  fmtHp,
  launchMilestoneQuest,
  milestonePts,
  questDifficultyXp,
  linkQuestToSkill,
  moveQuestToVault,
  moveStatOrder,
  normalizeSeasonBoard,
  promoteVaultItem,
  raidPaceGuide,
  rankLabel,
  rankReqPts,
  rankTier,
  rankTitle,
  rankUpStat,
  restoreCompletedQuest,
  seasonRecord,
  seasonTimeMetrics,
  setMilestoneDone,
  setStatActivity,
  setSubquestDone,
  startNextSeason,
  syncStatRecords,
  statInfo,
  updateSubSkill,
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

test('setSubquestDone은 세부 단계를 완료하면 능력치에 5 XP를 주고, 해제하면 XP는 그대로 둔다', () => {
  const board = {
    stats: [{ id: 'invest', xp: 10, seasonXp: 0 }],
    activeQuests: [
      { id: 'q1', statId: 'invest', subquests: [{ id: 's1', done: false }, { id: 's2', done: false }] },
      { id: 'q2', statId: 'invest', subquests: [{ id: 's1', done: false }] },
    ],
  };
  const done = setSubquestDone(board, 'q1', 's1', true);
  assert.equal(done.stats[0].xp, 15);
  assert.deepEqual(done.activeQuests[0].subquests.map(s => s.done), [true, false]);
  assert.equal(done.activeQuests[1], board.activeQuests[1]);
  const undone = setSubquestDone(done, 'q1', 's1', false);
  assert.equal(undone.stats[0].xp, 15);
  assert.deepEqual(undone.activeQuests[0].subquests.map(s => s.done), [false, false]);
  assert.equal(setSubquestDone(board, 'none', 's1', true), board);
});

test('스탯을 연결하지 않은 퀘스트(statId 빈 값)는 XP 헬퍼에서 에러 없이 무시된다', () => {
  const stats = [{ id: 'invest', xp: 10, seasonXp: 0 }];
  assert.equal(applyStatXp(stats, '', 50).stats, stats);
  assert.equal(applyStatXp(undefined, '', 50).stats.length, 0);
  const board = { stats, activeQuests: [{ id: 'q1', statId: '', subquests: [{ id: 's1', done: false }] }] };
  const done = setSubquestDone(board, 'q1', 's1', true);
  assert.equal(done.stats[0].xp, 10);
  assert.equal(done.activeQuests[0].subquests[0].done, true);
});

test('마비노기식 16단계 역순 랭크: 라벨·필요 pt 곡선·티어·칭호', () => {
  assert.deepEqual([0, 1, 6, 7, 14, 15].map(rankLabel), ['연습', 'F랭크', 'A랭크', '9랭크', '2랭크', '1랭크 ★']);
  assert.deepEqual([0, 3, 7, 12, 15].map(rankReqPts), [30, 100, 280, 750, 1400]);
  assert.deepEqual([0, 6, 7, 11, 12, 14, 15].map(rankTier), ['bronze', 'bronze', 'silver', 'silver', 'gold', 'gold', 'prism']);
  assert.deepEqual([0, 2, 3, 7, 12, 15].map(rankTitle), ['입문', '입문', '수련생', '숙련가', '전문가', '마스터']);
  assert.equal(rankLabel(99), '1랭크 ★');
});

test('분야 수련치는 이월 pt + 이번 랭크 시간×10 + 이번 랭크에서 달성한 분야 안 모든 이정표(난이도×40)이다', () => {
  const stat = { rankIdx: 3, rankHours: 2.5, carryPts: 7 };
  const skills = [
    { items: [{ difficulty: 1, completed: true, completedAtRank: 3 }, { difficulty: 5, completed: true, completedAtRank: 1 }] },
    { items: [{ difficulty: 1, completed: true, completedAtRank: 3 }, { difficulty: 4, completed: false }] },
  ];
  assert.equal(domainRawPts(stat, skills), 7 + 25 + 80);
  assert.equal(domainPct(stat, skills), 100);
  assert.equal(canRankUp(stat, skills), true);
  assert.equal(canRankUp({ ...stat, rankIdx: 15 }, skills), false);
  assert.deepEqual(skills.map(completedCount), [2, 1]);
});

const bookBoard = () => normalizeSeasonBoard({
  season: { title: '겨울', endDate: '2027-02-28' },
  stats: [{ id: 'invest', name: '주식', emoji: '📈', color: '#6366f1', xp: 0, seasonXp: 0 }],
  skillBook: { invest: [{ id: 'sk-1', icon: '🔎', name: '기업 분석', rankIdx: 1, hours: 0, rankHours: 0, carryPts: 0, items: [{ id: 'm1', title: '리포트', difficulty: 2, completed: false }] }] },
});

test('분야에 연결한 기록·통제 활동의 시간은 연결한 날부터 분야 시간·수련치·XP로 쌓이고, 기록을 지우면 되돌린다', () => {
  const stat = b => b.stats[0];
  let board = setStatActivity(bookBoard(), 'invest', 'ctl-1', '2026-12-16');
  assert.deepEqual([stat(board).activityId, stat(board).linkedFrom, stat(board).syncedHours], ['ctl-1', '2026-12-16', 0]);
  assert.equal(setStatActivity(board, 'invest', 'ctl-1', '2026-12-17'), board, '같은 활동이면 그대로');
  const blocks = [
    { date: '2026-12-15', activityId: 'ctl-1', kind: 'control', startMin: 0, endMin: 600 }, // 연결 전날
    { date: '2026-12-16', activityId: 'ctl-1', kind: 'control', startMin: 600, endMin: 690 },
    { date: '2026-12-17', activityId: 'other', startMin: 0, endMin: 60 },
  ];
  board = syncStatRecords(board, blocks);
  assert.deepEqual([stat(board).syncedHours, stat(board).xp, stat(board).hours, stat(board).rankHours], [1.5, 23, 1.5, 1.5]);
  assert.equal(syncStatRecords(board, blocks), board, '새 기록이 없으면 그대로');
  assert.deepEqual(stat(normalizeSeasonBoard(board)), stat(board), '저장했다 불러와도 연결이 남는다');
  board = syncStatRecords(board, blocks.slice(0, 1));
  assert.deepEqual([stat(board).syncedHours, stat(board).xp, stat(board).hours], [0, 0, 0]);
  board = setStatActivity(board, 'invest', '', '2026-12-18');
  assert.equal('activityId' in stat(board) || 'syncedHours' in stat(board), false);
  assert.equal(syncStatRecords(board, blocks), board, '연결을 끊으면 세지 않는다');
});

test('normalizeSeasonBoard: 하위 스킬에 걸어 둔 옛 활동 연결은 분야로 옮긴다', () => {
  const raw = { stats: [{ id: 'invest', name: '주식' }], skillBook: { invest: [{ id: 'sk-1', name: '기업 분석', rankIdx: 3, hours: 5, activityId: 'act-1', linkedFrom: '2026-12-19', syncedHours: 2, items: [] }] } };
  const st = normalizeSeasonBoard(raw).stats[0];
  assert.deepEqual([st.activityId, st.linkedFrom, st.syncedHours, st.hours, st.rankHours], ['act-1', '2026-12-19', 2, 2, 2], '연결로 들어온 시간은 분야 시간으로 남는다');
  assert.equal('activityId' in normalizeSeasonBoard(raw).skillBook.invest[0], false);
});

test('normalizeSeasonBoard: 하위 스킬 랭크를 쓰던 보드는 단일 분야면 스킬 랭크를 분야로 옮기고, 2단 분야는 새로 시작한다', () => {
  const old = { id: 'sk', name: '분석', rankIdx: 5, hours: 30, rankHours: 4, carryPts: 9, items: [{ id: 'm', title: 't', difficulty: 2, completed: true, completedAtRank: 5 }] };
  const board = normalizeSeasonBoard({ stats: [{ id: 'solo', name: '독서', kind: 'single' }, { id: 'two', name: '주식' }], skillBook: { solo: [old], two: [old] } });
  const [solo, two] = board.stats;
  assert.deepEqual([solo.rankIdx, solo.hours, solo.rankHours, solo.carryPts], [5, 30, 4, 9]);
  assert.deepEqual(board.skillBook.solo[0], { id: 'sk', icon: '', name: '분석', items: [{ id: 'm', title: 't', difficulty: 2, completed: true, completedAtRank: 5 }] });
  assert.deepEqual([two.rankIdx, two.hours, two.rankHours, two.carryPts], [1, 0, 0, 0]);
  assert.equal(board.skillBook.two[0].items[0].completedAtRank, 0, '달성 기록은 남기되 새 분야 랭크 수련치에는 넣지 않는다');
  assert.deepEqual(normalizeSeasonBoard(board), board, '한 번 옮긴 뒤에는 그대로');
});

test('분야 승급: 넘친 pt를 다음 랭크로 이월하고, 이월만으로 다음 랭크를 채우면 바로 또 승급할 수 있다', () => {
  let board = setStatActivity(bookBoard(), 'invest', 'act-1', '2026-12-16');
  board = syncStatRecords(board, [{ date: '2026-12-16', activityId: 'act-1', startMin: 0, endMin: 9 * 60 }]);
  board = setMilestoneDone(board, 'invest', 'sk-1', 'm1', true);
  const stat = () => board.stats[0];
  // F랭크(필요 50): 90 + ★2 80 = 170 pt
  assert.equal(domainRawPts(stat(), board.skillBook.invest), 170);
  assert.equal(stat().xp, 9 * 15 + 15);
  board = rankUpStat(board, 'invest', '2026-12-16');
  assert.deepEqual([stat().rankIdx, stat().rankHours, stat().carryPts, stat().hours], [2, 0, 120, 9]);
  assert.equal(domainRawPts(stat(), board.skillBook.invest), 120, '지난 랭크에서 달성한 이정표는 다시 세지 않는다');
  assert.deepEqual(board.seasonPromotions, [{ statId: 'invest', skillName: '주식', fromRank: 1, toRank: 2, date: '2026-12-16' }]);
  // E랭크(필요 70): 이월 120만으로 바로 승급, 남는 50 이월
  board = rankUpStat(board, 'invest', '2026-12-16');
  assert.deepEqual([stat().rankIdx, stat().carryPts], [3, 50]);
  // 못 채웠으면 그대로
  assert.equal(rankUpStat(board, 'invest', '2026-12-16'), board);
});

test('최고 랭크로 승급하면 이월 pt는 0이고, 승급 기록은 100개까지만 남는다', () => {
  const base = bookBoard();
  const board = {
    ...base,
    seasonPromotions: Array.from({ length: 100 }, (_, i) => ({ statId: 'invest', skillName: 'x', fromRank: 0, toRank: 1, date: String(i) })),
    stats: [{ ...base.stats[0], rankIdx: 14, carryPts: 1500 }],
  };
  const next = rankUpStat(board, 'invest', '2026-12-16');
  assert.deepEqual([next.stats[0].rankIdx, next.stats[0].carryPts], [15, 0]);
  assert.equal(next.seasonPromotions.length, 100);
  assert.equal(next.seasonPromotions.at(-1).toRank, 15);
});

test('이정표 체크는 15 XP를 주고, 복구하면 되돌려 반복해도 XP가 늘지 않는다', () => {
  let board = bookBoard();
  board = setMilestoneDone(board, 'invest', 'sk-1', 'm1', true);
  assert.equal(board.skillBook.invest[0].items[0].completedAtRank, 1);
  assert.equal(setMilestoneDone(board, 'invest', 'sk-1', 'm1', true), board);
  board = setMilestoneDone(board, 'invest', 'sk-1', 'm1', false);
  assert.equal(board.stats[0].xp, 0);
  assert.equal('completedAtRank' in board.skillBook.invest[0].items[0], false);
});

test('이정표를 퀘스트로 올리고, 퀘스트를 완료하면 이정표도 달성으로 표시된다', () => {
  let board = launchMilestoneQuest(bookBoard(), { statId: 'invest', skillId: 'sk-1', itemId: 'm1', tier: 'main', today: '2026-12-16' });
  const quest = board.activeQuests[0];
  assert.deepEqual([quest.tier, quest.statId, quest.title, quest.dueDate, quest.rewardXp, quest.emoji], ['main', 'invest', '리포트', '2027-02-28', 80, '🔎']);
  assert.equal(board.skillBook.invest[0].items[0].questId, quest.id);
  assert.equal(launchMilestoneQuest(bookBoard(), { statId: 'invest', skillId: 'sk-1', itemId: 'm1', tier: 'side', today: '2026-12-16' }).activeQuests[0].rewardXp, 80, '사이드여도 이정표 난이도(★2)대로 준다');
  assert.equal(launchMilestoneQuest(board, { statId: 'invest', skillId: 'sk-1', itemId: 'm1', tier: 'side', today: '2026-12-16' }), board, '이미 연동된 이정표는 다시 올리지 않는다');
  board = completeLinkedMilestone(board, quest.id);
  assert.deepEqual(board.skillBook.invest[0].items[0], { id: 'm1', title: '리포트', difficulty: 2, completed: true, completedAtRank: 1, questId: quest.id });
  assert.equal(completeLinkedMilestone(board, 'none'), board);
});

test('linkQuestToSkill: 새 이정표를 만들고, 다른 스킬로 옮기고, 끊으면 이정표만 남긴다', () => {
  let board = addSkill(bookBoard(), 'invest', '📊', '차트').board;
  const sk2 = board.skillBook.invest[1].id;
  board = linkQuestToSkill(board, { questId: 'q1', title: '보고서 3개', statId: 'invest', skillId: 'sk-1', difficulty: 4 });
  const made = board.skillBook.invest[0].items[1];
  assert.deepEqual([made.title, made.questId, made.difficulty], ['보고서 3개', 'q1', 4]);
  assert.equal(linkQuestToSkill(board, { questId: 'q1', title: 'x', statId: 'invest', skillId: 'sk-1', difficulty: 4 }), board, '같은 스킬이면 그대로');
  board = linkQuestToSkill(board, { questId: 'q1', title: 'x', statId: 'invest', skillId: sk2, difficulty: 4 });
  assert.equal(board.skillBook.invest[0].items.length, 1);
  assert.deepEqual(board.skillBook.invest[1].items, [made]);
  board = linkQuestToSkill(board, { questId: 'q1', title: 'x', statId: '', skillId: '', difficulty: 4 });
  assert.equal('questId' in board.skillBook.invest[1].items[0], false);
  assert.equal(board.skillBook.invest[1].items[0].title, '보고서 3개');
});

test('normalizeSeasonBoard: 옛 skillTrees 사용자는 노드를 이정표로 옮기고, kind·집중 분야를 정리한다', () => {
  const board = normalizeSeasonBoard({
    season: { title: '겨울', focusStatIds: ['a', 'ghost', 'a', 'b', 'c'] },
    stats: [{ id: 'a', name: '투자', emoji: '📈' }, { id: 'b', name: '운동', kind: 'single' }, { id: 'c', name: '기타', archived: true }, 'broken'],
    skillTrees: { a: [{ id: 'n1', title: '기초', status: 'done', rewardXp: 80 }, { id: 'n2', title: '심화', status: 'ready', rewardXp: 200, questId: 'q1' }] },
  });
  assert.deepEqual(board.stats.map(s => s.kind), ['multi', 'single', 'multi']);
  assert.deepEqual(board.season.focusStatIds, ['a', 'b']);
  assert.equal('skillTrees' in board, false);
  const [skill] = board.skillBook.a;
  assert.equal(skill.name, '투자');
  assert.deepEqual(skill.items, [
    { id: 'n1', title: '기초', difficulty: 2, completed: true, completedAtRank: 0 },
    { id: 'n2', title: '심화', difficulty: 5, completed: false, questId: 'q1' },
  ]);
  assert.equal(domainRawPts(board.stats[0], board.skillBook.a), 0, '옛 달성 노드는 이력으로만 남고 수련치를 부풀리지 않는다');
  assert.equal(board.skillBook.b[0].name, '운동');
  assert.deepEqual(board.skillBook.c, [], '2단 분야는 하위 스킬 없이 시작한다');
  assert.deepEqual(board.seasonPromotions, []);
  // skillBook이 있으면 skillTrees는 보지 않는다
  const kept = normalizeSeasonBoard({ stats: [{ id: 'a', name: '투자', rankIdx: 40, hours: -3 }], skillBook: { a: [{ id: 'sk', name: '분석', items: [{ id: 'm', title: 't', difficulty: 9, completed: true }] }] }, skillTrees: { a: [{ id: 'n1' }] } });
  assert.deepEqual([kept.stats[0].rankIdx, kept.stats[0].hours], [15, 0]);
  assert.deepEqual(kept.skillBook.a[0], { id: 'sk', icon: '', name: '분석', items: [{ id: 'm', title: 't', difficulty: 5, completed: true, completedAtRank: 15 }] });
});

test('addStat: 단일 분야는 이정표 없는 스킬 하나로, 2단 분야는 하위 스킬 없이 시작하고 저장 후에도 그대로다', () => {
  const { stat, board } = addStat(normalizeSeasonBoard({ stats: [] }), { name: ' 독서 ', emoji: '', color: '', kind: 'single' });
  assert.deepEqual([stat.name, stat.emoji, stat.kind, stat.xp, stat.archived, stat.rankIdx, stat.hours], ['독서', '✨', 'single', 0, false, 1, 0]);
  assert.equal(board.skillBook[stat.id].length, 1);
  assert.equal(board.skillBook[stat.id][0].name, '독서');
  assert.deepEqual(board.skillBook[stat.id][0].items, []);
  const multi = addStat(board, { name: '투자', kind: 'multi' });
  assert.deepEqual(multi.board.skillBook[multi.stat.id], []);
  assert.deepEqual(normalizeSeasonBoard(multi.board).skillBook[multi.stat.id], []);
  // 단일 분야의 스킬이 비어 저장돼 있으면 다시 만든다
  assert.equal(normalizeSeasonBoard({ stats: [stat], skillBook: { [stat.id]: [] } }).skillBook[stat.id][0].name, '독서');
});

test('convertStatToSingle: 하위 스킬이 1개 이하인 2단 분야만 단일 분야로 되돌리고 기록을 보존한다', () => {
  const skill = { id: 'sk', icon: '📈', name: '매크로', items: [{ id: 'm', title: '리포트', difficulty: 3, completed: true, completedAtRank: 4 }] };
  const board = normalizeSeasonBoard({
    stats: [{ id: 'one', name: '투자', emoji: '💰' }, { id: 'none', name: '언어', emoji: '🌍' }, { id: 'two', name: '음악' }, { id: 'solo', name: '독서', kind: 'single' }],
    skillBook: { one: [skill], none: [], two: [skill, { ...skill, id: 'sk2' }], solo: [skill] },
  });
  const one = convertStatToSingle(board, 'one');
  assert.equal(one.stats.find(s => s.id === 'one').kind, 'single');
  assert.deepEqual(one.skillBook.one, board.skillBook.one);
  const none = convertStatToSingle(board, 'none');
  assert.equal(none.stats.find(s => s.id === 'none').kind, 'single');
  assert.deepEqual(none.skillBook.none.map(sk => [sk.name, sk.icon, sk.items.length]), [['언어', '🌍', 0]]);
  assert.equal(convertStatToSingle(board, 'two'), board, '하위 스킬이 2개 이상이면 그대로');
  assert.equal(convertStatToSingle(board, 'solo'), board, '이미 단일 분야면 그대로');
  assert.equal(convertStatToSingle(board, 'ghost'), board);
});

test('moveStatOrder: 보관하지 않은 분야끼리 자리를 바꾸고 보관 분야는 제자리, 끝에서는 그대로다', () => {
  const board = normalizeSeasonBoard({ stats: [{ id: 'a' }, { id: 'x', archived: true }, { id: 'b' }, { id: 'c' }] });
  const ids = b => b.stats.map(s => s.id).join();
  assert.equal(ids(moveStatOrder(board, 'a', 1)), 'b,x,a,c');
  assert.equal(ids(moveStatOrder(board, 'c', -1)), 'a,x,c,b');
  assert.equal(moveStatOrder(board, 'a', -1), board);
  assert.equal(moveStatOrder(board, 'c', 1), board);
  assert.equal(moveStatOrder(board, 'x', 1), board);
});

test('난이도: ★1~★5는 퀘스트 40~200 XP, 이정표 40~200 pt이고, 보상 XP는 가장 가까운 난이도로 읽는다', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(questDifficultyXp), [40, 80, 120, 160, 200]);
  assert.deepEqual([1, 5].map(difficulty => milestonePts({ difficulty })), [40, 200]);
  assert.deepEqual([160, 80, 100, 300, 10, undefined].map(difficultyOfXp), [4, 2, 3, 5, 1, 2]);
});

test('updateSubSkill: 이름·이모지만 바꾸고 빈 값은 그대로 두며, 이정표는 보존한다', () => {
  const board = launchMilestoneQuest(bookBoard(), { statId: 'invest', skillId: 'sk-1', itemId: 'm1', tier: 'main', today: '2026-12-16' });
  const before = board.skillBook.invest[0];
  const next = updateSubSkill(board, 'invest', 'sk-1', { name: ' 재무 분석 ', icon: '📊' });
  assert.deepEqual(next.skillBook.invest[0], { ...before, name: '재무 분석', icon: '📊' });
  const blank = updateSubSkill(next, 'invest', 'sk-1', { name: '  ', icon: '' });
  assert.deepEqual([blank.skillBook.invest[0].name, blank.skillBook.invest[0].icon], ['재무 분석', '📊']);
  const noIcon = normalizeSeasonBoard({ stats: [{ id: 'a', emoji: '🎸' }], skillBook: { a: [{ id: 's', name: '기타' }] } });
  assert.equal(updateSubSkill(noIcon, 'a', 's', { name: '', icon: '' }).skillBook.a[0].icon, '🎸', '이모지가 없으면 분야 이모지를 쓴다');
  assert.equal(updateSubSkill(board, 'invest', 'ghost', { name: 'x', icon: '' }), board);
});

test('deleteSubSkill: 2단 분야의 하위 스킬만 지우고, 연동 퀘스트는 남아 완료해도 에러가 없다', () => {
  let board = normalizeSeasonBoard({
    ...bookBoard(),
    stats: [...bookBoard().stats, { id: 'solo', name: '독서', kind: 'single' }],
    skillBook: { ...bookBoard().skillBook, invest: [...bookBoard().skillBook.invest, { id: 'sk-2', name: '매크로' }] },
  });
  board = launchMilestoneQuest(board, { statId: 'invest', skillId: 'sk-1', itemId: 'm1', tier: 'main', today: '2026-12-16' });
  const quest = board.activeQuests[0];
  const next = deleteSubSkill(board, 'invest', 'sk-1');
  assert.deepEqual(next.skillBook.invest.map(sk => sk.id), ['sk-2']);
  assert.deepEqual(next.activeQuests, board.activeQuests, '연동 퀘스트는 그대로 남는다');
  assert.equal(completeLinkedMilestone(next, quest.id), next);
  assert.deepEqual(deleteSubSkill(deleteSubSkill(next, 'invest', 'sk-2'), 'invest', 'none').skillBook.invest, []);
  assert.equal(deleteSubSkill(board, 'solo', board.skillBook.solo[0].id), board, '단일 분야의 스킬은 지우지 않는다');
  assert.equal(deleteSubSkill(board, 'invest', 'ghost'), board);
  assert.equal(deleteSubSkill(board, 'ghost', 'sk-1'), board);
});

test('시즌은 종료일 다음 날부터 종료 상태다', () => {
  const season = { startDate: '2026-12-14', endDate: '2026-12-18' };
  assert.equal(seasonTimeMetrics(season, '2026-12-18').ended, false);
  assert.equal(seasonTimeMetrics(season, '2026-12-19').ended, true);
});

test('시즌 마무리: 결산은 기록으로 남고, 다음 시즌은 시즌 기록만 비운 채 남은 퀘스트를 나눠 옮긴다', () => {
  const quest = (id, extra) => ({ id, title: id, emoji: '📚', color: '#000', statId: 's1', mode: 'check', startDate: '2026-12-14', dueDate: '2026-12-18', subquests: [], ...extra });
  const board = normalizeSeasonBoard({
    season: { number: 1, title: '기말고사', startDate: '2026-12-14', endDate: '2026-12-18', compass: { toward: ' 만드는 사람 ', avoid: 3, other: 'x' } },
    stats: [{ id: 's1', emoji: '📚', name: '공부', color: '#111', kind: 'single', xp: 250, seasonXp: 90 }],
    seasonPromotions: [{ statId: 's1', skillName: '공부', fromRank: 1, toRank: 2, date: '2026-12-16' }],
    activeQuests: [quest('keep'), quest('later', { dueDate: '2027-01-10' }), quest('drop')],
    completedQuests: [quest('done')],
    vault: [{ id: 'v1', title: '기존' }],
    sharedQuestIds: ['keep', 'drop'],
  });

  const record = seasonRecord(board, {}, '2026-12-19');
  assert.deepEqual([record.number, record.title, record.closedOn], [1, '기말고사', '2026-12-19']);
  assert.deepEqual(record.compass, { toward: '만드는 사람', avoid: '', keep: '' });
  assert.deepEqual(record.quests.map(q => [q.id, q.cleared]), [['keep', false], ['later', false], ['drop', false], ['done', true]]);
  assert.deepEqual([record.stats[0].seasonXp, record.promotions[0].emoji], [90, '📚']);

  const next = startNextSeason(board, { title: '겨울방학', startDate: '2026-12-19', endDate: '2027-02-28', focusStatIds: ['s1'], compass: { toward: '끝내는 사람' }, vaultQuestIds: ['drop'] });
  assert.deepEqual(next.season, { number: 2, title: '겨울방학', startDate: '2026-12-19', endDate: '2027-02-28', focusStatIds: ['s1'], compass: { toward: '끝내는 사람', avoid: '', keep: '' } });
  assert.deepEqual([next.completedQuests, next.seasonPromotions], [[], []]);
  assert.deepEqual([next.stats[0].xp, next.stats[0].seasonXp], [250, 0]);
  assert.equal(next.skillBook, board.skillBook);
  assert.deepEqual(next.activeQuests.map(q => [q.id, q.dueDate]), [['keep', '2027-02-28'], ['later', '2027-01-10']]);
  assert.deepEqual(next.vault.map(v => v.title), ['기존', 'drop']);
  assert.deepEqual(next.sharedQuestIds, ['keep']);
});

test('퀘스트 완료·보관·복구·승격은 다른 기기에서 먼저 했으면 보드를 그대로 둬 두 번 적용하지 않는다', () => {
  const board = normalizeSeasonBoard({
    season: { number: 1, endDate: '2027-02-28' },
    stats: [{ id: 's1', name: '공부', emoji: '📚', color: '#111111', kind: 'multi', rankIdx: 1, xp: 0, seasonXp: 0 }],
    activeQuests: [{ id: 'q1', title: '강의', statId: 's1', rewardXp: 120, subquests: [{ id: 'a', done: true }] }],
    vault: [{ id: 'v1', title: '기타', statId: 's1' }],
  });
  const done = completeQuest(board, 'q1', {}, '2026-12-31');
  assert.deepEqual([done.stats[0].xp, done.activeQuests, done.completedQuests[0].id, done.completedQuests[0].completedAt], [120, [], 'q1', '2026-12-31']);
  assert.equal(completeQuest(done, 'q1', {}, '2026-12-31'), done);
  const restored = restoreCompletedQuest(done, 'q1');
  assert.deepEqual([restored.activeQuests.map(q => q.id), restored.completedQuests], [['q1'], []]);
  assert.equal(restoreCompletedQuest(restored, 'q1'), restored);
  const moved = moveQuestToVault(board, 'q1', 7);
  assert.deepEqual([moved.activeQuests, moved.vault.map(v => v.id)], [[], ['v1', 'v-7']]);
  assert.equal(moveQuestToVault(moved, 'q1', 8), moved);
  const promoted = promoteVaultItem(board, 'v1', { tier: 'side', today: '2026-12-31', now: 9 });
  assert.deepEqual([promoted.vault, promoted.activeQuests[1].id, promoted.activeQuests[1].tier, promoted.activeQuests[1].dueDate, promoted.activeQuests[1].color], [[], 'q-9', 'side', '2027-02-28', '#111111']);
  assert.equal(promoteVaultItem(promoted, 'v1', { tier: 'main', today: '2026-12-31', now: 10 }), promoted);
});
