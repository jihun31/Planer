// 친구 그룹 결정적 벌금 정산 계산 (순수 함수).
// 서버 없이 모든 앱이 같은 원본 데이터(plans, checkIns, offDays)로 동일한 결과를 계산합니다.
import {
  DAY_START_HOUR,
  FINE_AMOUNT,
  PLAN_CATEGORIES,
  SETTLEMENT_HOUR,
  addDays,
  baseDate,
  countInPeriod,
  kstHour,
  settleUser,
} from '../tonkatsu/tonkatsuCore.mjs';

const dayStartUtcMs = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

/**
 * 날짜 D에 대해 인증 생성·취소가 허용되는지 여부 (Firestore 규칙 settleableDay(d)와 동일).
 * D 05:00 KST (= D 00:00 UTC - 4h) 이상, D+1 12:00 KST (= D 00:00 UTC + 27h) 미만.
 */
export function canCheckInDate(date, nowMs = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return false;
  const start = dayStartUtcMs(date);
  return nowMs >= start - 4 * 3600e3 && nowMs < start + 27 * 3600e3;
}

/**
 * 현재 시각(nowMs) 기준 정산이 완전히 마감된 마지막 날짜(YYYY-MM-DD).
 * - 05:00 ~ 11:59 KST: 어제는 아직 낮 12시 마감 전이므로 그제(today - 2)까지 마감.
 * - 12:00 ~ 04:59 KST: 어제는 낮 12시에 마감되었으므로 어제(today - 1)까지 마감.
 */
export function latestSettledDate(nowMs = Date.now()) {
  const today = baseDate(nowMs);
  const hour = kstHour(nowMs);
  return hour >= DAY_START_HOUR && hour < SETTLEMENT_HOUR ? addDays(today, -2) : addDays(today, -1);
}

/** 특정 정산 대상일(targetDate) 시점의 멤버 뷰를 재구성 (과거 이력 조작 방지) */
export function viewAsOfDate({ plans = [], checkIns = [], offDays = [] }, ownerId, targetDate) {
  const historyByPlan = new Map();
  for (const c of checkIns) {
    if (!c.planId || !c.date || c.ownerId !== ownerId || c.date > targetDate) continue;
    if (!historyByPlan.has(c.planId)) historyByPlan.set(c.planId, []);
    historyByPlan.get(c.planId).push(c.date);
  }
  const view = { completed_goals: [], rest_history: [], exemptions: [], fines: 0, alert_time: 2 };
  const sortedPlans = [...plans]
    .filter((p) => p.ownerId === ownerId && PLAN_CATEGORIES.includes(p.category) && p.content)
    .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || '') || (a.id || '').localeCompare(b.id || ''));

  for (const doc of sortedPlans) {
    const startDate = doc.startDate || '2000-01-01';
    if (startDate > targetDate) continue;
    const history = [...(historyByPlan.get(doc.id) || [])].sort();
    const deletedBeforeOrOn = Boolean(doc.deletedDate && doc.deletedDate <= targetDate);
    if (deletedBeforeOrOn) {
      // 제한 계획은 이미 해당 기간 내 한도를 초과했다면 중도 종료해도 벌금 회피를 막는다.
      if (doc.category !== 'Limit') continue;
      const period = doc.period || 'week';
      const periodCount = countInPeriod(history, targetDate, period);
      if (periodCount <= (doc.limit ?? 0)) continue;
    } else if (doc.status === 'deleted' && !doc.deletedDate) {
      continue;
    }

    const completed = doc.status === 'completed' && Boolean(doc.completedAt) && doc.completedAt <= targetDate;
    const plan = {
      ...doc,
      history,
      created_at: startDate,
      completed,
      completed_at: completed ? doc.completedAt : null,
    };
    if (completed) view.completed_goals.push(plan);
    else (view[doc.category] ||= []).push(plan);
  }

  for (const off of offDays) {
    if (off.ownerId !== ownerId || !off.date || off.date > targetDate) continue;
    view[off.type === 'rest' ? 'rest_history' : 'exemptions'].push(off.date);
  }
  view.rest_history.sort();
  view.exemptions.sort();
  return view;
}

