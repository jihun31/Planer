// 친구 그룹 정산·자동 인증·실시간 공부 현황·문서 빌더 단위 테스트
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PET_IDS } from '../src/features/pet/petModel.mjs';
import { planItemsOf, planLine } from '../src/features/groups/planLabels.mjs';
import { FINE_AMOUNT, buildViews, settleUser } from '../src/features/tonkatsu/tonkatsuCore.mjs';
import { MAX_FINE_ADJUST, applyFineAdjustments, canCheckInDate, computeGroupLedger, computeMemberSettlement, latestSettledDate } from '../src/features/groups/groupSettlement.mjs';
import { buildFineChart, markOrder, memberMark } from '../src/features/groups/fineChart.mjs';
import { findAutoCheckInCandidates, findAutoCheckInRevocations, studyMinutesForDate } from '../src/features/groups/studyAutoCheckIn.mjs';
import {
  FRIEND_COLORS,
  STALE_PRESENCE_MS,
  effectiveMemberPresence,
  formatStudyClock,
  formatStudyMinutes,
  friendSwatch,
  kstDayStartMs,
  recentDailyMinutes,
  sharedPetOf,
  sharedWeekOf,
  sortPresenceBoard,
  swatchBackground,
} from '../src/features/groups/presenceModel.mjs';
import {
  fineAdjustmentDoc,
  fineAmountError,
  displayNameError,
  friendCheckInDoc,
  friendPlanDoc,
  friendPlanInputError,
  groupNameError,
  inviteCodeError,
  normalizeInviteCode,
  presenceDoc,
} from '../src/features/groups/groupWrites.mjs';

const kstMs = (isoKst) => Date.parse(`${isoKst}+09:00`);

test('settleUser matches TonkatsuBot rules (Daily/Routine/Weekly/Monthly/OneTime/Limit/Rest)', () => {
  const members = [{ id: 'u1', displayName: '민수' }];
  const plans = [
    { id: 'p-daily', ownerId: 'u1', category: 'Daily', content: '영단어', startDate: '2026-11-01', status: 'active' },
    { id: 'p-routine', ownerId: 'u1', category: 'Routine', content: '헬스', days: ['월', '수'], startDate: '2026-11-01', status: 'active' },
    { id: 'p-weekly', ownerId: 'u1', category: 'Weekly', content: '알고리즘', count: 3, startDate: '2026-11-02', status: 'active' },
    { id: 'p-limit', ownerId: 'u1', category: 'Limit', content: '야식', period: 'day', limit: 1, startDate: '2026-11-01', status: 'active' },
    { id: 'p-goal', ownerId: 'u1', category: 'OneTime', content: '원서접수', deadline: '2026-11-05', startDate: '2026-11-01', status: 'active' },
  ];
  // 2026-11-02 = 월요일, 2026-11-08 = 일요일, 2026-11-09 = 월요일(주간결산)
  const checkIns = [
    { planId: 'p-daily', ownerId: 'u1', date: '2026-11-02' },
    { planId: 'p-routine', ownerId: 'u1', date: '2026-11-02' },
    { planId: 'p-weekly', ownerId: 'u1', date: '2026-11-02' },
    // 11-03 휴식권 사용, 하지만 야식 2회로 제한 초과!
    { planId: 'p-limit', ownerId: 'u1', date: '2026-11-03' },
    { planId: 'p-limit', ownerId: 'u1', date: '2026-11-03' },
  ];
  const offDays = [
    { ownerId: 'u1', type: 'rest', date: '2026-11-03' },
    { ownerId: 'u1', type: 'rest', date: '2026-11-04' },
  ];
  const views = buildViews({ plans, checkIns, offDays, members });

  // 11-02 정산 (11-03 실행): 일일·요일 모두 완료 → 벌금 없음
  assert.deepEqual(settleUser(views.u1, '2026-11-03'), { fined: false, kind: null, details: [] });
  // 11-03 정산 (11-04 실행): 휴식이지만 제한 초과(2/1) → 휴식으로 못 봐줌, 벌금 1건!
  assert.deepEqual(settleUser(views.u1, '2026-11-04'), {
    fined: true,
    kind: 'fine',
    details: ['[제한]야식(어제 2/1회)'],
  });
  // 11-04 정산 (11-05 실행): 미인증이지만 휴식권으로 면제
  assert.equal(settleUser(views.u1, '2026-11-05').fined, false);
  assert.equal(settleUser(views.u1, '2026-11-05').kind, 'rest');
  // 11-05 정산 (11-06 실행): 일일 + 목표 마감 미달 → 둘 다 사유에 포함되지만 벌금은 하루 1건
  const day5 = settleUser(views.u1, '2026-11-06');
  assert.equal(day5.fined, true);
  assert.deepEqual(day5.details, ['[일일]영단어', '[목표]원서접수']);
  // 11-08(일) 정산 (11-09 월요일 실행): 주간 목표 3회 - 휴식 2일 = 1회, 1회 완료 → 주간 통과! 일일만 미달
  const weekEnd = settleUser(views.u1, '2026-11-09');
  assert.equal(weekEnd.fined, true);
  assert.deepEqual(weekEnd.details, ['[일일]영단어']);
});

