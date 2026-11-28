// 아침 도착 기록(순수 함수). 하루(새벽 5시 기준)에서 처음 시작한 활동(기록·통제 블록)의 시각이 그날의 도착 시각이다.
// 따로 저장하지 않고 scheduleBlocks에서 계산한다.
// 시각은 그 하루의 0시부터 센 분(05:00 = 300, 다음 날 새벽 1시 = 1500)으로 다룬다.
import { DAY_START_HOUR, blockMinutes, plannerDate, shiftPlannerDate } from '../planner/scheduleTime.mjs';

export const DEFAULT_ARRIVAL_TARGET = '08:00';
// 연속 성공 일수를 셀 때 거슬러 올라가 읽는 날 수. 이보다 길면 "N일 이상"으로 보여 준다.
export const STREAK_WINDOW_DAYS = 60;
const MAX_TARGET_ENTRIES = 200;

// 블록의 startMin/endMin은 그 날짜 08:00부터 센 분이다. 하루는 05:00(-180)에 시작해 다음 날 05:00(1260)에 끝난다.
const BLOCK_ORIGIN = 8 * 60;
const DAY_START_MIN = (DAY_START_HOUR - 8) * 60;
const DAY_END_MIN = DAY_START_MIN + 24 * 60;

/** 'HH:MM' → 분. 하루가 05:00에 시작하므로 목표 시각은 05:00~23:59만 받는다. */
export function parseTargetTime(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(typeof value === 'string' ? value : '');
  if (!match) return null;
  const hour = Number(match[1]), minute = Number(match[2]);
  if (hour < DAY_START_HOUR || hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

/** 하루 0시부터 센 분 → 'HH:MM'(자정을 넘긴 시각은 00:xx로) */
export function formatClock(minutes) {
  if (!Number.isFinite(minutes)) return '';
  const value = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

/** 시점(ms) → 그 시점이 속한 하루와, 그 하루 0시부터 센 분(새벽 0~4시는 24시 이후로) */
export function plannerClock(timestamp) {
  const at = new Date(timestamp);
  const hour = at.getHours();
  return { date: plannerDate(at), minutes: (hour < DAY_START_HOUR ? hour + 24 : hour) * 60 + at.getMinutes() };
}

// 목표 시각 이력: [{ from: 'YYYY-MM-DD', time: 'HH:MM' }]. 바꾼 날부터 새 목표를 쓰고, 지난 날은 그때 목표로 판정한다.
const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export function readTargetHistory(value) {
  let data = null;
  try { data = typeof value === 'string' ? JSON.parse(value) : value; } catch { /* 기본값 사용 */ }
  if (!Array.isArray(data)) return [];
  const byDate = new Map();
  for (const entry of data) {
    if (isDate(entry?.from) && parseTargetTime(entry.time) !== null) byDate.set(entry.from, entry.time);
  }
  return [...byDate].sort(([a], [b]) => a.localeCompare(b)).slice(-MAX_TARGET_ENTRIES)
    .map(([from, time]) => ({ from, time }));
}

/** 그 날짜에 적용되는 목표 시각. 처음 정하기 전의 날은 처음 정한 목표로, 한 번도 안 정했으면 기본값으로 본다. */
export function targetForDate(history, date) {
  if (!history.length) return DEFAULT_ARRIVAL_TARGET;
  return history.filter(entry => entry.from <= date).at(-1)?.time ?? history[0].time;
}

// 처음 목표를 바꿀 때 그 전의 모든 날에 쓰던 목표(기본값)를 남기는 자리
const TARGET_ORIGIN = '1970-01-01';

/**
 * date부터 목표를 time으로 바꾼 이력(같은 날 바꾼 값은 덮어쓴다).
 * 그 전 날들은 바꾸기 전 목표로 계속 판정되도록, 처음 바꿀 때 이전 목표를 맨 앞에 남긴다.
 */
export function changeTarget(history, date, time) {
  if (!isDate(date) || parseTargetTime(time) === null) throw new Error('Invalid arrival target');
  const earlier = history.filter(entry => entry.from < date);
  const base = earlier.length ? earlier : [{ from: TARGET_ORIGIN, time: targetForDate(history, shiftPlannerDate(date, -1)) }];
  // 앞 항목과 같은 목표는 합친다.
  return readTargetHistory([...base, { from: date, time }])
    .filter((entry, index, list) => index === 0 || entry.time !== list[index - 1].time);
}

/** 날짜별 도착 시각(분). 새벽 5시를 넘겨 이어진 활동의 뒤 조각은 그날 시작한 활동이 아니므로 뺀다. */
export function arrivalsByDate(blocks) {
  const spans = [];
  const crossesDayEnd = new Set();
  for (const block of blocks ?? []) {
    if (!isDate(block?.date)) continue;
    const { startMin, endMin } = blockMinutes(block);
    if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin <= startMin) continue;
    spans.push({ date: block.date, startMin });
    if (endMin >= DAY_END_MIN) crossesDayEnd.add(block.date);
  }
  const arrivals = new Map();
  for (const { date, startMin } of spans) {
    if (startMin <= DAY_START_MIN && crossesDayEnd.has(shiftPlannerDate(date, -1))) continue;
    const minutes = BLOCK_ORIGIN + Math.max(startMin, DAY_START_MIN);
    if (!arrivals.has(date) || minutes < arrivals.get(date)) arrivals.set(date, minutes);
  }
  return arrivals;
}

/** 아직 저장되지 않은 실행 중 타이머의 시작도 그날 도착으로 본다(타이머는 정지할 때 저장된다). */
export function withRunningStart(arrivals, startTs) {
  if (!Number.isFinite(startTs)) return arrivals;
  const { date, minutes } = plannerClock(startTs);
  if (arrivals.has(date) && arrivals.get(date) <= minutes) return arrivals;
  return new Map(arrivals).set(date, minutes);
}

/**
 * 하루의 상태.
 * success: 목표 시각 안에 도착 · late: 늦게 도착 · waiting: 오늘, 아직 목표 전 · missed: 오늘, 목표가 지났는데 시작 없음
 * none: 지난 날, 기록 없음 · future: 아직 오지 않은 날
 */
export function dayStatus({ date, today, arrival, target, nowMinutes }) {
  if (date > today) return 'future';
  const targetMinutes = parseTargetTime(target) ?? parseTargetTime(DEFAULT_ARRIVAL_TARGET);
  if (Number.isFinite(arrival)) return arrival <= targetMinutes ? 'success' : 'late';
  if (date < today) return 'none';
  return nowMinutes < targetMinutes ? 'waiting' : 'missed';
}

/**
 * 오늘부터 거슬러 올라가며 이어진 성공 일수. 오늘이 아직 목표 전이면 어제부터 센다.
 * earliest(읽어 온 가장 이른 날)까지 모두 성공이면 capped=true(실제로는 더 길 수 있다).
 */
export function arrivalStreak({ arrivals, history, today, nowMinutes, earliest }) {
  const status = date => dayStatus({ date, today, arrival: arrivals.get(date), target: targetForDate(history, date), nowMinutes });
  let date = status(today) === 'waiting' ? shiftPlannerDate(today, -1) : today;
  let days = 0;
  while (status(date) === 'success') {
    days++;
    if (date <= earliest) return { days, capped: true };
    date = shiftPlannerDate(date, -1);
  }
  return { days, capped: false };
}

/** 한 달(year, month: 0~11)의 날짜별 결과와 요약 */
export function arrivalMonth({ arrivals, history, today, nowMinutes, year, month }) {
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const count = new Date(year, month + 1, 0).getDate();
  const days = Array.from({ length: count }, (_, index) => {
    const date = `${prefix}-${String(index + 1).padStart(2, '0')}`;
    const target = targetForDate(history, date);
    const arrival = arrivals.get(date) ?? null;
    return { date, day: index + 1, arrival, target, status: dayStatus({ date, today, arrival, target, nowMinutes }) };
  });
  // 오늘이 아직 목표 전이면 판정이 끝나지 않았으므로 이번 달 집계에서 뺀다.
  const judged = days.filter(day => !['future', 'waiting'].includes(day.status));
  const arrived = days.filter(day => day.arrival !== null);
  return {
    days,
    judgedDays: judged.length,
    successDays: judged.filter(day => day.status === 'success').length,
    arrivedDays: arrived.length,
    averageArrival: arrived.length ? Math.round(arrived.reduce((sum, day) => sum + day.arrival, 0) / arrived.length) : null,
  };
}

/** 이번 달과 연속 일수 계산에 필요한 날짜들(달의 날 + 최근 STREAK_WINDOW_DAYS일 + 달 첫날의 전날) */
export function arrivalDates(year, month, today) {
  const dates = new Set();
  const count = new Date(year, month + 1, 0).getDate();
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  for (let day = 1; day <= count; day++) dates.add(`${prefix}-${String(day).padStart(2, '0')}`);
  dates.add(shiftPlannerDate(`${prefix}-01`, -1));
  // 연속 일수의 맨 앞날이 이어진 활동인지 보려면 그 전날도 필요하다.
  for (let back = 0; back <= STREAK_WINDOW_DAYS; back++) dates.add(shiftPlannerDate(today, -back));
  return [...dates].sort();
}

export const streakEarliest = today => shiftPlannerDate(today, -(STREAK_WINDOW_DAYS - 1));
