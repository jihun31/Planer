import test from 'node:test';
import assert from 'node:assert/strict';
import { petArtAt, petTimerArtWidth, petTimerSchedule } from '../src/features/pet/petModel.mjs';

const START = Date.UTC(2026, 11, 8, 1, 0, 0);
const at = minutes => START + minutes * 60000;

test('공부 타이머는 목표 25/50/75/100%를 넘는 시각마다 다음 단계 그림으로 바뀐다', () => {
  // 목표 100분, 오늘 기록 10분: 25분·50분·75분·100분이 되는 시각(15·40·65·90분 뒤)
  const schedule = petTimerSchedule({ todayMinutes: 10, goalMinutes: 100, startTs: START });
  assert.deepEqual(schedule, [
    { at: at(0), stage: 1, art: 1 },
    { at: at(15), stage: 2, art: 2 },
    { at: at(40), stage: 3, art: 3 },
    { at: at(65), stage: 4, art: 4 },
    { at: at(90), stage: 5, art: 5 },
  ]);
  assert.equal(petArtAt(schedule, at(14) + 59999).stage, 1);
  assert.equal(petArtAt(schedule, at(15)).stage, 2);
  assert.equal(petArtAt(schedule, at(39)).stage, 2);
  assert.equal(petArtAt(schedule, at(40)).stage, 3);
  assert.equal(petArtAt(schedule, at(65)).stage, 4);
  assert.equal(petArtAt(schedule, at(89)).stage, 4);
  assert.equal(petArtAt(schedule, at(90)).stage, 5);
  assert.equal(petArtAt(schedule, at(500)).stage, 5);
  // 시작 전 시각을 물어도 첫 그림
  assert.equal(petArtAt(schedule, START - 1000).stage, 1);
});

test('경계는 메인 화면 단계 계산(petProgress)과 같다: 목표의 25%를 올림한 분부터 2단계', () => {
  // 목표 90분의 25% = 22.5분 → 23분부터 2단계. 50% = 45분, 75% = 67.5 → 68분, 100% = 90분.
  const schedule = petTimerSchedule({ todayMinutes: 0, goalMinutes: 90, startTs: START });
  assert.deepEqual(schedule.map(entry => [entry.stage, (entry.at - START) / 60000]), [[1, 0], [2, 23], [3, 45], [4, 68], [5, 90]]);
});

test('이미 넘은 단계에서 시작하면 남은 단계만 일정에 들어가고, 100%를 넘었으면 5단계 하나뿐이다', () => {
  const mid = petTimerSchedule({ todayMinutes: 60, goalMinutes: 100, startTs: START });
  assert.deepEqual(mid.map(entry => entry.stage), [3, 4, 5]);
  assert.equal(mid[1].at, at(15));
  const done = petTimerSchedule({ todayMinutes: 120, goalMinutes: 100, startTs: START });
  assert.deepEqual(done, [{ at: START, stage: 5, art: 5 }]);
});

test('목표가 없거나 학습 기록에 들어가지 않는 활동이면 지금 단계 그림에 머문다', () => {
  assert.deepEqual(petTimerSchedule({ todayMinutes: 30, goalMinutes: 0, startTs: START }), [{ at: START, stage: 1, art: 1 }]);
  assert.deepEqual(petTimerSchedule({ todayMinutes: 30, goalMinutes: 100, startTs: START, live: false }), [{ at: START, stage: 2, art: 2 }]);
});

test('생활 타이머는 0단계 그림으로 고정하고 단계별 그림 지정(stageArt)을 따른다', () => {
  assert.deepEqual(petTimerSchedule({ todayMinutes: 500, goalMinutes: 100, startTs: START, fixedStage: 0 }), [{ at: START, stage: 0, art: 0 }]);
  assert.deepEqual(petTimerSchedule({ todayMinutes: 0, goalMinutes: 100, startTs: START, fixedStage: 0, stageArt: [3, 1, 2, 3, 4, 5] }),
    [{ at: START, stage: 0, art: 3 }]);
});

test('공부 타이머 일정도 단계별 그림 지정(stageArt)으로 그림 번호를 바꾼다', () => {
  const schedule = petTimerSchedule({ todayMinutes: 0, goalMinutes: 100, startTs: START, stageArt: [0, 2, 2, 5, 5, 0] });
  assert.deepEqual(schedule.map(entry => [entry.stage, entry.art]), [[1, 2], [2, 2], [3, 5], [4, 5], [5, 0]]);
  // 잘못된 지정은 기본(단계 = 그림 번호)으로
  assert.deepEqual(petTimerSchedule({ todayMinutes: 0, goalMinutes: 100, startTs: START, stageArt: [9, 9] }).map(entry => entry.art), [1, 2, 3, 4, 5]);
});

test('그림 박스 폭은 높이 84px에 비율을 곱하되 116px를 넘지 않는다', () => {
  assert.equal(petTimerArtWidth(1), 84);
  assert.equal(petTimerArtWidth(0.5), 42);
  assert.equal(petTimerArtWidth(3), 116);
  assert.equal(petTimerArtWidth(Number.NaN), 84);
});

test('켜 둔 타이머가 학습 시간에 들어가는지는 기록과 같은 기준(countsAsLearning)으로 정한다', async () => {
  const { countsAsLearning } = await import('../src/features/learning/learningStats.mjs');
  // 학습 활동 선택이 없으면 직접 입력은 learningIncluded가 false일 때만 빠진다.
  assert.equal(countsAsLearning([], null, {}, { learningIncluded: undefined }), true);
  assert.equal(countsAsLearning([], null, {}, { learningIncluded: false }), false);
  // 선택이 있으면 직접 입력은 learningIncluded가 true일 때만, 활동은 선택에 든 것만 들어간다.
  const selection = { includedActivityIds: ['a'], activityTargets: {} };
  assert.equal(countsAsLearning([], selection, {}, { learningIncluded: undefined }), false);
  assert.equal(countsAsLearning([], selection, {}, { learningIncluded: true }), true);
  assert.equal(countsAsLearning([], selection, {}, { activityId: 'a' }), true);
});

test('시간 관리 타이머·친구 그룹 펫은 저장된 기록에 켜 둔 공부 타이머가 지난 분을 더해 단계를 정한다', async () => {
  const { liveTodayMinutes, petProgress } = await import('../src/features/pet/petModel.mjs');
  assert.equal(liveTodayMinutes({ todayMinutes: 10, elapsedMinutes: 14.9 }), 24);
  assert.equal(liveTodayMinutes({ todayMinutes: 10, elapsedMinutes: 15 }), 25);
  // 학습 기록에 들어가지 않는 활동은 더하지 않는다.
  assert.equal(liveTodayMinutes({ todayMinutes: 10, elapsedMinutes: 60, counts: false }), 10);
  // 팝업 일정과 같은 순간(15분 뒤)에 2단계가 된다.
  const schedule = petTimerSchedule({ todayMinutes: 10, goalMinutes: 100, startTs: START });
  for (const minute of [14, 15, 39, 40, 65, 90]) {
    const live = petProgress({ todayMinutes: liveTodayMinutes({ todayMinutes: 10, elapsedMinutes: minute }), goalMinutes: 100, started: true });
    assert.equal(live.stage, petArtAt(schedule, at(minute)).stage, `minute ${minute}`);
  }
});
