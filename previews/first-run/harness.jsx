// 처음 설치 시뮬레이션: App.jsx와 같은 껍데기(헤더·탭 줄·하위 화면)에 실제 PlannerTab·LearningTab·LearningSummary·펫 계산을 올린다.
// 로그인·Firestore 없이 data.jsx(메모리 저장소)로 활동·기록·하루 목표를 다룬다. 새 계정(isNewAccount) 기본 설정으로 시작한다.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PlannerTab from '../../src/components/tabs/PlannerTab.jsx';
import LearningTab from '../../src/components/tabs/LearningTab.jsx';
import LearningSummary from '../../src/components/learning/LearningSummary.jsx';
import FeatureDialog from '../../src/components/FeatureDialog.jsx';
import PetSettingsDialog from '../../src/components/pet/PetSettingsDialog.jsx';
import { APP_TABS, availableViews, orderTabs, resolveView, stepSubView, tabOfView, tabViews, viewForTab, visibleTabs } from '../../src/features/navigation/appTabs.mjs';
import { hasVisibleModal, isEditingTarget } from '../../src/features/navigation/keyboardShortcuts.mjs';
import { useTabVisibility } from '../../src/features/navigation/useTabVisibility.js';
import { useTabOrder } from '../../src/features/navigation/useTabOrder.js';
import { usePetPreferences } from '../../src/features/pet/usePetPreferences.js';
import { isDayStarted, liveTodayMinutes, visiblePetProgress } from '../../src/features/pet/petModel.mjs';
import { activitySelectionForDate, countsAsLearning, goalEffectiveDate, learningStats, validGoal } from '../../src/features/learning/learningStats.mjs';
import { plannerDate } from '../../src/features/planner/scheduleTime.mjs';
import { useRunningActivityId, useRunningStudyTimer, useRunningTimerStart, useTimerElapsedMinutes } from '../../src/features/planner/runningTimer.js';
import { getState, resetState, setState, useStore } from './store.js';
import '../../src/styles/index.js';

const UID = 'first-run';
const history = [{ effectiveDate: '1000-01-01', startHour: 8, endHour: 3 }];
const tabContext = { desktop: true };

// 이 시뮬레이션이 남긴 저장값(탭 설정·펫 설정·타이머 설정)을 지워 매번 "처음 설치" 상태에서 시작한다.
function clearSavedSettings() {
  try {
    for (const key of Object.keys(window.localStorage)) if (key.includes(UID)) window.localStorage.removeItem(key);
  } catch { /* 저장소를 못 쓰면 그대로 시작 */ }
}
clearSavedSettings();

// App.jsx의 useLearning을 메모리 저장소로 바꾼 것: 같은 learningStats로 계산한다.
function useFakeLearning() {
  const { activities, blocks, goals } = useStore();
  // 기록·목표가 바뀔 때마다 현재 시각을 새로 읽는다(방금 더한 기록이 아직 오지 않은 시각으로 잘리지 않게).
  const now = useMemo(() => new Date(), [blocks, goals, activities]); // eslint-disable-line react-hooks/exhaustive-deps
  const stats = useMemo(() => learningStats(blocks, goals, now, activities), [blocks, goals, now, activities]);
  const saveGoal = useCallback(async (minutes, includedActivityIds, activityTargets) => {
    const current = getState();
    if (!validGoal(minutes)) throw new Error('학습 목표와 활동 선택을 확인해 주세요.');
    const goal = { id: `goal-${Date.now()}`, uid: UID, minutes, includedActivityIds, activityTargets,
      effectiveDate: goalEffectiveDate(current.goals, plannerDate()), changedAt: Date.now() };
    setState({ goals: [...current.goals, goal] });
    return goal;
  }, []);
  return useMemo(() => ({ stats, history: goals, blocks, activities, ready: true, error: null, saveGoal,
    setCustomLearning: async () => {}, permanentlyDeleteArchivedActivity: async () => 0, retry: () => {} }),
  [stats, goals, blocks, activities, saveGoal]);
}

