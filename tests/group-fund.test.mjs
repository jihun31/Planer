// 친구 그룹 모임 통장 잔액 계산(순수 함수) 테스트
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFund,
  feeDepositDates,
  feeForMonth,
  fundBalanceSeries,
  fundExpenseError,
  fundFeeDoc,
  fundSettingsError,
  paysOn,
  parseWon,
} from '../src/features/groups/groupFund.mjs';

const member = (uid, joinedDate, extra = {}) => ({ uid, id: uid, displayName: uid, status: 'active', joinedDate, ...extra });
// KST 기준일 date의 낮 12시(= 03:00 UTC)
const kstNoon = (date) => Date.parse(`${date}T03:00:00Z`);

test('회비는 시작일 이후(그날 포함) 오늘까지의 매월 1일에 들어온다', () => {
  assert.deepEqual(feeDepositDates('2026-09-01', '2026-11-30'), ['2026-09-01', '2026-10-01', '2026-11-01']);
  assert.deepEqual(feeDepositDates('2026-09-15', '2026-11-30'), ['2026-10-01', '2026-11-01']);
  assert.deepEqual(feeDepositDates('2026-11-02', '2026-11-30'), []);
  assert.deepEqual(feeDepositDates('2026-11-15', '2027-01-01'), ['2026-12-01', '2027-01-01']);
  assert.deepEqual(feeDepositDates('2026-12-01', '2026-11-30'), []);
});

test('회비를 바꾸면 그달부터 새 금액, 지난달까지는 예전 금액이다', () => {
  const fees = [{ month: '2026-11', amount: 60000 }, { month: '2026-09', amount: 50000 }];
  assert.equal(feeForMonth(fees, '2026-08'), 50000, '처음 정한 금액보다 앞선 달은 처음 금액');
  assert.equal(feeForMonth(fees, '2026-10'), 50000);
  assert.equal(feeForMonth(fees, '2026-11'), 60000);
  assert.equal(feeForMonth(fees, '2027-03'), 60000);
  assert.equal(feeForMonth([], '2026-11'), 0);
});

test('잔액 = 시작 금액 + 회비 × 인원 × 달 수 + 시작일 이후 확정 벌금 − 지출', () => {
  const fund = { startAmount: 100000, startDate: '2026-09-01', createdDate: '2026-09-01' };
  const fees = [{ month: '2026-09', amount: 50000 }, { month: '2026-11', amount: 60000 }];
  const members = [member('a', '2026-08-01'), member('b', '2026-08-01'), member('c', '2026-08-20')];
  const fineEntries = [
    { id: 'f0', uid: 'a', date: '2026-08-31', amount: 3000 }, // 시작일 전 → 빼고 계산
    { id: 'f1', uid: 'a', date: '2026-09-03', amount: 3000 },
    { id: 'f2', uid: 'b', date: '2026-09-10', amount: 3000 },
    { id: 'f3', uid: 'c', date: '2026-11-28', amount: 3000 },
  ];
  const expenses = [
    { id: 'e1', date: '2026-10-12', amount: 120000, memo: '저녁', createdBy: 'b', updatedBy: 'b' },
    { id: 'e2', date: '2026-11-22', amount: 38000, memo: '카페', createdBy: 'c', updatedBy: 'c' },
    { id: 'e0', date: '2026-08-30', amount: 5000, memo: '시작 전', createdBy: 'a', updatedBy: 'a' },
  ];
  const r = computeFund({ fund, fees, expenses, members, fineEntries, today: '2026-11-30', latestSettled: '2026-11-29' });
  assert.equal(r.feeTotal, 50000 * 3 * 2 + 60000 * 3);
  assert.equal(r.fineTotal, 9000);
  assert.equal(r.fineCount, 3);
  assert.equal(r.expenseTotal, 158000);
  assert.equal(r.balance, 100000 + 480000 + 9000 - 158000);
  assert.equal(r.depositCount, 3);
  assert.equal(r.currentFee, 60000);
  assert.equal(r.currentCount, 3);
  // 내역: 최신순, 맨 위 줄의 잔액이 지금 잔액이고 맨 아래는 시작 금액
  assert.equal(r.rows[0].balance, r.balance);
  assert.equal(r.rows.at(-1).kind, 'start');
  assert.equal(r.rows.at(-1).balance, 100000);
  const kinds = r.rows.map((x) => `${x.kind}:${x.date}`);
  assert.deepEqual(kinds, [
    'fine:2026-11-28', 'expense:2026-11-22', 'fee:2026-11-01', 'expense:2026-10-12',
    'fee:2026-10-01', 'fine:2026-09-10', 'fee:2026-09-01', 'start:2026-09-01',
  ]);
  const sept = r.rows.find((x) => x.id === 'fine_2026-09');
  assert.equal(sept.count, 2);
  assert.equal(sept.amount, 6000);
  // 시작일 전 지출은 잔액에 넣지 않고 따로 보인다
  assert.deepEqual(r.outside.map((x) => x.id), ['e0']);
});