test('latestSettledDate and canCheckInDate align exactly at 05:00 and 12:00 KST', () => {
  // 11-29 04:59 KST → baseDate=11-28, 어제(11-27)는 이미 11-28 12:00에 마감됨
  assert.equal(latestSettledDate(kstMs('2026-11-29T04:59:00')), '2026-11-27');
  assert.equal(canCheckInDate('2026-11-28', kstMs('2026-11-29T04:59:00')), true);
  assert.equal(canCheckInDate('2026-11-27', kstMs('2026-11-29T04:59:00')), false);

  // 11-29 05:00 KST → baseDate=11-29, 어제(11-28)는 낮 12시 전이라 아직 유예 중!
  assert.equal(latestSettledDate(kstMs('2026-11-29T05:00:00')), '2026-11-27');
  assert.equal(canCheckInDate('2026-11-28', kstMs('2026-11-29T05:00:00')), true);
  assert.equal(canCheckInDate('2026-11-29', kstMs('2026-11-29T05:00:00')), true);

  // 11-29 11:59:59 KST → 아직 어제(11-28) 인증 가능, 정산 마감은 11-27
  assert.equal(latestSettledDate(kstMs('2026-11-29T11:59:59')), '2026-11-27');
  assert.equal(canCheckInDate('2026-11-28', kstMs('2026-11-29T11:59:59')), true);

  // 11-29 12:00:00 KST → 어제(11-28) 영구 동결, 정산 마감 11-28!
  assert.equal(latestSettledDate(kstMs('2026-11-29T12:00:00')), '2026-11-28');
  assert.equal(canCheckInDate('2026-11-28', kstMs('2026-11-29T12:00:00')), false);
  assert.equal(canCheckInDate('2026-11-29', kstMs('2026-11-29T12:00:00')), true);
});

test('computeMemberSettlement preserves past fines after plan deletion and blocks Limit deletion dodge', () => {
  const plans = [
    // 11-20 등록, 11-23에 삭제 → 11-20, 11-21, 11-22는 정산 대상, 11-23부터는 제외
    { id: 'p1', ownerId: 'u1', category: 'Daily', content: '운동', startDate: '2026-11-20', status: 'deleted', deletedDate: '2026-11-23' },
    // 11-23 하루 제한 1회 계획: 11-23에 2회 기록 후 당일 삭제해도 벌금 유지!
    { id: 'p2', ownerId: 'u1', category: 'Limit', content: '몬스터', period: 'day', limit: 1, startDate: '2026-11-23', status: 'deleted', deletedDate: '2026-11-23' },
  ];
  const checkIns = [
    { planId: 'p1', ownerId: 'u1', date: '2026-11-20' },
    // 11-21 미인증 (+3,000), 11-22 미인증 (+3,000)
    { planId: 'p2', ownerId: 'u1', date: '2026-11-23' },
    { planId: 'p2', ownerId: 'u1', date: '2026-11-23' },
  ];
  const res = computeMemberSettlement({ plans, checkIns, offDays: [], ownerId: 'u1', endDate: '2026-11-25' });
  assert.deepEqual(res.events.map((e) => e.date), ['2026-11-21', '2026-11-22', '2026-11-23']);
  assert.equal(res.totalFines, FINE_AMOUNT * 3);
});