// 오늘 공부한 기록을 더한다(실제 시간이 흐르길 기다리지 않고 단계가 오르는 모습을 보기 위한 도우미).
let cursorEnd = null;
function addStudy(minutes) {
  const { activities, blocks } = getState();
  const activity = activities[0];
  if (!activity) return '먼저 활동을 추가하세요.';
  const now = new Date(), date = plannerDate(now);
  const elapsed = Math.floor((now.getTime() - new Date(`${date}T08:00:00`).getTime()) / 60000);
  const todays = blocks.filter(block => block.date === date);
  const end = todays.length && cursorEnd !== null ? cursorEnd : Math.min(1260, elapsed);
  const start = end - minutes;
  if (start < -180) return '오늘 시간표(오전 5시~)에 더 넣을 자리가 없어요. 처음 상태로 되돌려 주세요.';
  cursorEnd = start;
  setState({ blocks: [...blocks, { id: `sim-${Date.now()}`, date, activityId: activity.id, activityName: activity.name,
    activityColor: activity.color, startMin: start, endMin: end }] });
  return '';
}

const OPTIONS = [
  ['checklist', '① 시작 체크리스트 카드'],
  ['coach', '② 다음 할 버튼 강조(코치마크)'],
  ['keyHints', '③ 키보드 힌트(Tab 표시 · ← → 날짜 이동)'],
  ['intro', '④ 기능을 켤 때 짧은 소개(＋ 기능 추가)'],
];

// 시작 체크리스트: 앱 데이터로 완료 여부를 자동 판정한다. 팝업이 아니라 기록·학습 기록 화면 위에 놓이는 접을 수 있는 카드다.
function StartChecklist({ steps, onClose }) {
  const [collapsed, setCollapsed] = useState(false);
  const done = steps.filter(step => step.done).length;
  const current = steps.findIndex(step => !step.done);
  return <section className="start-list" aria-label="시작 체크리스트">
    <header>
      <strong>시작하기 <span>{done}/{steps.length}</span></strong>
      <progress max={steps.length} value={done} aria-label="시작 진행도" />
      <button type="button" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? '펼치기' : '접기'}>{collapsed ? '▸' : '▾'}</button>
      <button type="button" onClick={onClose} aria-label="닫기">✕</button>
    </header>
    {!collapsed && <ol>
      {steps.map((step, index) => <li key={step.title} className={`${step.done ? 'is-done' : ''} ${index === current ? 'is-current' : ''}`}>
        <span className="start-check">{step.done ? '✔' : index + 1}</span>
        <div><b>{step.title}</b>{index === current && <em>지금 할 일</em>}
          {(!step.done || step.doneText) && <p>{step.done ? step.doneText : step.text}</p>}
          {step.action && !step.done && <button type="button" onClick={step.action.run}>{step.action.label}</button>}</div>
      </li>)}
    </ol>}
    {!collapsed && current === -1 && <p className="start-finish">모두 끝났어요! 이제 펫이 목표 달성률에 맞춰 자라요. <button type="button" onClick={onClose}>카드 닫기</button></p>}
  </section>;
}

// 다음 할 버튼 말풍선: 대상 옆에 따로 띄운다(탭 줄 같은 스크롤 영역을 늘리지 않고, 버튼 자신의 ::after와도 겹치지 않는다).
function CoachBubble({ coach }) {
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (ref.current) setSize({ w: ref.current.offsetWidth, h: ref.current.offsetHeight });
  }, [coach?.text]);
  if (!coach) return null;
  const { rect, side, text } = coach, gap = 14;
  let left, top, arrow;
  if (side === 'right') {
    left = rect.right + gap; top = rect.top + rect.height / 2 - size.h / 2; arrow = 0;
  } else {
    left = Math.min(Math.max(8, rect.left + rect.width / 2 - size.w / 2), window.innerWidth - size.w - 8);
    top = rect.bottom + gap; arrow = rect.left + rect.width / 2 - left;
  }
  return <div ref={ref} className={`coach-bubble is-${side}`} style={{ left, top, '--arrow-x': `${arrow}px` }} role="note">{text}</div>;
}