test('통장을 시작할 때 있던 멤버는 시작일부터, 나중에 들어온 멤버는 들어온 뒤 1일부터 낸다', () => {
  const fund = { startAmount: 0, startDate: '2026-09-01', createdDate: '2026-10-15' };
  assert.equal(paysOn(member('a', '2026-10-10'), '2026-09-01', fund), true, '통장 시작 전 가입: 시작일부터');
  assert.equal(paysOn(member('d', '2026-10-20'), '2026-11-01', fund), true);
  assert.equal(paysOn(member('d', '2026-10-20'), '2026-10-01', fund), false, '나중에 들어온 멤버는 이전 달을 내지 않음');
  assert.equal(paysOn(member('e', '2026-11-01'), '2026-11-01', fund), true, '1일에 들어오면 그달부터');
  // 11/10에 나간 멤버: 11/1까지 내고 12/1부터는 안 낸다
  const left = member('f', '2026-08-01', { status: 'left', leftAt: { toMillis: () => kstNoon('2026-11-10') } });
  assert.equal(paysOn(left, '2026-11-01', fund), true);
  assert.equal(paysOn(left, '2026-12-01', fund), false);
  // 탈퇴 시각을 모르면 세지 않는다
  assert.equal(paysOn(member('g', '2026-08-01', { status: 'left' }), '2026-11-01', fund), false);

  const r = computeFund({
    fund,
    fees: [{ month: '2026-10', amount: 10000 }],
    members: [member('a', '2026-10-10'), member('d', '2026-10-20'), left],
    today: '2026-12-05',
  });
  // 9/1·10/1: a·f(2명), 11/1: a·d·f(3명), 12/1: a·d(2명)
  assert.deepEqual(r.rows.filter((x) => x.kind === 'fee').map((x) => x.count).reverse(), [2, 2, 3, 2]);
  assert.equal(r.feeTotal, 90000);
  assert.equal(r.currentCount, 2);
});

test('지출이 많으면 잔액이 음수가 될 수 있고, 회비 0원도 된다', () => {
  const r = computeFund({
    fund: { startAmount: 0, startDate: '2026-11-01', createdDate: '2026-11-01' },
    fees: [{ month: '2026-11', amount: 0 }],
    members: [member('a', '2026-10-01')],
    expenses: [{ id: 'e', date: '2026-11-05', amount: 7000, memo: '', createdBy: 'a', updatedBy: 'a' }],
    today: '2026-11-30',
  });
  assert.equal(r.balance, -7000);
});

