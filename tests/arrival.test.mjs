import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ARRIVAL_TARGET, STREAK_WINDOW_DAYS, arrivalDates, arrivalMonth, arrivalStreak, arrivalsByDate, changeTarget,
  dayStatus, formatClock, parseTargetTime, plannerClock, readTargetHistory, streakEarliest, targetForDate, withRunningStart } from '../src/features/habits/arrivalCore.mjs';

// 블록의 startMin/endMin은 그 날짜 08:00부터 센 분이다.
const at = (date, clock, length = 30, extra = {}) => {
  const [hour, minute] = clock.split(':').map(Number);
  const startMin = ((hour < 5 ? hour + 24 : hour) - 8) * 60 + minute;
  return { date, startMin, endMin: startMin + length, ...extra };
};

test('the first activity of the day (study or control, 05:00 boundary) is the arrival time', () => {
  const arrivals = arrivalsByDate([
    at('2026-11-10', '09:30'),
    at('2026-11-10', '07:12', 20, { kind: 'control' }),
    at('2026-11-10', '13:00'),
    // 새벽 1시 기록은 전날(9일)의 늦은 밤이라 10일 도착이 아니다
    at('2026-11-09', '01:00'),
    at('2026-11-09', '22:00'),
    // 예전 슬롯 형식(startSlot은 08:00부터 15분 단위)
    { date: '2026-11-11', startSlot: 4, endSlot: 6 },
    // 깨진 블록은 무시
    { date: '2026-11-12', startMin: 100, endMin: 100 },
    { date: 'bad', startMin: 0, endMin: 10 },
  ]);
  assert.equal(formatClock(arrivals.get('2026-11-10')), '07:12');
  assert.equal(formatClock(arrivals.get('2026-11-09')), '22:00');
  assert.equal(formatClock(arrivals.get('2026-11-11')), '09:00');
  assert.equal(arrivals.has('2026-11-12'), false);
  assert.equal(arrivals.size, 3);
});

test('a session that runs past 05:00 does not count as the next day arrival', () => {
  // 03:00~06:00 타이머는 5시에서 나뉘어 9일 03:00~05:00, 10일 05:00~06:00으로 저장된다
  const blocks = [at('2026-11-09', '03:00', 120), at('2026-11-10', '05:00', 60), at('2026-11-10', '09:10')];
  assert.equal(formatClock(arrivalsByDate(blocks).get('2026-11-10')), '09:10');
  // 전날 이어진 기록이 없으면 05:00 시작도 그날 도착이다
  assert.equal(formatClock(arrivalsByDate([at('2026-11-10', '05:00', 60)]).get('2026-11-10')), '05:00');
  // 이어진 조각만 있는 날은 도착 기록이 없다
  assert.equal(arrivalsByDate(blocks.slice(0, 2)).has('2026-11-10'), false);
});

test('a running timer that has not been saved yet counts as arrival', () => {
  const start = new Date(2026, 10, 10, 6, 45).getTime();
  const saved = arrivalsByDate([at('2026-11-10', '09:00')]);
  const merged = withRunningStart(saved, start);
  assert.equal(formatClock(merged.get('2026-11-10')), '06:45');
  assert.equal(formatClock(saved.get('2026-11-10')), '09:00', 'input map is not mutated');
  assert.equal(withRunningStart(saved, null), saved);
  // 저장된 기록이 더 이르면 그대로
  assert.equal(formatClock(withRunningStart(arrivalsByDate([at('2026-11-10', '06:00')]), start).get('2026-11-10')), '06:00');
  // 새벽 2시에 시작한 타이머는 전날 밤
  assert.deepEqual(plannerClock(new Date(2026, 10, 11, 2, 5).getTime()), { date: '2026-11-10', minutes: 26 * 60 + 5 });
});

test('target time is versioned by date and only accepts 05:00–23:59', () => {
  assert.equal(parseTargetTime('07:30'), 450);
  for (const bad of ['04:59', '24:00', '7:30', '07:60', null, 'x']) assert.equal(parseTargetTime(bad), null, String(bad));
  assert.deepEqual(readTargetHistory(null), []);
  assert.deepEqual(readTargetHistory('not-json'), []);
  assert.equal(targetForDate([], '2026-11-10'), DEFAULT_ARRIVAL_TARGET);
  // 처음 바꾸면 그 전 날들은 바꾸기 전 목표(기본 08:00)로 남는다
  let history = changeTarget([], '2026-11-20', '07:30');
  assert.deepEqual(history, [{ from: '1970-01-01', time: DEFAULT_ARRIVAL_TARGET }, { from: '2026-11-20', time: '07:30' }]);
  history = changeTarget(history, '2026-11-20', '07:00'); // 같은 날 다시 바꾸면 덮어쓴다
  assert.deepEqual(history, [{ from: '1970-01-01', time: '08:00' }, { from: '2026-11-20', time: '07:00' }]);
  assert.equal(targetForDate(history, '2026-11-05'), '08:00');
  assert.equal(targetForDate(history, '2026-11-19'), '08:00');
  assert.equal(targetForDate(history, '2026-11-25'), '07:00');
  // 같은 목표로 되돌리면 항목을 합친다
  assert.deepEqual(changeTarget(history, '2026-11-20', '08:00'), [{ from: '1970-01-01', time: '08:00' }]);
  assert.deepEqual(changeTarget([], '2026-11-20', '08:00'), [{ from: '1970-01-01', time: '08:00' }]);
  assert.throws(() => changeTarget(history, '2026-11-25', '04:00'));
  // 처음 정하기 전의 날은 처음 항목을 쓴다(깨진 이력 대비)
  assert.equal(targetForDate([{ from: '2026-11-10', time: '06:30' }], '2026-11-01'), '06:30');
  // 깨진 항목은 버리고 날짜순으로 정리한다
  assert.deepEqual(readTargetHistory(JSON.stringify([{ from: '2026-11-20', time: '07:00' }, { from: 'x', time: '08:00' },
    { from: '2026-11-01', time: '03:00' }, { from: '1970-01-01', time: '08:00' }])), history);
});