test('computeGroupLedger totals fines per member and lists only fine entries, newest first', () => {
  const ledger = computeGroupLedger({
    members: [
      { uid: 'a', displayName: '앨리스', status: 'active' },
      { uid: 'b', displayName: '밥', status: 'left' },
    ],
    plans: [
      { id: 'p1', ownerId: 'a', category: 'Daily', content: '독서', startDate: '2026-11-20', status: 'active' },
      { id: 'p2', ownerId: 'b', category: 'Daily', content: '운동', startDate: '2026-11-22', status: 'active' },
    ],
    checkIns: [{ planId: 'p1', ownerId: 'a', date: '2026-11-20' }],
    offDays: [],
    endDate: '2026-11-22', // 앨리스 11-21, 11-22 미인증 = 6,000원, 밥 11-22 미인증 = 3,000원
  });
  assert.equal(ledger.byMember.a.totalFines, 6000);
  assert.equal(ledger.byMember.b.totalFines, 3000);
  assert.equal(ledger.byMember.b.status, 'left');
  assert.equal('balance' in ledger.byMember.a, false);
  assert.deepEqual(ledger.entries.map((e) => [e.date, e.uid, e.amount]), [
    ['2026-11-22', 'a', 3000],
    ['2026-11-22', 'b', 3000],
    ['2026-11-21', 'a', 3000],
  ]);
  assert.equal(ledger.entries[0].reason, '[일일]독서');
});

test('computeGroupLedger applies edited and deleted fines to totals, entries and the chart', () => {
  const input = {
    members: [{ uid: 'a', displayName: '앨리스', status: 'active' }, { uid: 'b', displayName: '밥', status: 'active' }],
    plans: [
      { id: 'p1', ownerId: 'a', category: 'Daily', content: '독서', startDate: '2026-11-20', status: 'active' },
      { id: 'p2', ownerId: 'b', category: 'Daily', content: '운동', startDate: '2026-11-22', status: 'active' },
    ],
    checkIns: [{ planId: 'p1', ownerId: 'a', date: '2026-11-20' }],
    offDays: [],
    endDate: '2026-11-22',
  };
  const base = computeGroupLedger(input);
  assert.deepEqual(base.entries.map((e) => e.id), ['settle_2026-11-22_a', 'settle_2026-11-22_b', 'settle_2026-11-21_a']);

  const ledger = computeGroupLedger({
    ...input,
    fineAdjustments: [
      { id: 'settle_2026-11-21_a', amount: 1000 }, // 고침
      { id: 'settle_2026-11-22_b', amount: 0 }, // 지움
      { id: 'settle_2026-11-30_a', amount: 9999 }, // 아직 없는 벌금은 무시
      { id: 'settle_2026-11-22_a', amount: 'x' }, // 잘못된 값은 무시
    ],
  });
  assert.equal(ledger.byMember.a.totalFines, 4000);
  assert.equal(ledger.byMember.b.totalFines, 0);
  assert.deepEqual(ledger.byMember.b.events, []);
  assert.deepEqual(ledger.entries.map((e) => [e.id, e.amount, Boolean(e.edited)]), [
    ['settle_2026-11-22_a', 3000, false],
    ['settle_2026-11-21_a', 1000, true],
  ]);
  assert.equal(ledger.entries[1].baseAmount, 3000);
  assert.equal('baseAmount' in ledger.entries[0], false);

  const chart = buildFineChart({ ledger, members: input.members, today: '2026-11-22' });
  assert.equal(chart.total, 4000);
  assert.deepEqual(chart.values, [1000, 4000]);
  assert.equal(chart.members.find((m) => m.id === 'b').total, 0);

  // 고친 것이 없으면 원래 배열을 그대로 돌려준다
  assert.equal(applyFineAdjustments(base.byMember.a.events, []), base.byMember.a.events);
});

test('fine edit input and document match the rules (1원~MAX, 0 = 지우기)', () => {
  assert.equal(fineAmountError(5000), '');
  assert.equal(fineAmountError(MAX_FINE_ADJUST), '');
  assert.match(fineAmountError(0), /지우기/);
  assert.match(fineAmountError(MAX_FINE_ADJUST + 1), /까지/);
  assert.match(fineAmountError(NaN), /숫자/);
  assert.deepEqual(Object.keys(fineAdjustmentDoc(0, 'ts')).sort(), ['amount', 'updatedAt']);
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  const block = rules.slice(rules.indexOf('match /fineAdjustments/'));
  assert.match(block, new RegExp(`request\\.resource\\.data\\.amount <= ${MAX_FINE_ADJUST}\\b`));
});

