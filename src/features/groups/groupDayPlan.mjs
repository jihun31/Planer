// 친구 그룹 계획을 하루 계획(오늘 할 일)에 고정해 보여 주고 체크하는 판단 (순수 함수).
// 할 일 데이터를 따로 만들지 않고 그룹 계획(planSlot)과 인증 기록(checkIns)을 그대로 쓴다.
// 날짜는 그룹 규칙(한국 시간 새벽 5시 경계)의 'YYYY-MM-DD'.
import {
  WEEKDAY_NAMES,
  buildViews,
  countInMonth,
  countInWeek,
  daysBetween,
  monthlyTarget,
  weekday,
  weeklyTarget,
} from '../tonkatsu/tonkatsuCore.mjs';
import { canCheckInDate } from './groupSettlement.mjs';
import { friendPlanSlot } from './groupWrites.mjs';
import { planItemsOf } from './planLabels.mjs';

/** 그날 인증한 계획인지 (목표는 그날 달성한 것만) */
export function friendPlanDoneOn(category, plan, date) {
  if (category === 'OneTime') return Boolean(plan.completed) && plan.completed_at === date;
  return (plan.history || []).includes(date);
}

/**
 * 그날 하루 계획에 올릴 계획인지: 인증이 필요한 날이거나 그날 이미 인증한 날.
 * - 매일: 시작일부터 매일 / 요일: 정한 요일 / N일마다: 마지막 인증에서 N일이 찼거나 아직 기록이 없을 때
 * - 주 N회·월 N회: 그 주·달 횟수를 채우기 전까지(휴식·면제일만큼 목표가 줄어든다)
 * - 목표(한 번): 마감일 당일, 또는 달성한 날
 * - 제한 계획은 올리지 않는다.
 */
export function friendPlanDueOn(view, category, plan, date) {
  if (category === 'Limit') return false;
  if (date < (plan.created_at || plan.startDate || '2000-01-01')) return false;
  if (friendPlanDoneOn(category, plan, date)) return true;
  if (category === 'OneTime') return !plan.completed && plan.deadline === date;
  const history = plan.history || [];
  if (category === 'Daily') return true;
  if (category === 'Routine') {
    const days = plan.days || [];
    return !days.length || days.includes(WEEKDAY_NAMES[weekday(date)]);
  }
  if (category === 'Weekly') return countInWeek(history, date) < weeklyTarget(view, plan, date);
  if (category === 'Monthly') return countInMonth(history, date) < monthlyTarget(view, plan, date);
  if (category === 'Interval') {
    const last = history.filter((d) => d < date).at(-1);
    return !last || daysBetween(date, last) >= (plan.interval ?? 1);
  }
  return false;
}

/** 한 그룹 데이터(plans·checkIns·offDays)에서 내 뷰 */
export function myGroupView({ plans = [], checkIns = [], offDays = [] }, uid) {
  const views = buildViews({
    plans: plans.filter((p) => p.ownerId === uid),
    checkIns: checkIns.filter((c) => c.ownerId === uid),
    offDays: offDays.filter((o) => o.ownerId === uid),
    members: [{ id: uid }],
  });
  return views[uid] || { completed_goals: [], rest_history: [], exemptions: [] };
}

/**
 * 하루 계획에 올릴 그룹 계획 목록 (그룹 순서 → 계획 화면 순서).
 * dataById: { [groupId]: { plans, checkIns, offDays } } — 아직 다 읽지 못한 그룹은 건너뛴다.
 * 반환: [{ key, groupId, groupName, category, plan, slot, done }]
 */
export function groupDayPlanItems({ groups = [], dataById = {}, uid, date }) {
  if (!uid || !date) return [];
  const items = [];
  for (const group of groups) {
    const data = dataById[group.id];
    if (!data?.plans || !data?.checkIns || !data?.offDays) continue;
    const view = myGroupView(data, uid);
    const goals = (view.completed_goals || []).map((plan) => ({ category: 'OneTime', plan }));
    for (const { category, plan } of [...planItemsOf(view), ...goals]) {
      const slot = friendPlanSlot(plan, plan.planSlot);
      if (!slot || !friendPlanDueOn(view, category, plan, date)) continue;
      items.push({
        key: `group-${group.id}-${plan.id}`,
        groupId: group.id,
        groupName: group.name || '',
        category,
        plan,
        slot,
        done: friendPlanDoneOn(category, plan, date),
      });
    }
  }
  return items;
}

/**
 * 하루 계획에서 체크(또는 해제)했을 때 할 일. 그룹 탭과 같은 범위만 허용한다.
 * - 인증 가능한 날(그날 05:00 ~ 다음 날 12:00 KST)이 아니면 null(바꿀 수 없음)
 * - 인증했으면 { type: 'cancel', checkInId } — 목표는 달성 취소까지 같이 된다
 * - 아니면 { type: 'checkIn' }
 */
export function groupDayPlanAction(item, date, nowMs = Date.now()) {
  if (!item || !canCheckInDate(date, nowMs)) return null;
  if (item.done) return { type: 'cancel', checkInId: `${item.plan.id}_${date}` };
  if (item.plan.completed || date < (item.plan.created_at || item.plan.startDate || '2000-01-01')) return null;
  return { type: 'checkIn' };
}