test('day status compares arrival with that day target, and today waits until the target passes', () => {
  const base = { today: '2026-11-10', target: '08:00', nowMinutes: 7 * 60 };
  assert.equal(dayStatus({ ...base, date: '2026-11-09', arrival: 8 * 60 }), 'success', 'arriving exactly on target is a success');
  assert.equal(dayStatus({ ...base, date: '2026-11-09', arrival: 8 * 60 + 1 }), 'late');
  assert.equal(dayStatus({ ...base, date: '2026-11-09', arrival: null }), 'none');
  assert.equal(dayStatus({ ...base, date: '2026-11-10', arrival: null }), 'waiting');
  assert.equal(dayStatus({ ...base, date: '2026-11-10', arrival: null, nowMinutes: 8 * 60 }), 'missed');
  assert.equal(dayStatus({ ...base, date: '2026-11-11', arrival: null }), 'future');
});

test('streak counts consecutive successes back from today (or yesterday while today is still waiting)', () => {
  const history = [{ from: '2026-11-01', time: '08:00' }];
  const blocks = [at('2026-11-06', '09:00'), at('2026-11-07', '07:50'), at('2026-11-08', '07:00'), at('2026-11-09', '06:30')];
  const arrivals = arrivalsByDate(blocks);
  const earliest = streakEarliest('2026-11-10');
  const streak = extra => arrivalStreak({ arrivals, history, today: '2026-11-10', earliest, ...extra });
  assert.deepEqual(streak({ nowMinutes: 7 * 60 }), { days: 3, capped: false });
  // 목표가 지났는데 오늘 시작이 없으면 끊긴다
  assert.deepEqual(streak({ nowMinutes: 9 * 60 }), { days: 0, capped: false });
  // 오늘 성공하면 오늘까지 센다
  const withToday = withRunningStart(arrivals, new Date(2026, 10, 10, 7, 40).getTime());
  assert.deepEqual(arrivalStreak({ arrivals: withToday, history, today: '2026-11-10', earliest, nowMinutes: 9 * 60 }), { days: 4, capped: false });
  // 목표를 당긴 날부터는 새 목표로 판정한다(지난 날은 그대로)
  const stricter = changeTarget([], '2026-11-09', '06:00');
  assert.deepEqual(arrivalStreak({ arrivals, history: stricter, today: '2026-11-10', earliest, nowMinutes: 5 * 60 }), { days: 0, capped: false });
  // 읽어 온 기간 전체가 성공이면 "이상"으로 표시한다
  const all = new Map(Array.from({ length: STREAK_WINDOW_DAYS + 5 }, (_, back) => {
    const d = new Date(2026, 10, 10 - back);
    return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, 6 * 60];
  }));
  assert.deepEqual(arrivalStreak({ arrivals: all, history, today: '2026-11-10', earliest, nowMinutes: 9 * 60 }),
    { days: STREAK_WINDOW_DAYS, capped: true });
});

test('month summary lists every day with status, success count and average arrival', () => {
  const history = [{ from: '2026-11-01', time: '08:00' }];
  const arrivals = arrivalsByDate([at('2026-11-01', '07:00'), at('2026-11-02', '09:00'), at('2026-11-04', '08:00')]);
  const month = arrivalMonth({ arrivals, history, today: '2026-11-05', nowMinutes: 6 * 60, year: 2026, month: 10 });
  assert.equal(month.days.length, 30);
  assert.deepEqual(month.days.slice(0, 6).map(day => day.status), ['success', 'late', 'none', 'success', 'waiting', 'future']);
  assert.equal(month.successDays, 2);
  assert.equal(month.judgedDays, 4, 'today is not judged while still waiting');
  assert.equal(month.arrivedDays, 3);
  assert.equal(formatClock(month.averageArrival), '08:00');
  assert.equal(arrivalMonth({ arrivals: new Map(), history, today: '2026-11-05', nowMinutes: 0, year: 2026, month: 10 }).averageArrival, null);
});

test('subscribed dates cover the month, the day before it and the streak window', () => {
  const dates = arrivalDates(2026, 10, '2026-11-28');
  assert.ok(dates.includes('2026-10-31'));
  assert.ok(dates.includes('2026-11-30'));
  assert.ok(dates.includes(streakEarliest('2026-11-28')));
  assert.equal(new Set(dates).size, dates.length);
  assert.deepEqual(dates, [...dates].sort());
});
