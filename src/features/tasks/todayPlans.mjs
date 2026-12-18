import { DAY_START_HOUR } from '../planner/scheduleTime.mjs';
import { PLAN_SLOTS, isSkipped, planChecked, planHabits } from '../habits/habitCore.mjs';

// 오늘 계획(할 일 + 하루 계획에 고정한 습관·친구 그룹 계획)을 한 목록으로 만들고, 지금 시간대까지의 계획을 고른다(순수 함수).
const AFTERNOON_HOUR = 12;
const EVENING_HOUR = 18;
const slotIndex = item => { const index = PLAN_SLOTS.indexOf(item.timeSlot); return index < 0 ? PLAN_SLOTS.length : index; };

/** 지금 시간대. 새벽 5시 전은 아직 전날 저녁이다(계획 날짜도 전날). */
export function daySlot(value = new Date()) {
  const hour = value.getHours();
  if (hour < DAY_START_HOUR || hour >= EVENING_HOUR) return '저녁';
  return hour < AFTERNOON_HOUR ? '오전' : '오후';
}

/** 날짜나 시간대가 다음으로 바뀌는 시각 */
export function nextSlotChange(value = new Date()) {
  const next = new Date(value);
  const hour = [DAY_START_HOUR, AFTERNOON_HOUR, EVENING_HOUR].find(start => value.getHours() < start);
  if (hour === undefined) next.setDate(next.getDate() + 1);
  next.setHours(hour ?? DAY_START_HOUR, 0, 0, 0);
  return next;
}

// 할 일과 하루 계획에 고정한 습관·친구 그룹 계획을 한 줄에 같이 보여 주려고 같은 모양으로 바꾼다.
// 같은 칸 안에서는 하루 계획 화면(TodayMain)처럼 습관 → 그룹 계획 → 할 일 순서다. 쉬는 날로 기록한 습관은 뺀다.
export function todayPlanItems(tasks, habits, date, groupItems) {
  const taskItems = tasks.filter(task => task.dueDate === date).map(task => ({
    key: task.id, title: task.title, label: task.title, timeSlot: task.timeSlot, checked: Boolean(task.completed),
    habitFirst: 2, order: task.createdAtMs ?? 0, task,
  }));
  const habitItems = PLAN_SLOTS.flatMap(slot => planHabits(habits, date, slot))
    .filter(habit => !isSkipped(habit, date))
    .map((habit, order) => ({
      key: 'habit-' + habit.id, title: (habit.emoji ? habit.emoji + ' ' : '') + habit.name, label: habit.name, timeSlot: habit.planSlot,
      checked: planChecked(habit, date), habitFirst: 0, order, habit,
    }));
  const groupRows = groupItems.map((group, order) => ({
    key: group.key, title: group.plan.content, label: group.plan.content, timeSlot: group.slot,
    checked: group.done, habitFirst: 1, order, group,
  }));
  return [...habitItems, ...groupRows, ...taskItems]
    .sort((a, b) => slotIndex(a) - slotIndex(b) || a.habitFirst - b.habitFirst || a.order - b.order)
    .map(item => ({ ...item, date }));
}

/** 지금 시간대까지의 계획: 지금 시간대 → 시간대 없는 것 → 앞 시간대(가까운 것부터, earlier). 뒤 시간대 계획은 뺀다. */
export function duePlans(items, slot) {
  const now = PLAN_SLOTS.indexOf(slot);
  const rank = item => { const index = slotIndex(item); return index === now ? 0 : index === PLAN_SLOTS.length ? 1 : 1 + now - index; };
  return items.filter(item => slotIndex(item) <= now || slotIndex(item) === PLAN_SLOTS.length)
    .map(item => ({ ...item, earlier: slotIndex(item) < now }))
    .sort((a, b) => a.earlier - b.earlier || rank(a) - rank(b));
}

/** 다음 활동 창에 보일 계획. seen: 창을 연 뒤 남아 있던 계획의 key(방금 체크한 것을 되돌릴 수 있게 남긴다). electron/timer-popup.js의 planRows와 같은 규칙. */
export function remainingPlans(items, seen, expanded, limit = 2) {
  const shown = items.filter(item => !item.checked || seen.has(item.key));
  const current = shown.filter(item => !item.earlier);
  const main = current.length ? current : shown;
  return {
    rows: expanded ? shown : main.slice(0, limit),
    left: shown.filter(item => !item.checked).length,
    more: expanded ? 0 : Math.max(0, main.length - limit),
    earlier: expanded || !current.length ? 0 : shown.filter(item => item.earlier && !item.checked).length,
  };
}
