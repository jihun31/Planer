// 친구 그룹 계획을 하루 계획에 고정: 올라오는 날·완료 표시·체크 동작·정산 무관 단위 테스트
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  friendPlanDueOn,
  groupDayPlanAction,
  groupDayPlanItems,
  myGroupView,
} from '../src/features/groups/groupDayPlan.mjs';
import {
  canPinFriendPlan,
  friendCheckInDoc,
  friendPlanDoc,
  friendPlanInputError,
  friendPlanSlotUpdate,
} from '../src/features/groups/groupWrites.mjs';
import { computeMemberSettlement } from '../src/features/groups/groupSettlement.mjs';

const U = 'u1';
// 2026-11-30 월 ~ 2026-12-06 일
const MON = '2026-11-30';
const TUE = '2026-12-01';
const WED = '2026-12-02';
const THU = '2026-12-03';
// 2026-12-01 12:00 KST (화요일 낮)
const TUE_NOON = Date.UTC(2026, 11, 1, 3);

const plan = (id, category, extra = {}) => ({
  id, ownerId: U, category, content: id, verifyMode: 'manual', startDate: MON, status: 'active', planSlot: '오전', ...extra,
});
const check = (planId, date, ownerId = U) => ({ id: `${planId}_${date}`, planId, ownerId, date, source: 'manual' });

function dueDates(p, checkIns = [], offDays = [], dates = [MON, TUE, WED, THU]) {
  const view = myGroupView({ plans: [p], checkIns, offDays }, U);
  const vp = [...(view[p.category] || []), ...view.completed_goals].find((x) => x.id === p.id);
  return dates.filter((d) => friendPlanDueOn(view, p.category, vp, d));
}

test('매일·요일 계획은 해당하는 날에만, 시작일 전에는 올라오지 않는다', () => {
  assert.deepEqual(dueDates(plan('d', 'Daily', { startDate: TUE })), [TUE, WED, THU]);
  assert.deepEqual(dueDates(plan('r', 'Routine', { days: ['월', '수'] })), [MON, WED]);
});

test('N일마다 계획은 마지막 인증에서 N일이 찬 날(기록이 없으면 바로), 인증한 날은 완료로 남는다', () => {
  assert.deepEqual(dueDates(plan('i', 'Interval', { interval: 3 })), [MON, TUE, WED, THU]);
  // 월요일 인증 → 화·수는 아직, 목요일(3일째)에 다시 올라온다. 월요일은 인증한 날이라 그대로 보인다.
  assert.deepEqual(dueDates(plan('i', 'Interval', { interval: 3 }), [check('i', MON)]), [MON, THU]);
});

test('주 N회·월 N회는 횟수를 채우기 전까지, 휴식으로 목표가 줄면 그만큼 일찍 빠진다', () => {
  const weekly = plan('w', 'Weekly', { count: 2 });
  assert.deepEqual(dueDates(weekly, [check('w', MON)]), [MON, TUE, WED, THU]);
  // 월·화 인증으로 2회를 채움 → 수·목에는 안 보이고, 인증한 월·화는 완료로 보인다
  assert.deepEqual(dueDates(weekly, [check('w', MON), check('w', TUE)]), [MON, TUE]);
  // 휴식 하루면 이번 주 목표 1회 → 월요일 인증만으로 이후 빠진다
  assert.deepEqual(dueDates(weekly, [check('w', MON)], [{ ownerId: U, type: 'rest', date: WED }]), [MON]);
  const monthly = plan('m', 'Monthly', { count: 1 });
  assert.deepEqual(dueDates(monthly, [check('m', TUE)]), [MON, TUE]); // 11월 30일은 11월 몫, 12월은 화요일에 채움
});

test('목표(한 번) 계획은 마감일에만, 달성한 날에는 완료로 보인다', () => {
  assert.deepEqual(dueDates(plan('g', 'OneTime', { deadline: WED })), [WED]);
  const done = plan('g', 'OneTime', { deadline: THU, status: 'completed', completedAt: TUE });
  assert.deepEqual(dueDates(done, [check('g', TUE)]), [TUE]);
});

test('여러 그룹의 내 버튼 인증 계획만 칸별로 모으고, 학습 기록·제한·고정 안 한 계획·남의 계획은 뺀다', () => {
  const groups = [{ id: 'g1', name: '빡공방' }, { id: 'g2', name: '헬스' }, { id: 'g3', name: '로딩 중' }];
  const dataById = {
    g1: {
      plans: [
        plan('daily', 'Daily', { planSlot: '저녁' }),
        plan('study', 'Daily', { verifyMode: 'study', targetMinutes: 60, activityId: null, activityName: '전체 학습' }),
        plan('limit', 'Limit', { period: 'day', limit: 1, planSlot: '오전' }),
        plan('off', 'Daily', { planSlot: '' }),
        plan('old', 'Daily', { planSlot: undefined }),
        plan('gone', 'Daily', { status: 'deleted', deletedDate: MON }),
        { ...plan('friend', 'Daily'), ownerId: 'u2' },
      ],
      checkIns: [check('daily', TUE)],
      offDays: [],
    },
    g2: { plans: [plan('gym', 'Routine', { days: ['화'], planSlot: '오후' })], checkIns: [], offDays: [] },
    g3: { plans: [plan('x', 'Daily')] }, // 아직 인증·휴식을 다 받지 못한 그룹은 건너뛴다
  };
  const items = groupDayPlanItems({ groups, dataById, uid: U, date: TUE });
  assert.deepEqual(items.map((i) => [i.groupId, i.plan.id, i.slot, i.done]), [
    ['g1', 'daily', '저녁', true],
    ['g2', 'gym', '오후', false],
  ]);
  assert.equal(items[1].groupName, '헬스');
  assert.deepEqual(groupDayPlanItems({ groups, dataById, uid: U, date: WED }).map((i) => i.plan.id), ['daily']);
});

