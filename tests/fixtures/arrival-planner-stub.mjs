// 아침 도착 화면 검증용 plannerService 대체. 오늘을 기준으로 정한 기록을 돌려준다.
import { shiftPlannerDate, plannerDate } from '../../src/features/planner/scheduleTime.mjs';

const at = (date, hour, minute, length = 30) => {
  const startMin = ((hour < 5 ? hour + 24 : hour) - 8) * 60 + minute;
  return { id: `${date}-${hour}-${minute}`, date, startMin, endMin: startMin + length };
};
export function fixtureBlocks() {
  const today = plannerDate();
  const day = back => shiftPlannerDate(today, -back);
  return [
    at(today, 6, 10),
    at(day(1), 6, 30), at(day(1), 13, 0),
    { ...at(day(2), 7, 0), kind: 'control' },
    at(day(3), 9, 0),
  ];
}
export const requested = [];
export function subscribeAllBlocks(_uid, dates, cb) {
  requested.push(dates);
  const blocks = fixtureBlocks().filter(block => dates.includes(block.date));
  setTimeout(() => cb(blocks), 0);
  return () => {};
}
