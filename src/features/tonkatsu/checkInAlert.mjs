// 돈까스 인증 PC 알림 규칙. 시각은 하루 기준과 같은 한국 시간으로 센다.
import { CATEGORY_KR, DAY_START_HOUR, addDays, baseDate, countInMonth, countInWeek, iterPlans, lastDayOfMonth,
  monthlyTarget, WEEKDAY_NAMES, weekBounds, weekday, weeklyTarget } from './tonkatsuCore.mjs';
import { viewAsOfDate } from '../groups/groupSettlement.mjs';

export const DEFAULT_ALERT_TIME = '00:30';
const KST_OFFSET_MS = 9 * 3600e3;

/** 'HH:MM' 형식이면 그대로, 아니면 null */
export function parseAlertTime(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value ?? '');
  return match ? { hour: Number(match[1]), minute: Number(match[2]) } : null;
}

/** 하루(date, 5시 기준) 안에서 알림 시각의 실제 시점(ms). 0~4시는 다음 달력 날짜의 새벽 */
export function alertMoment(date, time) {
  const parsed = parseAlertTime(time);
  if (!parsed) return null;
  const day = parsed.hour < DAY_START_HOUR ? addDays(date, 1) : date;
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d, parsed.hour, parsed.minute) - KST_OFFSET_MS;
}

/**
 * 오늘 인증하지 않으면 오늘 밤 정산에서 벌금이 되는 계획 (bot/core.py find_missed_plans 기준).
 * 주간·월간은 마지막 날(일요일·말일)에 목표가 모자랄 때만, 반복·제한 계획은 넣지 않는다.
 */
export function dueTodayPlans(view, date) {
  if ((view.rest_history || []).includes(date) || (view.exemptions || []).includes(date)) return [];
  const due = [];
  for (const [category, plan] of iterPlans(view, ['Daily', 'Routine', 'Weekly', 'Monthly', 'OneTime'])) {
    const history = plan.history || [];
    const started = plan.created_at || '2000-01-01';
    if (history.includes(date)) continue;
    if (category === 'Daily') { if (date >= started) due.push([category, plan]); }
    else if (category === 'Routine') {
      if (date >= started && (plan.days || []).includes(WEEKDAY_NAMES[weekday(date)])) due.push([category, plan]);
    } else if (category === 'Weekly') {
      if (weekday(date) === 6 && started <= weekBounds(date)[0] && countInWeek(history, date) < weeklyTarget(view, plan, date)) due.push([category, plan]);
    } else if (category === 'Monthly') {
      if (Number(date.slice(8)) === lastDayOfMonth(date) && started <= `${date.slice(0, 7)}-01`
        && countInMonth(history, date) < monthlyTarget(view, plan, date)) due.push([category, plan]);
    } else if (plan.deadline === date && !plan.completed) due.push([category, plan]);
  }
  return due;
}

/**
 * 지금 알림을 보내야 하는지. 알림 시각이 지났고 그날 아직 보내지 않았으면 그날 날짜를 돌려준다.
 * 앱을 알림 시각 뒤(정산 전)에 켰거나 절전에서 깨어났으면 그때 보낸다.
 */
export function alertDateDue(time, sentDate, nowMs = Date.now()) {
  const date = baseDate(nowMs);
  const moment = alertMoment(date, time);
  return moment !== null && nowMs >= moment && sentDate !== date ? date : null;
}

export function alertMessage(due) {
  const names = due.map(([category, plan]) => `[${CATEGORY_KR[category]}] ${plan.content}`);
  const shown = names.slice(0, 4).join('\n');
  return {
    title: `돈까스 인증 ${due.length}개가 남았어요`,
    body: names.length > 4 ? `${shown}\n외 ${names.length - 4}개` : shown,
  };
}

/** 가입한 모든 친구 그룹의 plans·checkIns·offDays가 로드되었는지 */
export function allGroupsLoaded(groups, dataById) {
  if (!groups?.length) return true;
  return groups.every((group) => {
    const data = dataById?.[group.id];
    return Boolean(data?.plans && data?.checkIns && data?.offDays);
  });
}

/** 오늘 인증하지 않으면 벌금이 되는 친구 그룹 계획 목록: [category, plan, groupName] */
export function dueTodayGroupPlans(groups, dataById, uid, date) {
  if (!uid || !groups?.length) return [];
  const due = [];
  for (const group of groups) {
    const data = dataById?.[group.id];
    if (!data?.plans || !data?.checkIns || !data?.offDays) continue;
    const view = viewAsOfDate(data, uid, date);
    for (const [category, plan] of dueTodayPlans(view, date)) {
      due.push([category, plan, group.name || '친구 그룹']);
    }
  }
  return due;
}

/** 돈까스·친구 그룹 미인증 계획을 합친 PC 알림 내용과 클릭 시 열 탭('checkin' | 'groups') */
export function combinedAlertMessage({ tonkatsuDue = [], groupDue = [] }) {
  if (tonkatsuDue.length && !groupDue.length) {
    return { ...alertMessage(tonkatsuDue), target: 'checkin' };
  }
  const uniqueGroups = new Set(groupDue.map(([, , groupName]) => groupName));
  const showGroupName = uniqueGroups.size > 1 || tonkatsuDue.length > 0;
  const formatGroup = ([category, plan, groupName]) =>
    showGroupName ? `[${groupName} · ${CATEGORY_KR[category]}] ${plan.content}` : `[${CATEGORY_KR[category]}] ${plan.content}`;
  const lines = [
    ...tonkatsuDue.map(([category, plan]) => `[돈까스 · ${CATEGORY_KR[category]}] ${plan.content}`),
    ...groupDue.map(formatGroup),
  ];
  const shown = lines.slice(0, 4).join('\n');
  const body = lines.length > 4 ? `${shown}\n외 ${lines.length - 4}개` : shown;
  const total = lines.length;
  if (!tonkatsuDue.length) {
    const title = uniqueGroups.size === 1
      ? `${[...uniqueGroups][0]} 인증 ${total}개가 남았어요`
      : `친구 그룹 인증 ${total}개가 남았어요`;
    return { title, body, target: 'groups' };
  }
  return { title: `오늘 인증 ${total}개가 남았어요`, body, target: 'checkin' };
}
