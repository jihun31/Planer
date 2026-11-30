// 친구 그룹 모임 통장 장부 (순수 함수). 서버 없이 모든 앱이 같은 문서로 같은 잔액을 계산한다.
// 잔액 = 시작 금액 + 매월 1일 회비(그달 금액 × 그날 인원) + 시작일 이후 확정 벌금 + 수입(이자 등) − 지출
// 지출·수입은 같은 fundExpenses 문서에 적고 type('expense'|'income')으로 나눈다. type이 없는 예전 문서는 지출이다.
// 문서 모양은 firestore.rules의 friendGroups/{groupId}/fund·fundFees·fundExpenses 규칙과 1:1로 맞춘다.
import { baseDate } from '../tonkatsu/tonkatsuCore.mjs';

export const FUND_DOC_ID = 'main';
export const DEFAULT_FEE = 50000;
export const MAX_START_AMOUNT = 100_000_000;
export const MAX_FEE = 10_000_000;
export const MAX_EXPENSE = 100_000_000;
export const MAX_MEMO = 60;
export const ENTRY_TYPES = ['expense', 'income'];
export const entryType = (x) => (x?.type === 'income' ? 'income' : 'expense');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;
const millis = (v) => v?.toMillis?.() ?? (typeof v === 'number' ? v : null);

/** '50,000원' 같은 입력을 정수로. 숫자가 아니면 NaN */
export function parseWon(text) {
  const raw = String(text ?? '').replace(/[\s,원]/g, '');
  return /^\d{1,12}$/.test(raw) ? Number(raw) : NaN;
}

/** startDate 이후(그날 포함) today까지의 매월 1일 */
export function feeDepositDates(startDate, today) {
  if (!DATE_RE.test(startDate || '') || !DATE_RE.test(today || '') || startDate > today) return [];
  let [y, m] = startDate.split('-').map(Number);
  if (startDate.slice(8) !== '01') m += 1;
  const dates = [];
  for (let guard = 0; guard < 1200; guard += 1) {
    if (m > 12) { y += 1; m = 1; }
    const d = `${y}-${String(m).padStart(2, '0')}-01`;
    if (d > today) break;
    dates.push(d);
    m += 1;
  }
  return dates;
}

/** 그달(YYYY-MM) 1인 회비: 그달 이하에서 가장 최근에 정한 금액. 그보다 앞선 달은 처음 정한 금액 */
export function feeForMonth(fees, month) {
  const sorted = [...fees].filter((f) => MONTH_RE.test(f.month) && Number.isInteger(f.amount))
    .sort((a, b) => a.month.localeCompare(b.month));
  if (!sorted.length) return 0;
  let fee = sorted[0].amount;
  for (const f of sorted) if (f.month <= month) fee = f.amount;
  return fee;
}

/**
 * 그 1일(date)에 회비를 내는 멤버인지.
 * 통장을 시작할 때(createdDate) 이미 있던 멤버는 시작일부터, 나중에 들어온 멤버는 들어온 날 이후 1일부터 센다.
 * 나간 멤버는 나간 날(KST 기준일) 전의 1일까지만 센다.
 */
export function paysOn(member, date, fund) {
  const joined = member.joinedDate || '';
  const from = !joined || joined <= (fund.createdDate || fund.startDate) ? fund.startDate : joined;
  if (date < from) return false;
  if (member.status === 'left') {
    const leftMs = millis(member.leftAt);
    const leftDate = leftMs == null ? '' : baseDate(leftMs);
    if (!leftDate || leftDate <= date) return false;
  }
  return true;
}

/** 회비 문서 목록(fundFees)을 {month, amount}로 */
export const feeList = (docs = []) => docs.map((d) => ({ month: d.month || d.id, amount: d.amount }));

/**
 * 장부 계산.
 * fund: {startAmount, startDate, createdDate}, fees: [{month, amount}], expenses: [{id, type, date, amount, memo, createdBy, updatedBy}],
 * members: 멤버 문서, fineEntries: computeGroupLedger().entries(확정 벌금), today: 기준일, latestSettled: 정산 마감일.
 * rows는 최신순이고 각 줄에 그 줄까지의 잔액(balance)이 붙는다.
 */