test('buildFineChart makes daily cumulative steps from the first fine to today', () => {
  const ledger = {
    byMember: {
      a: { uid: 'a', displayName: '앨리스', status: 'active' },
      b: { uid: 'b', displayName: '밥', status: 'left' },
      c: { uid: 'c', displayName: '찰리', status: 'active' },
    },
    entries: [
      { id: 'f3', uid: 'a', date: '2026-11-24', amount: 3000, reason: 'x' },
      { id: 'f2', uid: 'b', date: '2026-11-23', amount: 3000, reason: 'x' },
      { id: 'f1', uid: 'a', date: '2026-11-21', amount: 3000, reason: 'x' },
    ],
  };
  const members = [
    { uid: 'b', joinedDate: '2026-11-02' },
    { uid: 'a', joinedDate: '2026-11-01' },
    { uid: 'c', joinedDate: '2026-11-02' },
  ];
  const chart = buildFineChart({ ledger, members, today: '2026-11-25' });
  assert.deepEqual(chart.days, ['2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25']);
  assert.equal(chart.total, 9000);
  assert.deepEqual(chart.values, [3000, 3000, 6000, 9000, 9000]);
  // 표식은 가입 순(a → b → c)으로 사람에게 붙는다. 0원 멤버(찰리)도 선을 가진다.
  assert.deepEqual(chart.members.map((m) => [m.id, m.total, m.left]), [['a', 6000, false], ['b', 3000, true], ['c', 0, false]]);
  assert.deepEqual(chart.members[0].values, [3000, 3000, 3000, 6000, 6000]);
  assert.deepEqual(chart.members[2].values, [0, 0, 0, 0, 0]);
  assert.deepEqual(chart.members.map((m) => m.color), [memberMark(0).color, memberMark(1).color, memberMark(2).color]);

  const empty = buildFineChart({ ledger: { byMember: ledger.byMember, entries: [] }, members, today: '2026-11-25' });
  assert.deepEqual(empty.days, []);
  assert.equal(empty.total, 0);
});

test('fine chart marks stay with the person and differ for up to 30 members', () => {
  const marks = Array.from({ length: 30 }, (_, i) => memberMark(i));
  assert.equal(new Set(marks.map((m) => `${m.color}|${m.shape}|${m.dash}`)).size, 30);
  // 같은 색끼리는 모양 또는 선 무늬가 다르다.
  for (let i = 0; i < 30; i += 1) {
    for (let j = i + 1; j < 30; j += 1) {
      if (marks[i].color !== marks[j].color) continue;
      assert.ok(marks[i].shape !== marks[j].shape || marks[i].dash !== marks[j].dash);
    }
  }
  // 미리보기와 같은 앞 4명의 무늬
  assert.deepEqual(marks.slice(0, 4).map((m) => [m.shape, m.dash]), [['circle', ''], ['square', '9 4'], ['triangle', '3 3'], ['diamond', '13 4 3 4']]);
  // 가입일 → 가입 시각 → uid 순, 멤버 문서가 없는 계획 주인은 뒤로
  const order = markOrder(
    [{ uid: 'z', joinedDate: '2026-11-01', joinedAt: { toMillis: () => 20 } }, { uid: 'y', joinedDate: '2026-11-01', joinedAt: { toMillis: () => 10 } }],
    ['z', 'ghost', 'y']
  );
  assert.deepEqual(order, ['y', 'z', 'ghost']);
});