/** 한 멤버의 정산 마감일까지 누적 벌금 이벤트 계산 */
export function computeMemberSettlement({
  plans = [],
  checkIns = [],
  offDays = [],
  ownerId,
  fineAmount = FINE_AMOUNT,
  nowMs = Date.now(),
  endDate = null,
}) {
  const settledEnd = endDate ?? latestSettledDate(nowMs);
  const ownedPlans = plans.filter((p) => p.ownerId === ownerId && /^\d{4}-\d{2}-\d{2}$/.test(p.startDate || ''));
  if (!ownedPlans.length) return { events: [], restDays: [], totalFines: 0 };

  let earliest = ownedPlans[0].startDate;
  for (const p of ownedPlans) {
    if (p.startDate < earliest) earliest = p.startDate;
  }
  if (earliest > settledEnd) return { events: [], restDays: [], totalFines: 0 };

  const events = [];
  const restDays = [];
  let cursor = earliest;
  // 안전 상한(최대 10년)으로 비정상 데이터 무한 루프 방지
  for (let steps = 0; cursor <= settledEnd && steps < 3660; steps += 1) {
    const view = viewAsOfDate({ plans, checkIns, offDays }, ownerId, cursor);
    const settlementRunDate = addDays(cursor, 1);
    const result = settleUser(view, settlementRunDate);
    if (result.fined) {
      events.push({
        id: `settle_${cursor}_${ownerId}`,
        ownerId,
        date: cursor,
        amount: fineAmount,
        reason: result.details.join(', '),
        kind: 'settlement',
      });
    } else if (result.kind === 'rest') {
      restDays.push({ date: cursor, details: result.details });
    }
    cursor = settlementRunDate;
  }
  const totalFines = events.reduce((sum, e) => sum + e.amount, 0);
  return { events, restDays, totalFines };
}

/** 벌금 한 건에 적을 수 있는 최대 금액(firestore.rules fineAdjustments와 같아야 함) */
export const MAX_FINE_ADJUST = 1000000;

/**
 * 멤버가 고친 금액(fineAdjustments: [{id: 벌금 내역 ID, amount}])을 계산된 벌금 내역에 덮어쓴다.
 * amount 0은 지운 벌금이라 내역에서 빠진다. 고친 내역에는 원래 금액(baseAmount)과 edited 표시가 붙는다.
 */
export function applyFineAdjustments(events, fineAdjustments = []) {
  const byId = new Map();
  for (const a of fineAdjustments) {
    if (Number.isInteger(a?.amount) && a.amount >= 0) byId.set(a.id, a.amount);
  }
  if (!byId.size) return events;
  const out = [];
  for (const e of events) {
    if (!byId.has(e.id)) { out.push(e); continue; }
    const amount = byId.get(e.id);
    if (amount > 0) out.push({ ...e, amount, baseAmount: e.amount, edited: true });
  }
  return out;
}

/** 그룹 전체 멤버의 누적 벌금과 벌금 발생 내역(최신순) 계산 */
export function computeGroupLedger({
  members = [],
  plans = [],
  checkIns = [],
  offDays = [],
  fineAdjustments = [],
  fineAmount = FINE_AMOUNT,
  nowMs = Date.now(),
  endDate = null,
}) {
  const memberIds = new Set(members.map((m) => m.uid || m.id));
  for (const p of plans) if (p.ownerId) memberIds.add(p.ownerId);

  const memberMap = Object.fromEntries(members.map((m) => [m.uid || m.id, m]));
  const byMember = {};
  const entries = [];

  for (const uid of memberIds) {
    const settlement = computeMemberSettlement({ plans, checkIns, offDays, ownerId: uid, fineAmount, nowMs, endDate });
    const events = applyFineAdjustments(settlement.events, fineAdjustments);
    const member = memberMap[uid];
    byMember[uid] = {
      uid,
      displayName: member?.displayName || uid,
      status: member?.status || 'active',
      totalFines: events.reduce((sum, e) => sum + e.amount, 0),
      events,
      restDays: settlement.restDays,
    };
    for (const e of events) {
      const entry = { id: e.id, uid: e.ownerId, date: e.date, amount: e.amount, reason: e.reason };
      if (e.edited) Object.assign(entry, { edited: true, baseAmount: e.baseAmount });
      entries.push(entry);
    }
  }
  entries.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));

  return {
    latestSettled: endDate ?? latestSettledDate(nowMs),
    byMember,
    entries,
  };
}