// 기능을 켤 때 보이는 짧은 소개(앱 안에서 기능마다 안내해 ? 사용법 버튼을 없애는 방향). 팝업이 아니라 화면 아래의 닫을 수 있는 카드다.
const INTROS = {
  control: { title: '통제', text: '필요하거나 계획한 활동은 「통제」, 줄이고 싶은 낭비 시간은 「어리석음」으로 나눠 기록해요. 활동 이름을 누르면 바로 타이머가 시작돼요.', tip: 'Tab 키로 기록 ↔ 통제를 오갈 수 있어요.' },
  learning: { title: '학습 기록', text: '하루 목표 시간을 정하면, 목표를 채운 날이 학습일로 쌓이고 배지를 모을 수 있어요.', tip: 'Tab 키로 기록 ↔ 학습 기록을 오갈 수 있어요.' },
  today: { title: '할 일', text: '하루 계획(오전·오후·저녁)을 전날 미리 세우고, 할 일·습관·월별 목표를 한 화면에서 확인해요.' },
  calendar: { title: '캘린더', text: '날짜를 눌러 일정을 등록하고, 「할 일 등록」으로 마감일을 정해요.', tip: 'Tab 키로 할 일 ↔ 캘린더를 오갈 수 있어요.' },
  habits: { title: '습관', text: '이미 하는 일 뒤에 붙일 작은 행동을 습관으로 만들어요. 하루 빠져도 괜찮고, 두 번 연속만 피하면 연속 기록이 이어져요.' },
  arrival: { title: '아침 도착', text: '새벽 5시 이후 처음 시작한 활동의 시각이 그날의 도착 시각이 돼요.', tip: 'Tab 키로 습관 ↔ 아침 도착을 오갈 수 있어요.' },
  notes: { title: '메모', text: '메모를 폴더로 나눠 정리해요.' },
  media: { title: '매체', text: '빈 시간에 볼 매체를 골라요.', tip: 'Tab 키로 매체 ↔ 작품 ↔ 음악을 오갈 수 있어요.' },
  works: { title: '작품', text: '책·영화 등을 표지로 모아 보는 갤러리예요.' },
  music: { title: '음악', text: '오늘의 아침 음악을 들어요.' },
  groups: { title: '그룹', text: '친구와 공부 현황·계획을 나누고 같이 집중해요.', tip: 'Tab 키로 그룹 ↔ 인증을 오갈 수 있어요.' },
  checkin: { title: '인증', text: '친구 그룹·돈까스 계획을 오늘 했는지 인증해요.' },
};

function FeatureIntro({ intro, onGo, onClose }) {
  return <aside className="feature-intro" role="status" aria-label="기능 소개">
    <strong>✨ {intro.tabLabel}, 이렇게 써요</strong>
    <ul>{intro.items.map(item => <li key={item.title}>{intro.items.length > 1 && <b>{item.title} </b>}{item.text}{item.tip && <em>{item.tip}</em>}</li>)}</ul>
    <div><button type="button" className="is-primary" onClick={onGo}>바로 가 보기</button><button type="button" onClick={onClose}>알겠어요</button></div>
  </aside>;
}

function Simulator({ learning, petStage, pet, options, onOption }) {
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState(true);
  const [left, setLeft] = useState(false);
  const s = learning.stats;
  const add = minutes => setMessage(addStudy(minutes));
  const reset = () => { resetState(); cursorEnd = null; clearSavedSettings(); window.location.reload(); };
  return <aside className={`sim-panel ${left ? 'is-left' : ''}`} aria-label="시뮬레이션 도우미">
    <button type="button" className="sim-toggle" onClick={() => setOpen(value => !value)}>{open ? '▾' : '▸'} 시뮬레이션 도우미 <small>(실제 앱에는 없어요)</small></button>
    <button type="button" className="sim-side" onClick={() => setLeft(value => !value)} title="패널을 반대쪽으로 옮겨요" aria-label="패널 위치 바꾸기">{left ? '▶' : '◀'}</button>
    {open && <div className="sim-body">
      <p>오늘 학습 <b>{s.todayMinutes}분</b> · 목표 <b>{s.goal ? `${s.goal.minutes}분` : '없음'}</b> · 펫 <b>{petStage}단계</b></p>
      <p className="sim-note">타이머는 실제 시간으로 돌아요. 단계가 오르는 모습을 빨리 보려면 아래로 공부 기록을 더하세요.</p>
      <div className="sim-row">
        {[15, 30, 60].map(minutes => <button type="button" key={minutes} onClick={() => add(minutes)}>공부 +{minutes}분</button>)}
      </div>
      {message && <p role="alert" className="sim-warn">{message}</p>}
      <fieldset className="sim-options"><legend>안내 방식 (켜고 끄며 비교)</legend>
        {OPTIONS.map(([key, label]) => <label key={key}><input type="checkbox" checked={options[key]} onChange={event => onOption(key, event.target.checked)} /> {label}</label>)}
      </fieldset>
      <div className="sim-row"><button type="button" onClick={reset}>↺ 처음 설치 상태로</button></div>
      <p className="sim-note">보이는 펫: {pet}</p>
    </div>}
  </aside>;
}