test('studyAutoCheckIn computes union study minutes, ignores future time, and detects auto check-in candidates', () => {
  const activities = [{ id: 'act-algo', name: '알고리즘' }, { id: 'act-eng', name: '영어' }];
  // 2026-11-29 11:00 KST (08:00 KST 기준 +180분)
  const now = kstMs('2026-11-29T11:00:00');
  const blocks = [
    // 오늘 09:00~10:00 (60~120) 알고리즘 60분 + 겹치는 09:30~10:30 (90~150) 영어 → 전체 합집합 90분
    { id: 'b1', kind: 'study', date: '2026-11-29', startMin: 60, endMin: 120, activityId: 'act-algo' },
    { id: 'b2', kind: 'study', date: '2026-11-29', startMin: 90, endMin: 150, activityId: 'act-eng' },
    // 미래 블록 12:00~14:00 (240~360): 현재 11:00이므로 포함되면 안 됨
    { id: 'b3', kind: 'study', date: '2026-11-29', startMin: 240, endMin: 360, activityId: 'act-algo' },
    // 통제 블록은 학습 시간에서 제외
    { id: 'b4', kind: 'control', date: '2026-11-29', startMin: 0, endMin: 60, activityId: 'act-algo' },
    // 어제(11-28) 알고리즘 70분
    { id: 'b5', kind: 'study', date: '2026-11-28', startMin: 60, endMin: 130, activityId: 'act-algo' },
  ];

  assert.equal(studyMinutesForDate({ blocks, activities, date: '2026-11-29', now }), 90);
  assert.equal(studyMinutesForDate({ blocks, activities, date: '2026-11-29', now, activityId: 'act-algo' }), 60);
  assert.equal(studyMinutesForDate({ blocks, activities, date: '2026-11-28', now, activityId: 'act-algo' }), 70);

  const plans = [
    { id: 'p-all', ownerId: 'u1', category: 'Daily', content: '총 공부 90분', verifyMode: 'study', targetMinutes: 90, activityId: null, startDate: '2026-11-28', status: 'active' },
    { id: 'p-algo', ownerId: 'u1', category: 'Daily', content: '알고리즘 60분', verifyMode: 'study', targetMinutes: 60, activityId: 'act-algo', startDate: '2026-11-28', status: 'active' },
    { id: 'p-hard', ownerId: 'u1', category: 'Daily', content: '알고리즘 120분', verifyMode: 'study', targetMinutes: 120, activityId: 'act-algo', startDate: '2026-11-28', status: 'active' },
    { id: 'p-manual', ownerId: 'u1', category: 'Daily', content: '양심', verifyMode: 'manual', startDate: '2026-11-28', status: 'active' },
  ];
  // 11:00 KST라 어제(11-28)도 아직 마감 전! p-algo는 어제(70분)·오늘(60분) 둘 다 후보, p-all은 오늘(90분)만 후보
  const cands = findAutoCheckInCandidates({ plans, checkIns: [], offDays: [], ownerId: 'u1', blocks, activities, now });
  assert.deepEqual(
    cands.map((c) => `${c.plan.id}@${c.date}:${c.achievedMinutes}`).sort(),
    ['p-algo@2026-11-28:70', 'p-algo@2026-11-29:60', 'p-all@2026-11-29:90']
  );

  // 12:05 KST가 되면 어제(11-28)는 마감되어 후보에서 빠짐
  const afterNoon = findAutoCheckInCandidates({
    plans, checkIns: [], offDays: [], ownerId: 'u1', blocks, activities, now: kstMs('2026-11-29T12:05:00'),
  });
  assert.ok(afterNoon.every((c) => c.date === '2026-11-29'));
});

test('findAutoCheckInRevocations cancels auto check-ins that fell below target after blocks were removed', () => {
  const now = kstMs('2026-11-29T11:00:00');
  const plans = [
    { id: 'p-all', ownerId: 'u1', category: 'Daily', content: '공부 90분', verifyMode: 'study', targetMinutes: 90, activityId: null, startDate: '2026-11-20', status: 'active' },
    { id: 'p-manual', ownerId: 'u1', category: 'Daily', content: '양심', verifyMode: 'manual', startDate: '2026-11-20', status: 'active' },
  ];
  const checkIns = [
    { id: 'p-all_2026-11-29', planId: 'p-all', ownerId: 'u1', date: '2026-11-29', source: 'auto', achievedMinutes: 120 },
    { id: 'p-all_2026-11-27', planId: 'p-all', ownerId: 'u1', date: '2026-11-27', source: 'auto', achievedMinutes: 120 },
    { id: 'p-manual_2026-11-29', planId: 'p-manual', ownerId: 'u1', date: '2026-11-29', source: 'manual' },
  ];
  const enough = [{ id: 'b1', kind: 'study', date: '2026-11-29', startMin: 0, endMin: 120 }];
  assert.deepEqual(findAutoCheckInRevocations({ plans, checkIns, ownerId: 'u1', blocks: enough, now }), []);
  // 블록을 지워 30분만 남으면 오늘 자동 인증만 취소 (마감된 11-27·양심 인증은 그대로)
  const shrunk = [{ id: 'b1', kind: 'study', date: '2026-11-29', startMin: 0, endMin: 30 }];
  const revoked = findAutoCheckInRevocations({ plans, checkIns, ownerId: 'u1', blocks: shrunk, now });
  assert.deepEqual(revoked.map((r) => `${r.checkInId}:${r.achievedMinutes}`), ['p-all_2026-11-29:30']);
});

