// 학습 기록(scheduleBlocks) 연동 계획의 자동 인증 계산 (순수 함수).
import { blockMinutes } from '../planner/scheduleTime.mjs';
import { isStudyBlock } from '../planner/blockKind.mjs';
import { activityIncluded, activitySelectionForDate } from '../learning/learningStats.mjs';
import { addDays, baseDate, buildViews, checkInTag } from '../tonkatsu/tonkatsuCore.mjs';
import { canCheckInDate } from './groupSettlement.mjs';

function unionMinutes(ranges) {
  let minutes = 0;
  let previousEnd = -Infinity;
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    minutes += Math.max(0, end - Math.max(start, previousEnd));
    previousEnd = Math.max(previousEnd, end);
  }
  return minutes;
}

/**
 * 특정 날짜(date, 새벽 5시 기준)의 학습 시간(분)을 계산한다.
 * - activityId가 있으면 해당 활동의 학습 블록만 합산.
 * - activityId가 null이면 학습 기록 탭과 동일한 포함 규칙으로 전체 학습 시간을 합산.
 * - 아직 지나지 않은 미래 시각의 블록은 제외한다.
 */
export function studyMinutesForDate({
  blocks = [],
  history = [],
  activities = [],
  date,
  now = new Date(),
  activityId = null,
}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return 0;
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const today = baseDate(nowMs);
  if (date > today) return 0;

  // 한국 시간 08:00 기준으로 경과 분 계산 (PC 시간대와 무관하게 KST 5시 경계와 일치)
  const [y, m, d] = date.split('-').map(Number);
  const eightAmKstMs = Date.UTC(y, m - 1, d, 8 - 9, 0, 0);
  const elapsed = Math.floor((nowMs - eightAmKstMs) / 60000);
  const activityMap = Object.fromEntries(activities.map((a) => [a.id, a]));
  const selection = activityId ? null : activitySelectionForDate(history, date);

  const ranges = [];
  for (const block of blocks) {
    if (!isStudyBlock(block) || block.date !== date) continue;
    const { startMin, endMin } = blockMinutes(block);
    if (!Number.isFinite(startMin) || !Number.isFinite(endMin)) continue;
    const start = Math.max(-180, startMin);
    const end = Math.min(1260, endMin, elapsed);
    if (end <= start) continue;

    if (activityId) {
      if (block.activityId !== activityId) continue;
    } else if (block.activityId) {
      if (!activityIncluded(history, selection, activityMap[block.activityId], block.activityId)) continue;
    } else if (block.learningIncluded === false || (selection && block.learningIncluded !== true)) {
      continue;
    }
    ranges.push([start, end]);
  }
  return unionMinutes(ranges);
}

/**
 * 아직 자동 인증되지 않았고 학습 기록 목표 시간을 채운 계획 목록을 찾는다.
 * 오늘과 (낮 12시 마감 전이라면) 어제를 모두 검사한다.
 */
export function findAutoCheckInCandidates({
  plans = [],
  checkIns = [],
  offDays = [],
  ownerId,
  blocks = [],
  history = [],
  activities = [],
  now = new Date(),
}) {
  if (!ownerId) return [];
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const today = baseDate(nowMs);
  const yesterday = addDays(today, -1);
  const dates = canCheckInDate(yesterday, nowMs) ? [yesterday, today] : [today];

  const views = buildViews({
    plans: plans.filter((p) => p.ownerId === ownerId),
    checkIns: checkIns.filter((c) => c.ownerId === ownerId),
    offDays: offDays.filter((o) => o.ownerId === ownerId),
    members: [{ id: ownerId }],
  });
  const myView = views[ownerId] || { completed_goals: [], rest_history: [], exemptions: [] };
  const minuteCache = new Map();
  const minutesOf = (date, activityId) => {
    const key = `${date}|${activityId || ''}`;
    if (!minuteCache.has(key)) {
      minuteCache.set(key, studyMinutesForDate({ blocks, history, activities, date, now: nowMs, activityId }));
    }
    return minuteCache.get(key);
  };

  const candidates = [];
  for (const plan of plans) {
    if (plan.ownerId !== ownerId || plan.status !== 'active' || plan.verifyMode !== 'study' || plan.category === 'Limit') continue;
    const target = Number(plan.targetMinutes);
    if (!Number.isInteger(target) || target < 1) continue;

    for (const date of dates) {
      if (date < (plan.startDate || '2000-01-01')) continue;
      if (!canCheckInDate(date, nowMs)) continue;
      const viewPlan = (myView[plan.category] || []).find((p) => p.id === plan.id);
      if (!viewPlan) continue;
      if (checkInTag(myView, plan.category, viewPlan, date) === null) continue;
      const achievedMinutes = minutesOf(date, plan.activityId || null);
      if (achievedMinutes >= target) {
        candidates.push({ plan: viewPlan, date, achievedMinutes });
      }
    }
  }
  return candidates;
}

/**
 * 자동 인증(source 'auto')했지만 학습 블록을 지우거나 줄여 지금은 목표 시간에 못 미치는 인증 목록.
 * 아직 마감 전인 날짜(오늘, 낮 12시 전이면 어제)만 되돌린다. 양심 인증은 건드리지 않는다.
 */
export function findAutoCheckInRevocations({
  plans = [],
  checkIns = [],
  ownerId,
  blocks = [],
  history = [],
  activities = [],
  now = new Date(),
}) {
  if (!ownerId) return [];
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const views = buildViews({
    plans: plans.filter((p) => p.ownerId === ownerId),
    checkIns: checkIns.filter((c) => c.ownerId === ownerId),
    members: [{ id: ownerId }],
  });
  const myView = views[ownerId] || {};
  const viewPlans = new Map();
  for (const value of Object.values(myView)) {
    if (!Array.isArray(value)) continue;
    for (const p of value) if (p?.id) viewPlans.set(p.id, p);
  }

  const revocations = [];
  for (const checkIn of checkIns) {
    if (checkIn.ownerId !== ownerId || checkIn.source !== 'auto' || !checkIn.id) continue;
    if (!canCheckInDate(checkIn.date, nowMs)) continue;
    const plan = viewPlans.get(checkIn.planId);
    if (!plan || plan.verifyMode !== 'study' || plan.category === 'Limit') continue;
    const target = Number(plan.targetMinutes);
    if (!Number.isInteger(target) || target < 1) continue;
    const achievedMinutes = studyMinutesForDate({
      blocks, history, activities, date: checkIn.date, now: nowMs, activityId: plan.activityId || null,
    });
    if (achievedMinutes < target) revocations.push({ plan, checkInId: checkIn.id, date: checkIn.date, achievedMinutes });
  }
  return revocations;
}
