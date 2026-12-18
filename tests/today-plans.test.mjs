import test from 'node:test';
import assert from 'node:assert/strict';
import { daySlot, duePlans, nextSlotChange, remainingPlans, todayPlanItems } from '../src/features/tasks/todayPlans.mjs';

const at = (hour, minute = 0) => new Date(2026, 11, 19, hour, minute);
const task = (id, timeSlot, completed = false) => ({ id, title: id, dueDate: '2026-12-19', timeSlot, completed });
const items = list => todayPlanItems(list, [], '2026-12-19', []);
const keys = list => list.map(item => item.key);

test('오후는 12시, 저녁은 18시부터이고 새벽 5시 전은 전날 저녁이다', () => {
  assert.deepEqual([at(4, 59), at(5), at(11, 59), at(12), at(17, 59), at(18), at(0)].map(daySlot),
    ['저녁', '오전', '오전', '오후', '오후', '저녁', '저녁']);
  assert.deepEqual([at(3), at(5), at(12), at(18)].map(value => { const next = nextSlotChange(value); return [next.getDate(), next.getHours()]; }),
    [[19, 5], [19, 12], [19, 18], [20, 5]]);
});

test('지금 시간대 → 시간대 없는 것 → 가까운 앞 시간대 순서이고 뒤 시간대는 뺀다', () => {
  const list = items([task('m', '오전'), task('a', '오후'), task('e', '저녁'), task('none')]);
  assert.deepEqual(keys(duePlans(list, '오전')), ['m', 'none']);
  assert.deepEqual(keys(duePlans(list, '오후')), ['a', 'none', 'm']);
  assert.deepEqual(keys(duePlans(list, '저녁')), ['e', 'none', 'a', 'm']);
  assert.deepEqual(duePlans(list, '저녁').map(item => item.earlier), [false, false, true, true]);
});

test('2개까지 보이고 앞 시간대에 남은 일은 따로 센다', () => {
  const due = duePlans(items([task('m', '오전'), task('m2', '오전', true), task('a1', '오후'), task('a2', '오후'), task('a3', '오후')]), '오후');
  const view = remainingPlans(due, new Set(), false);
  assert.deepEqual([keys(view.rows), view.left, view.more, view.earlier], [['a1', 'a2'], 4, 1, 1]);
  assert.deepEqual(keys(remainingPlans(due, new Set(), true).rows), ['a1', 'a2', 'a3', 'm']);
});

test('지금 시간대 계획이 없거나 다 했으면 앞 시간대 것을 바로 보인다', () => {
  const due = duePlans(items([task('m', '오전'), task('a', '오후', true)]), '오후');
  const view = remainingPlans(due, new Set(), false);
  assert.deepEqual([keys(view.rows), view.more, view.earlier], [['m'], 0, 0]);
  // 방금 체크한 것은 창을 닫을 때까지 남는다
  assert.deepEqual(keys(remainingPlans(due, new Set(['a']), false).rows), ['a']);
});