function App() {
  const [tabVisibility, setTabVisible] = useTabVisibility(UID, true);
  const [tabOrder, setTabOrder] = useTabOrder(UID, true);
  const tabs = useMemo(() => visibleTabs(tabVisibility, tabContext, orderTabs(tabOrder)), [tabVisibility, tabOrder]);
  const [activeView, setActiveView] = useState(null);
  const [lastViewByTab, setLastViewByTab] = useState({});
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [petDialogOpen, setPetDialogOpen] = useState(false);
  const [options, setOptions] = useState({ checklist: true, coach: true, keyHints: true, intro: true });
  const [listClosed, setListClosed] = useState(false);
  const [coach, setCoach] = useState([]);
  const [intros, setIntros] = useState([]);
  const shownIntros = useRef(new Set());
  // 키보드 힌트는 그 키를 한 번 써 보면 사라진다.
  const [tabUsed, setTabUsed] = useState(false);
  const [arrowUsed, setArrowUsed] = useState(false);
  const currentView = resolveView(tabs, activeView);
  // App.jsx의 openedViews처럼 한 번 연 화면은 숨겨 둔 채 유지한다(다른 화면으로 가도 켜 둔 타이머가 꺼지지 않는다).
  const [opened, setOpened] = useState(() => new Set());
  if (!opened.has(currentView)) setOpened(new Set([...opened, currentView]));
  const currentTab = tabOfView(tabs, currentView);
  const activateView = viewId => { setActiveView(viewId); const tab = tabOfView(tabs, viewId); if (tab) setLastViewByTab(prev => ({ ...prev, [tab.id]: viewId })); };
  const learning = useFakeLearning();
  const [petPrefs, updatePetPrefs] = usePetPreferences(UID);
  const runningTimerStart = useRunningTimerStart(UID);
  const runningStudyTimer = useRunningStudyTimer(UID);
  const runningActivityId = useRunningActivityId(UID);
  const studying = Boolean(runningStudyTimer);
  const countsTimer = useMemo(() => {
    const selection = activitySelectionForDate(learning.history, learning.stats.today);
    const activityMap = Object.fromEntries(learning.activities.map(activity => [activity.id, activity]));
    return metadata => countsAsLearning(learning.history, selection, activityMap, metadata);
  }, [learning.history, learning.activities, learning.stats.today]);
  const studyElapsedMinutes = useTimerElapsedMinutes(runningStudyTimer?.startTs);
  const studyTimerCounts = Boolean(runningStudyTimer) && countsTimer(runningStudyTimer);
  const { current: currentPet } = useMemo(() => visiblePetProgress(petPrefs, runningActivityId, {
    todayMinutes: liveTodayMinutes({ todayMinutes: learning.stats.todayMinutes, elapsedMinutes: studyElapsedMinutes, counts: studyTimerCounts }),
    goalMinutes: learning.stats.goal?.minutes ?? 0,
    started: isDayStarted(learning.blocks, runningTimerStart, learning.stats.today),
    studying,
  }), [petPrefs, runningActivityId, learning.blocks, learning.stats, runningTimerStart, studying, studyElapsedMinutes, studyTimerCounts]);
  const timerPet = useMemo(() => currentPet ? { prefs: petPrefs, todayMinutes: learning.stats.todayMinutes,
    goalMinutes: learning.stats.goal?.minutes ?? 0, counts: countsTimer } : null, [currentPet, petPrefs, learning.stats, countsTimer]);
  const { activities } = useStore();
  const activityGroups = useMemo(() => [{ id: 'study', label: '기록', activities: activities.map(({ id, name, color }) => ({ id, name, color })) }], [activities]);
  // 타이머 시작 단계는 연습이라, 켜는 순간 완료로 치고 바로 정지한다(실제로 공부를 시작하는 게 아니다).
  const [timerDone, setTimerDone] = useState(false);
  useEffect(() => {
    if (!options.checklist || timerDone || runningTimerStart === null) return;
    setTimerDone(true);
    // 정리 함수로 취소하지 않는다(상태가 바뀌어 이 효과가 다시 돌아도 정지는 한 번 실행돼야 한다).
    setTimeout(() => {
      [...document.querySelectorAll('.timer-btn')].find(button => button.textContent.includes('정지'))?.click();
    }, 1500);
  }, [options.checklist, timerDone, runningTimerStart]);
  const steps = [
    { title: '활동 추가', done: activities.length > 0, text: '아래 칸에 이름을 적고 「＋ 추가」를 눌러요. (예: 강의, 독서, 운동, 영어)' },
    { title: '첫 기록 남기기', done: timerDone || learning.blocks.length > 0,
      doneText: timerDone ? '잘했어요! 연습이라 타이머는 바로 정지했어요.' : '잘했어요! 첫 기록을 남겼어요.',
      text: '방법이 두 가지예요. ① 활동 이름을 누르면 타이머가 시작돼요. ② 시간표에서 시작 칸과 끝 칸을 차례로 누른 뒤 활동 이름을 누르면 그 시간이 바로 기록돼요.',
      action: { label: '시간표로 이동', run: () => document.querySelector('.planner-right')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) } },
    { title: '하루 목표 시간 설정', done: learning.history.length > 0,
      text: '「학습 기록」 화면에서 정해요. Tab 키로도 기록 ↔ 학습 기록을 오갈 수 있어요.',
      action: { label: '학습 기록으로 가기', run: () => activateView('learning') } },
  ];
  const currentStep = steps.findIndex(step => !step.done);
  const listShown = options.checklist && !listClosed && (currentView === 'planner' || currentView === 'learning');
  // 다음 할 버튼 강조: 지금 할 단계의 버튼에 테두리를 붙이고, 그 옆에 말풍선(CoachBubble)을 띄운다(화면은 실제 컴포넌트라서 속성만 붙였다 뗀다).
  useEffect(() => {
    const clear = () => document.querySelectorAll('[data-coach]').forEach(el => el.removeAttribute('data-coach'));
    if (!options.coach || currentStep === -1) { clear(); setCoach([]); return undefined; }
    const mark = () => {
      clear();
      const targets = [];
      if (currentStep === 0 && currentView === 'planner') targets.push({ el: document.querySelector('.act-manager form button[type=submit]'), text: '이름을 적고 눌러요', side: 'bottom' });
      if (currentStep === 1 && currentView === 'planner') {
        targets.push({ el: document.querySelector('.act-chip'), text: '이름을 눌러 타이머 시작', side: 'right' });
        // 시간표 칸은 화면 안에 보일 때만 가리킨다(아래로 밀려 있으면 체크리스트의 「시간표로 이동」으로 안내한다).
        const cell = document.querySelector('[data-schedule-minute]');
        if (cell && cell.getBoundingClientRect().top < window.innerHeight - 60) targets.push({ el: cell, text: '또는 시간표 칸을 눌러 기록', side: 'bottom' });
      }
      if (currentStep === 2) {
        const save = document.querySelector('.learning-goal .learning-primary');
        if (currentView === 'learning') targets.push({ el: save || document.querySelector('.learning-heading .learning-button'), text: save ? '목표를 저장해요' : '하루 목표를 정해요', side: 'bottom' });
        else targets.push({ el: [...document.querySelectorAll('.subtab-btn')].find(button => button.textContent === '학습 기록'), text: '여기서 목표 설정', side: 'bottom' });
      }
      const next = targets.filter(target => target.el).map(({ el, text, side }) => {
        el.setAttribute('data-coach', '');
        const box = el.getBoundingClientRect();
        return { text, side, rect: { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height } };
      });
      setCoach(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    mark();
    const timer = setInterval(mark, 300);
    window.addEventListener('scroll', mark, true);
    window.addEventListener('resize', mark);
    return () => { clearInterval(timer); window.removeEventListener('scroll', mark, true); window.removeEventListener('resize', mark); clear(); setCoach([]); };
  }, [options.coach, currentStep, currentView]);
  // 실제 앱의 Tab / Shift+Tab: 같은 탭 안의 하위 화면(기록 ↔ 학습 기록)을 바꾼다.
  useEffect(() => {
    const onKeyDown = event => {
      if (event.key !== 'Tab' || event.repeat || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey
        || isEditingTarget(event.target) || hasVisibleModal()) return;
      const next = stepSubView(tabs, currentView, event.shiftKey ? -1 : 1);
      if (!next) return;
      event.preventDefault();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      activateView(next);
      setTabUsed(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });
  // ← → 로 날짜를 옮겨 보면 힌트가 사라진다(날짜 이동 자체는 실제 PlannerTab이 한다).
  useEffect(() => {
    const onKeyDown = event => {
      if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !isEditingTarget(event.target) && !hasVisibleModal()) setArrowUsed(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  // 달력 머리글 아래에 작은 힌트를 붙인다(달력은 실제 컴포넌트라서 DOM에 덧붙인다).
  const arrowHintShown = options.keyHints && !arrowUsed;
  useEffect(() => {
    const sync = () => {
      const calendar = document.querySelector('.planner-cal');
      const hint = document.querySelector('.sim-arrow-hint');
      if (!arrowHintShown || !calendar) { hint?.remove(); return; }
      if (hint) return;
      const el = document.createElement('p');
      el.className = 'sim-arrow-hint';
      el.innerHTML = '<kbd>←</kbd><kbd>→</kbd> 키로 날짜를 옮겨요';
      calendar.querySelector('.cal-header')?.after(el);
    };
    sync();
    const timer = setInterval(sync, 300);
    return () => { clearInterval(timer); document.querySelector('.sim-arrow-hint')?.remove(); };
  }, [arrowHintShown]);
  const showLearningSummary = Boolean(tabOfView(tabs, 'learning'));
  const plannerProps = { uid: UID, scheduleHistory: history, settingsReady: true, controlAvailable: Boolean(tabOfView(tabs, 'control')), timerPet };
  const panels = {
    planner: () => <>
      {showLearningSummary && <LearningSummary learning={learning} onOpen={() => activateView('learning')} />}
      <PlannerTab key={UID} {...plannerProps} active={currentView === 'planner'} petProgress={currentPet} />
    </>,
    control: () => <PlannerTab key={`${UID}-control`} {...plannerProps} control active={currentView === 'control'} />,
    learning: () => <LearningTab key={UID} learning={learning} active={currentView === 'learning'} />,
  };
  const orderedTabs = orderTabs(tabOrder);
  // 켜는 기능마다 소개를 한 번만 보여 준다. 한 번에 여러 화면이 켜지면(예: 습관 + 아침 도착) 같은 탭 것끼리 한 카드로 묶는다.
  const handleVisible = changes => {
    setTabVisible(changes);
    const groups = [];
    for (const [id, visible] of Object.entries(changes)) {
      if (!visible || tabVisibility[id] || !INTROS[id] || shownIntros.current.has(id)) continue;
      const tab = APP_TABS.find(item => tabViews(item).some(view => view.id === id));
      let group = groups.find(item => item.tabId === tab.id);
      if (!group) { group = { tabId: tab.id, tabLabel: INTROS[id].title, view: id, items: [] }; groups.push(group); }
      group.items.push(INTROS[id]);
      shownIntros.current.add(id);
    }
    // 소개 카드 제목은 한 화면이면 그 이름, 여럿이면 탭 이름을 쓴다.
    for (const group of groups) if (group.items.length > 1) group.tabLabel = group.items.map(item => item.title).join('·');
    if (groups.length) setIntros(previous => [...previous, ...groups]);
  };
  const shownIntro = options.intro && !featuresOpen ? intros[0] : null;
  return <div className="app">
    <header className="header">
      <div className="header-brand"><span className="brand-icon">🗓</span><span className="brand-name">Planner</span></div>
      <div className="header-user">
        <span className="user-name">새 사용자</span>
        <button type="button" className="header-help" aria-label="사용법 보기" title="사용법">?</button>
        <button className="btn-signout" type="button">⚙ 설정</button>
        <button className="btn-signout" type="button" onClick={() => setPetDialogOpen(true)}>🐾 펫</button>
        <button className="btn-signout" type="button">로그아웃</button>
      </div>
    </header>
    {featuresOpen && <FeatureDialog tabs={orderedTabs} context={tabContext} visibility={tabVisibility} onChange={handleVisible}
      order={tabOrder} onOrderChange={setTabOrder} onClose={() => setFeaturesOpen(false)} />}
    {petDialogOpen && <PetSettingsDialog prefs={petPrefs} onUpdate={updatePetPrefs} onClose={() => setPetDialogOpen(false)} activityGroups={activityGroups} />}
    <nav className="tab-nav">
      {tabs.map(tab => <button key={tab.id} type="button" className={`tab-btn ${currentTab?.id === tab.id ? 'tab-active' : ''}`}
        onClick={() => activateView(viewForTab(tab, lastViewByTab))}>{tab.label}</button>)}
      <button type="button" className="tab-btn tab-add" onClick={() => setFeaturesOpen(true)}>＋ 기능 추가</button>
      {currentTab && currentTab.views.length > 1 && <div className="subtab-nav" role="group" aria-label={`${currentTab.label} 화면 선택`}>
        {currentTab.views.map(view => <button key={view.id} type="button" aria-pressed={currentView === view.id}
          className={`subtab-btn ${currentView === view.id ? 'subtab-active' : ''}`} onClick={() => activateView(view.id)}>{view.label}</button>)}
        {options.keyHints && !tabUsed && <kbd className="sim-key" title="키보드 Tab 키로도 화면을 바꿀 수 있어요">Tab</kbd>}
      </div>}
    </nav>
    <main className="main">
      {listShown && <StartChecklist steps={steps} onClose={() => setListClosed(true)} />}
      {availableViews(tabContext).map(view => <div key={view.id} hidden={currentView !== view.id}>
        {opened.has(view.id) && (panels[view.id]
          ? panels[view.id]()
          : <p className="sim-skip">이 시뮬레이션에서는 「{view.label}」 화면을 만들어 두지 않았어요. 실제 앱에서는 여기에 열립니다.</p>)}
      </div>)}
    </main>
    {options.coach && coach.map(item => <CoachBubble key={item.text} coach={item} />)}
    {shownIntro && <FeatureIntro intro={shownIntro} onGo={() => { activateView(shownIntro.view); setIntros(previous => previous.slice(1)); }} onClose={() => setIntros(previous => previous.slice(1))} />}
    <Simulator options={options} onOption={(key, value) => setOptions(prev => ({ ...prev, [key]: value }))} learning={learning} petStage={currentPet?.stage ?? 0} pet={currentPet ? `${currentPet.type.label} · ${currentPet.stageName}` : '펫 꺼짐'} />
  </div>;
}

const style = document.createElement('style');
style.textContent = `
.sim-panel { position:fixed; right:16px; bottom:16px; width:300px; z-index:50; background:#fff; border:1px solid #cbd5e1; border-radius:12px; box-shadow:0 8px 28px rgba(15,23,42,.18); font-size:13px; }
.sim-toggle { width:100%; text-align:left; background:#f1f5f9; border:0; border-radius:12px 12px 0 0; padding:9px 12px; font:inherit; font-weight:700; cursor:pointer; }
.sim-panel.is-left { right:auto; left:16px; }
.sim-side { position:absolute; right:8px; top:7px; border:0; background:none; cursor:pointer; font-size:12px; color:#475569; }
.sim-toggle small { font-weight:400; color:#64748b; }
.sim-body { padding:10px 12px 12px; display:grid; gap:8px; }
.sim-body p { margin:0; line-height:1.5; }
.sim-note { font-size:12px; color:#64748b; }
.sim-warn { color:#b91c1c; font-size:12px; }
.sim-row { display:flex; flex-wrap:wrap; gap:6px; }
.sim-row button { border:1px solid #cbd5e1; background:#fff; border-radius:8px; padding:5px 9px; font:inherit; font-size:12.5px; cursor:pointer; }
.sim-row button:hover { background:#eef2ff; }
.sim-key { margin-left:8px; align-self:center; font:inherit; font-size:11px; font-weight:700; color:#475569; background:#f1f5f9; border:1px solid #cbd5e1; border-bottom-width:2px; border-radius:6px; padding:1px 6px; white-space:nowrap; }
.sim-arrow-hint { margin:0 0 8px; text-align:center; font-size:11.5px; color:#64748b; }
.sim-arrow-hint kbd { font:inherit; font-size:11px; font-weight:700; color:#475569; background:#f1f5f9; border:1px solid #cbd5e1; border-bottom-width:2px; border-radius:5px; padding:0 5px; margin-right:3px; }
.coach-bubble { position:fixed; z-index:40; background:#b45309; color:#fff; font-size:12.5px; font-weight:700; padding:6px 11px; border-radius:9px; white-space:nowrap; box-shadow:0 4px 14px rgba(0,0,0,.22); pointer-events:none; }
.coach-bubble::before { content:''; position:absolute; width:10px; height:10px; background:#b45309; transform:rotate(45deg); }
.coach-bubble.is-bottom::before { top:-5px; left:calc(var(--arrow-x) - 5px); }
.coach-bubble.is-right::before { left:-5px; top:calc(50% - 5px); }
.feature-intro { position:fixed; left:50%; bottom:20px; transform:translateX(-50%); z-index:45; width:min(520px, calc(100vw - 32px)); background:#fff; border:1px solid #c7d2fe; border-radius:14px; padding:14px 16px; box-shadow:0 10px 32px rgba(15,23,42,.22); display:grid; gap:8px; font-size:13px; }
.feature-intro ul { margin:0; padding-left:18px; display:grid; gap:6px; line-height:1.55; }
.feature-intro li em { display:block; font-style:normal; font-size:12px; color:#6366f1; }
.feature-intro div { display:flex; gap:8px; justify-content:flex-end; }
.feature-intro button { border:1px solid #cbd5e1; background:#fff; border-radius:8px; padding:5px 12px; font:inherit; font-size:12.5px; cursor:pointer; }
.feature-intro button.is-primary { background:#6366f1; border-color:#6366f1; color:#fff; font-weight:700; }
.sim-skip { padding:24px; color:#64748b; }
.sim-options { border:1px solid #e2e8f0; border-radius:8px; padding:6px 10px 8px; display:grid; gap:4px; font-size:12.5px; }
.sim-options legend { font-size:11.5px; color:#64748b; padding:0 4px; }
.sim-options label { cursor:pointer; }
.start-list { background:#fff; border:1px solid #c7d2fe; border-radius:14px; padding:14px 16px; margin:0 auto 14px; max-width:1180px; box-shadow:0 1px 4px rgba(99,102,241,.1); }
.start-list header { display:flex; align-items:center; gap:10px; }
.start-list header strong { font-size:14px; }
.start-list header strong span { color:#6366f1; margin-left:4px; }
.start-list header progress { flex:1; height:6px; accent-color:#6366f1; }
.start-list header button { border:0; background:none; cursor:pointer; color:#64748b; font-size:14px; padding:2px 6px; border-radius:6px; }
.start-list header button:hover { background:#eef2ff; }
.start-list ol { list-style:none; display:grid; gap:10px; margin-top:12px; padding:0; }
.start-list li { display:flex; gap:10px; align-items:flex-start; font-size:13px; }
.start-list li p { margin:2px 0 0; color:#64748b; font-size:12.5px; line-height:1.5; }
.start-list li.is-done b { color:#94a3b8; text-decoration:line-through; }
.start-list li.is-done p { color:#94a3b8; }
.start-list li:not(.is-current):not(.is-done) { opacity:.6; }
.start-list li em { font-style:normal; font-size:11px; font-weight:700; background:#fef3c7; color:#b45309; border-radius:99px; padding:1px 7px; margin-left:6px; }
.start-list li button, .start-finish button { margin-top:6px; border:1px solid #c7d2fe; background:#eef2ff; color:#4338ca; border-radius:8px; padding:4px 10px; font:inherit; font-size:12.5px; cursor:pointer; }
.start-check { flex:none; width:22px; height:22px; border-radius:50%; background:#e2e8f0; color:#475569; font-size:12px; font-weight:700; display:grid; place-items:center; }
.start-list li.is-done .start-check { background:#10b981; color:#fff; }
.start-list li.is-current .start-check { background:#6366f1; color:#fff; }
.start-finish { margin:12px 0 0; font-size:13px; color:#047857; }
[data-coach] { position:relative; outline:2px solid #f59e0b; outline-offset:3px; border-radius:10px; animation:coach-pulse 1.4s ease-in-out infinite; }
@keyframes coach-pulse { 0%,100% { outline-offset:3px; } 50% { outline-offset:6px; } }
`;
document.head.appendChild(style);
createRoot(document.getElementById('root')).render(<App />);