export function computeFund({ fund, fees = [], expenses = [], members = [], fineEntries = [], today, latestSettled = '' }) {
  const startAmount = Number.isInteger(fund?.startAmount) ? fund.startAmount : 0;
  const startDate = fund?.startDate || today;
  const events = [{ kind: 'start', id: 'start', date: startDate, amount: startAmount }];

  for (const date of feeDepositDates(startDate, today)) {
    const month = date.slice(0, 7);
    const perPerson = feeForMonth(fees, month);
    const count = members.filter((m) => paysOn(m, date, { ...fund, startDate })).length;
    events.push({ kind: 'fee', id: `fee_${month}`, date, month, perPerson, count, amount: perPerson * count });
  }

  const fineMonths = new Map();
  for (const e of fineEntries) {
    if (!e.date || e.date < startDate) continue;
    const month = e.date.slice(0, 7);
    const row = fineMonths.get(month) || { kind: 'fine', id: `fine_${month}`, date: e.date, month, count: 0, amount: 0 };
    row.count += 1;
    row.amount += e.amount;
    if (e.date > row.date) row.date = e.date;
    fineMonths.set(month, row);
  }
  events.push(...fineMonths.values());

  const outside = [];
  for (const x of expenses) {
    const row = { ...x, kind: entryType(x), amount: x.amount };
    if (x.date < startDate) outside.push({ ...row, counted: false });
    else events.push({ ...row, counted: true });
  }

  const order = { start: 0, fee: 1, fine: 2, income: 3, expense: 3 };
  events.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind]
    || millis(a.createdAt) - millis(b.createdAt) || String(a.id).localeCompare(String(b.id)));
  let balance = 0;
  const totals = { start: 0, fee: 0, fine: 0, income: 0, expense: 0 };
  for (const e of events) {
    const sign = e.kind === 'expense' ? -1 : 1;
    balance += sign * e.amount;
    totals[e.kind] += e.amount;
    e.balance = balance;
  }
  outside.sort((a, b) => b.date.localeCompare(a.date));
  const currentMonth = (today || '').slice(0, 7);
  return {
    balance,
    startAmount,
    startDate,
    feeTotal: totals.fee,
    fineTotal: totals.fine,
    incomeTotal: totals.income,
    expenseTotal: totals.expense,
    fineCount: [...fineMonths.values()].reduce((s, r) => s + r.count, 0),
    depositCount: events.filter((e) => e.kind === 'fee').length,
    currentFee: feeForMonth(fees, currentMonth),
    currentCount: members.filter((m) => m.status !== 'left').length,
    latestSettled,
    rows: [...events].reverse(),
    outside,
  };
}

const DAY_MS = 86_400_000;
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/**
 * 잔액 그래프용 일별 마감 잔액. computeFund 결과로 최근 days일(시작일보다 앞서지 않음)을 만든다.
 * before는 첫날 움직임 전 잔액(시작일부터 그리면 시작 금액)이라 첫날 계단을 그릴 수 있다.
 */
export function fundBalanceSeries(model, today, days = 92) {
  if (!model || !DATE_RE.test(today || '') || model.startDate > today) return { before: 0, points: [] };
  const first = addDays(today, -(days - 1));
  const from = first > model.startDate ? first : model.startDate;
  const events = [...model.rows].reverse();
  let before = model.startAmount;
  for (const e of events) if (e.date < from) before = e.balance;
  const points = [];
  let balance = before;
  let i = events.findIndex((e) => e.date >= from);
  if (i < 0) i = events.length;
  for (let d = from; d <= today; d = addDays(d, 1)) {
    while (i < events.length && events[i].date === d) balance = events[i++].balance;
    points.push({ date: d, balance });
  }
  return { before, points };
}

// ── 입력 검사 ──
export function fundSettingsError({ startAmount, fee, startDate }) {
  if (!DATE_RE.test(startDate || '')) return '시작일을 골라 주세요.';
  if (!Number.isInteger(startAmount) || startAmount < 0 || startAmount > MAX_START_AMOUNT) return '시작 금액은 0원~1억 원 사이로 적어 주세요.';
  if (!Number.isInteger(fee) || fee < 0 || fee > MAX_FEE) return '정기 회비는 0원~1천만 원 사이로 적어 주세요.';
  return null;
}

export function fundExpenseError({ type = 'expense', date, amount, memo }, today) {
  if (!ENTRY_TYPES.includes(type)) return '지출인지 수입인지 골라 주세요.';
  if (!DATE_RE.test(date || '')) return '날짜를 골라 주세요.';
  if (today && date > today) return '오늘 이후 날짜는 적을 수 없어요.';
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_EXPENSE) return '금액은 1원~1억 원 사이로 적어 주세요.';
  if (String(memo || '').trim().length > MAX_MEMO) return `메모는 ${MAX_MEMO}자까지 쓸 수 있어요.`;
  return null;
}

// ── 문서 빌더 (규칙과 같은 필드) ──
/** fund/main 새로 만들기 */
export const fundCreateDoc = ({ startAmount, startDate, createdDate, uid, ts }) => ({
  startAmount, startDate, createdDate, updatedBy: uid, updatedAt: ts,
});
/** fund/main 고치기 (시작 금액·시작일) */
export const fundUpdate = ({ startAmount, startDate, uid, ts }) => ({ startAmount, startDate, updatedBy: uid, updatedAt: ts });
/** fundFees/{YYYY-MM}: 오늘이 속한 달부터 적용하는 1인 회비 */
export const fundFeeDoc = ({ amount, today, uid, ts }) => ({
  id: today.slice(0, 7),
  data: { month: today.slice(0, 7), amount, setDate: today, updatedBy: uid, updatedAt: ts },
});
export const fundExpenseDoc = ({ type = 'expense', date, amount, memo, uid, ts }) => ({
  type, date, amount, memo: String(memo || '').trim(), createdBy: uid, createdAt: ts, updatedBy: uid, updatedAt: ts,
});
export const fundExpenseUpdate = ({ type = 'expense', date, amount, memo, uid, ts }) => ({
  type, date, amount, memo: String(memo || '').trim(), updatedBy: uid, updatedAt: ts,
});
