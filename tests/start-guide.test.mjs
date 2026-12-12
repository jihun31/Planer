import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GUIDE_STATE, FEATURE_INTROS, introsForChanges, readGuideState, startGuideSteps } from '../src/features/guide/startGuide.mjs';
import { HIDEABLE_IDS } from '../src/features/navigation/appTabs.mjs';

const done = steps => steps.map(step => step.done);

test('안내 진행 상태는 값이 없거나 깨졌으면 처음 상태이고, 알려진 항목만 읽는다', () => {
  assert.deepEqual(readGuideState(null), DEFAULT_GUIDE_STATE);
  assert.deepEqual(readGuideState('not-json'), DEFAULT_GUIDE_STATE);
  assert.deepEqual(readGuideState('[]'), DEFAULT_GUIDE_STATE);
  const saved = readGuideState(JSON.stringify({ startClosed: true, timerDone: 'yes', arrowHintUsed: true, introsSeen: ['control', 3, null, 'habits'], ghost: 1 }));
  assert.deepEqual(saved, { startClosed: true, timerDone: false, tabHintUsed: false, arrowHintUsed: true, introsSeen: ['control', 'habits'] });
  assert.deepEqual(readGuideState(JSON.stringify(saved)), saved);
});

test('시작 체크리스트는 활동·기록·목표 순서로 데이터에서 완료를 판정한다', () => {
  assert.deepEqual(done(startGuideSteps()), [false, false, false]);
  assert.deepEqual(startGuideSteps().map(step => step.id), ['activity', 'record', 'goal']);
  assert.deepEqual(done(startGuideSteps({ activityCount: 1 })), [true, false, false]);
  // 기록은 타이머 연습으로도, 시간표 기록으로도 완료된다
  assert.deepEqual(done(startGuideSteps({ activityCount: 1, timerDone: true })), [true, true, false]);
  assert.deepEqual(done(startGuideSteps({ activityCount: 1, blockCount: 2 })), [true, true, false]);
  assert.deepEqual(done(startGuideSteps({ activityCount: 1, blockCount: 2, goalCount: 1 })), [true, true, true]);
  assert.match(startGuideSteps({ timerDone: true })[1].doneText, /연습이라 타이머는 바로 정지/);
  assert.match(startGuideSteps({ blockCount: 1 })[1].doneText, /첫 기록/);
});

test('Tab 키 안내는 키보드가 있는 PC 앱에만 들어간다', () => {
  assert.match(startGuideSteps()[2].text, /Tab 키/);
  assert.doesNotMatch(startGuideSteps({ keyboard: false })[2].text, /Tab/);
  // 첫 기록 안내는 타이머와 시간표 두 방법을 모두 알린다
  assert.match(startGuideSteps()[1].text, /활동 이름을 누르면 타이머/);
  assert.match(startGuideSteps()[1].text, /시작 칸과 끝 칸/);
});

test('기능 소개 문구는 켤 수 있는 모든 화면에 있고 사라진 1순위를 말하지 않는다', () => {
  for (const id of HIDEABLE_IDS) assert.ok(FEATURE_INTROS[id]?.title && FEATURE_INTROS[id]?.text, `${id} 소개`);
  assert.ok(Object.values(FEATURE_INTROS).every(intro => !/1순위/.test(intro.text)));
  assert.match(FEATURE_INTROS.today.text, /할 일·습관·월별 목표/);
});

test('새로 켠 화면만 한 번씩 소개하고, 같은 탭에서 함께 켜진 화면은 한 카드로 묶는다', () => {
  const visibility = { control: false, learning: true, today: false, calendar: false, habits: false, arrival: false };
  const control = introsForChanges({ control: true }, visibility);
  assert.equal(control.intros.length, 1);
  assert.deepEqual({ tabId: control.intros[0].tabId, view: control.intros[0].view, label: control.intros[0].label }, { tabId: 'time', view: 'control', label: '통제' });
  assert.deepEqual(control.seen, ['control']);
  // 이미 켜져 있던 화면·끄는 변경·이미 소개한 화면·소개 문구가 없는 항목은 건너뛴다
  assert.deepEqual(introsForChanges({ learning: true }, visibility).intros, []);
  assert.deepEqual(introsForChanges({ control: false }, { control: true }).intros, []);
  assert.deepEqual(introsForChanges({ control: true }, visibility, ['control']).intros, []);
  assert.deepEqual(introsForChanges({ ghost: true }, visibility).intros, []);
  assert.deepEqual(introsForChanges(null, visibility), { intros: [], seen: [] });
  // 습관 + 아침 도착이 함께 켜지면 한 카드, 서로 다른 탭이면 카드가 따로
  const both = introsForChanges({ habits: true, arrival: true, today: true }, visibility, ['learning']);
  assert.deepEqual(both.intros.map(intro => [intro.tabId, intro.view, intro.label, intro.items.length]),
    [['habits', 'habits', '습관·아침 도착', 2], ['today', 'today', '할 일', 1]]);
  assert.deepEqual(both.seen, ['learning', 'habits', 'arrival', 'today']);
});