test('체크는 인증, 해제는 그 인증 취소. 정산이 끝난 날·아직 오지 않은 날은 바꿀 수 없다', () => {
  const groups = [{ id: 'g1', name: '빡공방' }];
  const data = { plans: [plan('d', 'Daily')], checkIns: [check('d', MON)], offDays: [] };
  const [mon] = groupDayPlanItems({ groups, dataById: { g1: data }, uid: U, date: MON });
  const [tue] = groupDayPlanItems({ groups, dataById: { g1: data }, uid: U, date: TUE });
  const [wed] = groupDayPlanItems({ groups, dataById: { g1: data }, uid: U, date: WED });
  assert.deepEqual(groupDayPlanAction(tue, TUE, TUE_NOON), { type: 'checkIn' });
  // 어제(월) 인증은 화요일 낮 12시 정산 전까지만 취소할 수 있다
  assert.deepEqual(groupDayPlanAction(mon, MON, TUE_NOON - 1), { type: 'cancel', checkInId: `d_${MON}` });
  assert.equal(groupDayPlanAction(mon, MON, TUE_NOON), null);
  assert.equal(groupDayPlanAction(wed, WED, TUE_NOON), null);

  const goal = { plans: [plan('g', 'OneTime', { deadline: TUE, status: 'completed', completedAt: TUE })], checkIns: [check('g', TUE)], offDays: [] };
  const [goalItem] = groupDayPlanItems({ groups, dataById: { g1: goal }, uid: U, date: TUE });
  assert.equal(goalItem.plan.completed, true); // 취소하면 cancelFriendCheckIn이 목표 달성도 같이 되돌린다
  assert.deepEqual(groupDayPlanAction(goalItem, TUE, TUE_NOON), { type: 'cancel', checkInId: `g_${TUE}` });
});

test('하루 계획 칸은 버튼 인증 계획에만 저장되고, 새 계획은 받은 칸을 그대로 쓴다', () => {
  assert.equal(canPinFriendPlan({ category: 'Daily', verifyMode: 'manual' }), true);
  assert.equal(canPinFriendPlan({ category: 'Daily', verifyMode: 'study' }), false);
  assert.equal(canPinFriendPlan({ category: 'Limit', verifyMode: 'manual' }), false);
  assert.equal(friendPlanDoc(U, { category: 'Daily', content: '운동', planSlot: '저녁' }, TUE, 'TS').planSlot, '저녁');
  assert.equal(friendPlanDoc(U, { category: 'Daily', content: '운동' }, TUE, 'TS').planSlot, '');
  assert.equal('planSlot' in friendPlanDoc(U, { category: 'Limit', content: '야식', period: 'day', limit: 1, planSlot: '오전' }, TUE, 'TS'), false);
  assert.equal('planSlot' in friendPlanDoc(U, {
    category: 'Daily', content: '공부', verifyMode: 'study', targetMinutes: 30, planSlot: '오전',
  }, TUE, 'TS'), false);
  assert.notEqual(friendPlanInputError({ category: 'Daily', content: '운동', planSlot: '새벽' }), null);
  assert.deepEqual(friendPlanSlotUpdate({ category: 'Weekly', verifyMode: 'manual' }, '오후', 'TS'), { planSlot: '오후', updatedAt: 'TS' });
  assert.deepEqual(friendPlanSlotUpdate({ category: 'Weekly', verifyMode: 'manual' }, '', 'TS'), { planSlot: '', updatedAt: 'TS' });
});

test('하루 계획 칸과 하루 계획에서 만든 인증은 벌금 정산 결과를 바꾸지 않는다', () => {
  const base = [
    { id: 'd', ownerId: U, category: 'Daily', content: '운동', verifyMode: 'manual', startDate: MON, status: 'active' },
    { id: 'w', ownerId: U, category: 'Weekly', content: '독서', verifyMode: 'manual', count: 3, startDate: MON, status: 'active' },
  ];
  const pinned = base.map((p) => ({ ...p, planSlot: '저녁' }));
  // 하루 계획에서 체크해도 그룹 탭과 같은 빌더(friendCheckInDoc)로 같은 문서를 만든다
  const fromToday = friendCheckInDoc({ id: 'd', category: 'Daily', verifyMode: 'manual' }, U, MON, 'TS');
  assert.deepEqual(fromToday, { id: `d_${MON}`, data: { planId: 'd', ownerId: U, date: MON, source: 'manual', createdAt: 'TS' } });
  const checkIns = [{ ...fromToday.data, id: fromToday.id }];
  const endDate = '2026-12-07';
  const plain = computeMemberSettlement({ plans: base, checkIns, offDays: [], ownerId: U, endDate });
  const withSlot = computeMemberSettlement({ plans: pinned, checkIns, offDays: [], ownerId: U, endDate });
  assert.deepEqual(withSlot, plain);
  assert.ok(plain.totalFines > 0);
});