test('presenceModel handles live ticking, stale heartbeat, 5AM reset, and board sorting', () => {
  const today = '2026-11-29';
  const now = kstMs('2026-11-29T15:00:00');
  const live = effectiveMemberPresence(
    {
      baseDate: today,
      studying: true,
      sessionStartedAt: now - 125 * 1000, // 2분 5초 전 시작
      activityName: '알고리즘',
      activityColor: '#2563eb',
      todayBaseMinutes: 60,
      heartbeatAt: now - 60 * 1000, // 1분 전 생존 신호
    },
    today,
    now
  );
  assert.equal(live.studying, true);
  assert.equal(live.sessionSeconds, 125);
  assert.equal(live.totalSeconds, 3725);
  assert.equal(formatStudyClock(live.totalSeconds), '01:02:05');
  assert.equal(formatStudyMinutes(95), '1시간 35분');

  // 6분 이상 heartbeat 끊김 → 유령 공부 차단
  const stale = effectiveMemberPresence(
    { baseDate: today, studying: true, sessionStartedAt: now - 7200e3, todayBaseMinutes: 30, heartbeatAt: now - STALE_PRESENCE_MS - 1000 },
    today,
    now
  );
  assert.equal(stale.studying, false);
  assert.equal(stale.stale, true);
  assert.equal(stale.totalSeconds, 1800);

  // 날짜 바뀜(새벽 5시 이후 어제 기록) → 0초
  const yesterdayDoc = effectiveMemberPresence(
    { baseDate: '2026-11-28', studying: true, sessionStartedAt: kstDayStartMs(today) - 1000, todayBaseMinutes: 120, heartbeatAt: now },
    today,
    now
  );
  assert.equal(yesterdayDoc.studying, false);
  assert.equal(yesterdayDoc.totalSeconds, 0);

  const sorted = sortPresenceBoard([
    { member: { displayName: '다혜' }, presence: { studying: false, totalSeconds: 7200 } },
    { member: { displayName: '민수' }, presence: { studying: true, totalSeconds: 1800 } },
    { member: { displayName: '지수' }, presence: { studying: true, totalSeconds: 5400 } },
  ]);
  assert.deepEqual(sorted.map((x) => x.member.displayName), ['지수', '민수', '다혜']);
});

test('groupWrites validation and document builders match rules', () => {
  assert.equal(groupNameError(''), '그룹 이름을 입력해 주세요.');
  assert.equal(groupNameError('빡공방'), null);
  assert.equal(displayNameError(''), '표시 이름을 입력해 주세요.');
  assert.equal(normalizeInviteCode('abcd-2345'), 'ABCD2345');
  assert.equal(inviteCodeError('abcd-2345'), null);
  assert.equal(inviteCodeError('ABCD0000'), '8자리 초대 코드를 정확히 입력해 주세요.');
  assert.equal(friendPlanInputError({ category: 'Daily', content: '공부', verifyMode: 'study', targetMinutes: 60 }), null);
  assert.equal(friendPlanInputError({ category: 'Daily', content: '공부', verifyMode: 'study', targetMinutes: 1 }), null);
  assert.notEqual(friendPlanInputError({ category: 'Daily', content: '공부', verifyMode: 'study', targetMinutes: 0 }), null);

  const plan = friendPlanDoc('u1', { category: 'Daily', content: ' 공부 ', verifyMode: 'study', targetMinutes: 60, activityId: null }, '2026-11-29', 'TS');
  assert.deepEqual(plan, {
    ownerId: 'u1', category: 'Daily', content: '공부', verifyMode: 'study',
    targetMinutes: 60, activityId: null, activityName: '전체 학습',
    startDate: '2026-11-29', status: 'active', createdAt: 'TS', updatedAt: 'TS',
  });
  const check = friendCheckInDoc({ id: 'p1', category: 'Daily', verifyMode: 'study' }, 'u1', '2026-11-29', 'TS', { achievedMinutes: 75 });
  assert.equal(check.id, 'p1_2026-11-29');
  assert.equal(check.data.source, 'auto');
  assert.equal(check.data.achievedMinutes, 75);

  const pres = presenceDoc({ uid: 'u1', baseDate: '2026-11-29', studying: true, sessionStartedAt: 1000, activityName: '수학', activityColor: '#123456', todayBaseMinutes: 45, ts: 'TS' });
  assert.equal(pres.studying, true);
  assert.equal(pres.activityColor, '#123456');
});