test('입력 검사와 문서 빌더', () => {
  assert.equal(parseWon('50,000'), 50000);
  assert.equal(parseWon(' 1 000원'), 1000);
  assert.ok(Number.isNaN(parseWon('5만')));
  assert.ok(Number.isNaN(parseWon('')));
  assert.equal(fundSettingsError({ startAmount: 0, fee: 50000, startDate: '2026-09-01' }), null);
  assert.ok(fundSettingsError({ startAmount: -1, fee: 50000, startDate: '2026-09-01' }));
  assert.ok(fundSettingsError({ startAmount: 0, fee: NaN, startDate: '2026-09-01' }));
  assert.ok(fundSettingsError({ startAmount: 0, fee: 50000, startDate: '' }));
  assert.equal(fundExpenseError({ date: '2026-11-30', amount: 1, memo: '' }, '2026-11-30'), null);
  assert.ok(fundExpenseError({ date: '2026-12-01', amount: 1000, memo: '' }, '2026-11-30'), '미래 날짜');
  assert.ok(fundExpenseError({ date: '2026-11-30', amount: 0, memo: '' }, '2026-11-30'));
  assert.ok(fundExpenseError({ date: '2026-11-30', amount: 1000, memo: 'x'.repeat(61) }, '2026-11-30'));
  assert.deepEqual(fundFeeDoc({ amount: 60000, today: '2026-11-30', uid: 'a', ts: 1 }), {
    id: '2026-11',
    data: { month: '2026-11', amount: 60000, setDate: '2026-11-30', updatedBy: 'a', updatedAt: 1 },
  });
});

test('잔액 그래프는 일별 마감 잔액을 시작일부터(최대 days일) 이어 그린다', () => {
  const members = [member('a', '2026-10-01'), member('b', '2026-10-01')];
  const fund = { startAmount: 1_000_000, startDate: '2026-11-01', createdDate: '2026-11-01' };
  const fees = [{ month: '2026-11', amount: 50000 }];
  const expenses = [{ id: 'e1', date: '2026-11-30', amount: 30000, memo: '회식' }];
  const model = computeFund({ fund, fees, expenses, members, today: '2026-11-30' });
  const s = fundBalanceSeries(model, '2026-11-30');
  assert.equal(s.before, 1_000_000, '시작일부터 그리면 첫 계단은 시작 금액');
  assert.equal(s.points.length, 30);
  assert.deepEqual(s.points[0], { date: '2026-11-01', balance: 1_100_000 });
  assert.equal(s.points[28].balance, 1_100_000);
  assert.deepEqual(s.points[29], { date: '2026-11-30', balance: 1_070_000 });

  const short = fundBalanceSeries(model, '2026-11-30', 10);
  assert.equal(short.points[0].date, '2026-11-21');
  assert.equal(short.before, 1_100_000, '창 앞의 잔액에서 시작');
  assert.deepEqual(fundBalanceSeries(null, '2026-11-30'), { before: 0, points: [] });
});

test('수입(이자 등)은 잔액에 더하고, type이 없는 예전 문서는 지출이다', () => {
  const members = [member('a', '2026-10-01')];
  const fund = { startAmount: 100000, startDate: '2026-11-01', createdDate: '2026-11-01' };
  const fees = [{ month: '2026-11', amount: 0 }];
  const expenses = [
    { id: 'old', date: '2026-11-10', amount: 30000, memo: '예전 지출' },
    { id: 'in', type: 'income', date: '2026-11-20', amount: 1234, memo: '이자' },
    { id: 'ex', type: 'expense', date: '2026-11-25', amount: 1000, memo: '' },
  ];
  const model = computeFund({ fund, fees, expenses, members, today: '2026-11-30' });
  assert.equal(model.balance, 100000 - 30000 + 1234 - 1000);
  assert.equal(model.incomeTotal, 1234);
  assert.equal(model.expenseTotal, 31000);
  assert.deepEqual(model.rows.slice(0, 3).map((r) => r.kind), ['expense', 'income', 'expense']);
  assert.equal(fundExpenseError({ type: 'refund', date: '2026-11-20', amount: 1, memo: '' }, '2026-11-30'), '지출인지 수입인지 골라 주세요.');
  assert.equal(fundExpenseError({ type: 'income', date: '2026-11-20', amount: 1, memo: '' }, '2026-11-30'), null);
});