test('presenceDoc shares only pet type and stage (0~5), null when the pet is off', () => {
  const base = { uid: 'u1', baseDate: '2026-11-29', studying: false, todayBaseMinutes: 30, ts: 'TS' };
  const withPet = presenceDoc({ ...base, pet: { type: 'owl', stage: 3 } });
  assert.equal(withPet.petType, 'owl');
  assert.equal(withPet.petStage, 3);
  assert.equal(presenceDoc({ ...base, pet: { type: 'cat', stage: 9 } }).petStage, 5);
  assert.equal(presenceDoc({ ...base, pet: { type: 'cat', stage: -2 } }).petStage, 0);
  for (const pet of [null, undefined, { type: 'unicorn', stage: 2 }]) {
    const doc = presenceDoc({ ...base, pet });
    assert.equal(doc.petType, null);
    assert.equal(doc.petStage, null);
  }
  // 목표 시간·달성률은 저장하지 않는다.
  assert.deepEqual(Object.keys(withPet).filter((k) => k.startsWith('pet')).sort(), ['petStage', 'petType']);
});

test('firestore.rules presence petType list is PET_IDS plus the retired plant·fire that old apps still share', () => {
  const rules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const match = /petType in \[([^\]]+)\]/.exec(rules);
  assert.ok(match, 'presence rule must list allowed petType values');
  const listed = match[1].split(',').map((s) => s.trim().replace(/^'|'$/g, ''));
  assert.deepEqual(listed, [...PET_IDS, 'plant', 'fire']);
});

test('sharedPetOf shows a friend pet, 0단계 for another day, null for pet off or old app', () => {
  const today = '2026-11-29';
  const owl = sharedPetOf({ baseDate: today, petType: 'owl', petStage: 5 }, today);
  assert.equal(owl.pet, 'owl');
  assert.equal(owl.stage, 5);
  assert.equal(owl.stageName, '별밤 완성');
  assert.equal(sharedPetOf({ baseDate: '2026-11-28', petType: 'owl', petStage: 5 }, today).stage, 0);
  assert.equal(sharedPetOf({ baseDate: today, petType: 'plant', petStage: 0 }, today), null); // 없앤 펫은 프로필 사진으로
  assert.equal(sharedPetOf({ baseDate: today, petType: 'redpanda', petStage: 0 }, today).stageName, '가지 위 낮잠');
  assert.equal(sharedPetOf({ baseDate: today, petType: null, petStage: null }, today), null);
  assert.equal(sharedPetOf({ baseDate: today, todayBaseMinutes: 30 }, today), null); // 이전 버전 앱
  assert.equal(sharedPetOf(undefined, today), null);
});

test('recentDailyMinutes shares 7 days (oldest → baseDate) from learning stats, today from todayMinutes', () => {
  const days = { '2026-11-23': { minutes: 999 }, '2026-11-24': { minutes: 30 }, '2026-11-28': { minutes: 2000 }, '2026-11-29': { minutes: 10 } };
  assert.deepEqual(recentDailyMinutes(days, '2026-11-30', 45), [30, 0, 0, 0, 1440, 10, 45]);
  assert.deepEqual(recentDailyMinutes({}, '2026-11-30', 0), [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(recentDailyMinutes(undefined, '2026-11-30', 45), null); // 학습 기록을 아직 못 읽음
  assert.equal(recentDailyMinutes(days, 'bad', 45), null);
  // 월이 바뀌는 날짜도 이어진다.
  assert.deepEqual(recentDailyMinutes({ '2026-11-30': { minutes: 60 } }, '2026-12-02', 5), [0, 0, 0, 0, 60, 0, 5]);
});

test('presenceDoc stores recentMinutes as 7 ints whose last day equals todayBaseMinutes, null when unknown', () => {
  const base = { uid: 'u1', baseDate: '2026-11-30', studying: false, todayBaseMinutes: 45, ts: 'TS' };
  assert.deepEqual(presenceDoc({ ...base, recentMinutes: [10, 20, 30, 40, 50, 60, 0] }).recentMinutes, [10, 20, 30, 40, 50, 60, 45]);
  assert.deepEqual(presenceDoc({ ...base, recentMinutes: [5000, -3, 2.7, 'x'] }).recentMinutes, [0, 0, 0, 1440, 0, 2, 45]);
  assert.deepEqual(presenceDoc({ ...base, recentMinutes: [1, 2, 3, 4, 5, 6, 7, 8, 9] }).recentMinutes, [3, 4, 5, 6, 7, 8, 45]);
  assert.equal(presenceDoc(base).recentMinutes, null);
  assert.equal(presenceDoc({ ...base, recentMinutes: 'nope' }).recentMinutes, null);
});

test('sharedWeekOf lines friend days up with my today even when the friend has not opened the app today', () => {
  const today = '2026-11-30';
  const dates = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30'];
  // 오늘 쓴 문서: 지난 6일은 저장값, 오늘 칸은 실시간 값
  const fresh = sharedWeekOf({ baseDate: today, recentMinutes: [1, 2, 3, 4, 5, 6, 7] }, today, 50);
  assert.deepEqual(fresh, { dates, minutes: [1, 2, 3, 4, 5, 6, 50], legacy: false });
  // 어제 마지막으로 쓴 문서: 어제 값(70)은 어제 칸에, 오늘 칸은 0 — 오늘 칸으로 밀려 보이지 않는다.
  const yesterday = sharedWeekOf({ baseDate: '2026-11-29', recentMinutes: [10, 20, 30, 40, 50, 60, 70] }, today, 0);
  assert.deepEqual(yesterday.minutes, [20, 30, 40, 50, 60, 70, 0]);
  // 사흘 전 문서
  assert.deepEqual(sharedWeekOf({ baseDate: '2026-11-27', recentMinutes: [10, 20, 30, 40, 50, 60, 70] }, today, 0).minutes, [40, 50, 60, 70, 0, 0, 0]);
  // 일주일보다 오래된 문서는 모두 0
  assert.deepEqual(sharedWeekOf({ baseDate: '2026-11-20', recentMinutes: [9, 9, 9, 9, 9, 9, 9] }, today, 0).minutes, [0, 0, 0, 0, 0, 0, 0]);
  // 이전 버전 앱(필드 없음) / 새 앱이 아직 못 읽음(null) / 문서 없음
  assert.deepEqual(sharedWeekOf({ baseDate: today, todayBaseMinutes: 30 }, today, 30), { dates, minutes: null, legacy: true });
  assert.equal(sharedWeekOf({ baseDate: today, recentMinutes: null }, today, 30).legacy, false);
  assert.equal(sharedWeekOf({ baseDate: today, recentMinutes: null }, today, 30).minutes, null);
  assert.deepEqual(sharedWeekOf(undefined, today), { dates, minutes: null, legacy: false });
});

test('friendSwatch fixes a color per person: 6 colors, then the same colors with 4 stripe patterns (30 distinct)', () => {
  assert.deepEqual(friendSwatch(0), { color: FRIEND_COLORS[0], pattern: 0 });
  assert.deepEqual(friendSwatch(5), { color: FRIEND_COLORS[5], pattern: 0 });
  assert.deepEqual(friendSwatch(6), { color: FRIEND_COLORS[0], pattern: 1 });
  assert.equal(new Set(Array.from({ length: 30 }, (_, i) => JSON.stringify(friendSwatch(i)))).size, 30);
  assert.equal(friendSwatch(-1).pattern, 0); // 멤버 문서가 없을 때(indexOf = -1)도 깨지지 않는다
  assert.equal(swatchBackground(friendSwatch(2)), FRIEND_COLORS[2]);
  assert.match(swatchBackground(friendSwatch(7)), /^repeating-linear-gradient\(45deg, #f47230 /);
});

test('planLine builds one schedule · status line per category', () => {
  const date = '2026-11-29'; // 일요일
  const view = { completed_goals: [], rest_history: [], exemptions: [] };
  const line = (category, plan) => planLine(view, category, { history: [], ...plan }, date);
  assert.deepEqual(line('Daily', { history: [date] }), { mark: '✅', line: '매일' });
  assert.equal(line('Routine', { days: ['월', '수', '금'] }).line, '월 · 수 · 금');
  assert.match(line('Weekly', { count: 3 }).line, /^주 3회 · 이번 주 0\/\d+$/);
  assert.match(line('Monthly', { count: 4 }).line, /^월 4회 · 이번 달 0\/\d+$/);
  assert.equal(line('Interval', { interval: 3 }).line, '3일마다 · 아직 기록 없음');
  assert.equal(line('Interval', { interval: 3, history: ['2026-11-26'] }).line, '3일마다 · 오늘 마감');
  assert.equal(line('OneTime', { deadline: '2026-12-01' }).line, '2026-12-01까지 · D-2');
  assert.equal(line('OneTime', { deadline: '2026-11-28' }).line, '2026-11-28까지 · 마감 지남 D+1');
  assert.equal(line('Limit', { period: 'day', limit: 2, history: [date] }).line, '🚫 제한 · 하루 1/2회');
  assert.deepEqual(planItemsOf({ Limit: [{ id: 'l' }], Daily: [{ id: 'd' }] }).map((x) => x.category), ['Daily', 'Limit']);
});
