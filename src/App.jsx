import { useCollection } from './lib/useCollection';
import { subscribeScheduleSettings } from './features/planner/scheduleSettings';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./features/auth/useAuth";
import { useSeasonBoard } from "./features/season/useSeasonBoard";
import { applyStatXp, buildSharedPartySummary } from "./features/season/seasonModel.mjs";
import { useMediaList } from "./features/media/useMediaList";
import { useTasks } from "./features/tasks/useTasks";
import { useTodos } from "./features/todos/useTodos";
import { useLegacyBlockMigration } from './features/planner/useLegacyBlockMigration';
import { loginWithGoogle, logout, cancelLogin, loginErrorMessage, finishRedirectLogin } from "./features/auth/authService";
import { isWebApp, onOpenViewRequest, takeOpenViewFromUrl } from './lib/platform';
import { usePush } from './features/push/usePush';
import { PushPrompt } from './components/push/PushSettings';
import TodayTab from "./components/tabs/TodayTab";
import { restTimer } from './components/planner/restTimer';
import LearningSummary from './components/learning/LearningSummary';
import TaskReminder from './components/planner/TaskReminder';
import UpdateBanner from './components/UpdateBanner';
import ErrorBoundary from './components/ErrorBoundary';
import { useLearning } from './features/learning/useLearning';
import { useDiscordLink, useServerInfo } from './features/discord/useDiscord';
import { useTonkatsu } from './features/tonkatsu/useTonkatsu';
import { useCheckInAlert, useCheckInAlertTime } from './features/tonkatsu/useCheckInAlert';
import { useMyFriendGroups } from './features/groups/useFriendGroups';
import { useGroupBackgroundSync } from './features/groups/useGroupBackgroundSync';
import { useMyGroupPlanData } from './features/groups/useMyGroupPlanData';
import { toggleFriendDayPlan } from './features/groups/groupService';
import { useGroupNudgeAlerts } from './features/groups/useGroupNudgeAlerts';
import { useFocusSessions } from './features/groups/useFocusSessions';
import { useFocusSessionAlerts } from './features/groups/useFocusSessionAlerts';
import FocusSessionPopup from './components/groups/FocusSessionPopup';
import FocusBanner from './components/groups/FocusBanner';
import { useHabits } from './features/habits/useHabits';
import { hasVisibleModal, isEditingTarget } from './features/navigation/keyboardShortcuts.mjs';
import { useOpenedViews } from './features/navigation/useOpenedViews';
import { useTabVisibility } from './features/navigation/useTabVisibility';
import { useTabOrder } from './features/navigation/useTabOrder';
import { availableViews, orderTabs, resolveView, stepSubView, tabAvailable, tabOfView, viewForTab, viewOrder, visibleTabs } from './features/navigation/appTabs.mjs';
import { isNewAccount } from './features/navigation/tabVisibility.mjs';
import { availableServices, serviceOfView } from './features/navigation/mobileServices.mjs';
import { useMobileShortcuts } from './features/navigation/useMobileShortcuts';
import { MobileHeader, MobileNav } from './components/mobile/MobileChrome';
import { MobileHome, MobileServiceHeading, MobileServices } from './components/mobile/MobileHome';
import { usePetPreferences } from './features/pet/usePetPreferences';
import { isDayStarted, liveTodayMinutes, sharedPetFromProgress, visiblePetProgress } from './features/pet/petModel.mjs';
import { activitySelectionForDate, countsAsLearning } from './features/learning/learningStats.mjs';
import { useRunningActivityId, useRunningStudyTimer, useRunningTimerStart, useTimerElapsedMinutes } from './features/planner/runningTimer';
import { useGuideState } from './features/guide/useGuideState';
import { useStartGuide } from './features/guide/useStartGuide';
import { useCoachMarks } from './features/guide/useCoachMarks';
import { introsForChanges } from './features/guide/startGuide.mjs';
import StartChecklist from './components/guide/StartChecklist';
import CoachBubble from './components/guide/CoachBubble';
import FeatureIntro from './components/guide/FeatureIntro';

// 습관 탭을 숨기면 할 일 알림에도 습관을 넣지 않는다.
const NO_HABITS = [];

// 할 일 말고는 처음 열 때 코드를 받는다. 시작 뒤 한가할 때 미리 받아 두어 탭 전환은 기다리지 않는다.
const lazyViews = {
  season: () => import('./components/season/SeasonTab'),
  media: () => import('./components/tabs/MediaTab'),
  planner: () => import('./components/tabs/PlannerTab'),
  habits: () => import('./components/tabs/HabitsTab'),
  arrival: () => import('./components/tabs/ArrivalTab'),
  notes: () => import('./components/tabs/NotesTab'),
  groups: () => import('./components/tabs/FriendGroupsTab'),
  settings: () => import('./components/ScheduleSettings'),
  help: () => import('./components/HelpDialog'),
  features: () => import('./components/FeatureDialog'),
  petDialog: () => import('./components/pet/PetSettingsWindow'),
  music: () => import('./features/music/MusicGallery'),
};
const SeasonTab = lazy(lazyViews.season);
const MediaTab = lazy(lazyViews.media);
const WorksGallery = lazy(() => lazyViews.media().then(module => ({ default: module.WorksGallery })));
const PlannerTab = lazy(lazyViews.planner);
const HabitsTab = lazy(lazyViews.habits);
const ArrivalTab = lazy(lazyViews.arrival);
const NotesTab = lazy(lazyViews.notes);
const FriendGroupsTab = lazy(lazyViews.groups);
const ScheduleSettings = lazy(lazyViews.settings);
const HelpDialog = lazy(lazyViews.help);
const FeatureDialog = lazy(lazyViews.features);
const PetSettingsWindow = lazy(lazyViews.petDialog);
const MusicGallery = lazy(lazyViews.music);

function preloadLazyViews() {
  const load = () => Object.values(lazyViews).forEach(loader => loader().catch(() => {}));
  if (typeof window.requestIdleCallback !== 'function') {
    const timer = setTimeout(load, 1500);
    return () => clearTimeout(timer);
  }
  const handle = window.requestIdleCallback(load, { timeout: 3000 });
  return () => window.cancelIdleCallback(handle);
}

const viewLoading = <p role="status" className="view-loading">화면을 불러오는 중…</p>;

function BlockMigrationNotice({ error, retry }) {
  if (error) return <div role="alert">
    기존 통제 기록을 옮기지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.
    <button type="button" onClick={retry}>다시 시도</button>
  </div>;
  return <p role="status">기존 통제 기록을 불러오는 중…</p>;
}

function App() {
  const { user, loading } = useAuth();
  // null이면 홈(맨 앞 탭)이다. 새 계정은 기록만 켠 채로 시작한다(tabVisibility.mjs).
  const [activeView, setActiveView] = useState(null);
  const newAccount = isNewAccount(user);
  const [tabVisibility, setTabVisible] = useTabVisibility(user?.uid, newAccount);
  const discord = useDiscordLink(user?.uid);
  const discordId = discord.link?.discordId || null;
  const tabContext = useMemo(() => ({ discord: Boolean(discordId), desktop: !isWebApp }), [discordId]);
  const [tabOrder, setTabOrder] = useTabOrder(user?.uid, newAccount);
  const tabs = useMemo(() => visibleTabs(tabVisibility, tabContext, orderTabs(tabOrder)), [tabVisibility, tabContext, tabOrder]);
  const currentView = resolveView(tabs, activeView);
  const currentTab = tabOfView(tabs, currentView);
  const seasonBoard = useSeasonBoard(user?.uid);
  const mediaList   = useMediaList(user?.uid);
  const tasksData   = useTasks(user?.uid);
  const todosData   = useTodos(user?.uid);
  const habitsData = useHabits(user?.uid);
  const [learningFull, setLearningFull] = useState(false);
  const blockMigration = useLegacyBlockMigration(user?.uid);
  const serverInfo = useServerInfo(!!discord.link);
  const [settingsUser, setSettingsUser] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const [petDialogOpen, setPetDialogOpen] = useState(false);
  const [petPrefs, updatePetPrefs] = usePetPreferences(user?.uid);
  const runningTimerStart = useRunningTimerStart(user?.uid);
  const runningStudyTimer = useRunningStudyTimer(user?.uid);
  const runningActivityId = useRunningActivityId(user?.uid);
  const studying = Boolean(runningStudyTimer);
  const [scheduleHistory, settingsReady, settingsError] = useCollection(user?.uid, subscribeScheduleSettings);
  const [openedViews, openView] = useOpenedViews(user?.uid, currentView);
  const [lastViewByTab, setLastViewByTab] = useState({});
  // 인증 PC 알림을 켜 두면 인증 탭을 열지 않아도 내 인증 상태를 받아 둔다.
  const [checkInAlertTime] = useCheckInAlertTime(user?.uid);
  const groupsOpened = Boolean(openedViews.groups || openedViews['groups-plans'] || openedViews['groups-ledger'] || openedViews['groups-focus']);
  const tonkatsu = useTonkatsu(discordId, Boolean(openedViews['groups-plans'] || checkInAlertTime));
  const friendGroups = useMyFriendGroups(user?.uid);
  const needsLearning = Boolean(openedViews.planner || openedViews.season || groupsOpened || friendGroups.groups.length > 0);
  const learning = useLearning(needsLearning && user?.uid ? user.uid : null,
    { full: Boolean(learningFull || openedViews.season || friendGroups.groups.length > 0) });
  // 켜 둔 타이머의 기록이 오늘 학습 시간에 들어가는지: 저장된 기록과 같은 기준(학습 활동 선택·직접 입력 포함 여부).
  const countsTimer = useMemo(() => {
    const selection = activitySelectionForDate(learning.history, learning.stats.today);
    const activityMap = Object.fromEntries(learning.activities.map(activity => [activity.id, activity]));
    return metadata => countsAsLearning(learning.history, selection, activityMap, metadata);
  }, [learning.history, learning.activities, learning.stats.today]);
  // 공부 타이머를 켜 둔 동안 지난 분만큼 펫 단계가 실시간으로 오른다(시간 관리 타이머·친구 그룹 공유 펫).
  const studyElapsedMinutes = useTimerElapsedMinutes(runningStudyTimer?.startTs);
  const studyTimerCounts = Boolean(runningStudyTimer) && countsTimer(runningStudyTimer);
  // 켜 둔 타이머의 활동에 펫을 정해 뒀으면 기본 펫 대신 그 펫이 보인다(단계는 같은 하루 목표 달성률).
  // idlePet은 타이머가 꺼졌을 때 보일 기본 펫(앱을 닫을 때 친구에게 보낼 그림).
  const { current: currentPet, idle: idlePet } = useMemo(() => {
    if (!user) return { current: null, idle: null };
    return visiblePetProgress(petPrefs, runningActivityId, {
      todayMinutes: liveTodayMinutes({ todayMinutes: learning.stats.todayMinutes, elapsedMinutes: studyElapsedMinutes, counts: studyTimerCounts }),
      goalMinutes: learning.stats.goal?.minutes ?? 0,
      started: isDayStarted(learning.blocks, runningTimerStart, learning.stats.today),
      studying,
    });
  }, [user, petPrefs, runningActivityId, learning.blocks, learning.stats.today, learning.stats.todayMinutes, learning.stats.goal, runningTimerStart,
    studying, studyElapsedMinutes, studyTimerCounts]);
  // 타이머 팝업 펫: 저장된 기록 분에서 시작해 팝업이 경과 시간만큼 단계를 올린다(경과 분을 두 번 더하지 않게 저장된 값만 넘긴다).
  // 펫 종류는 타이머가 고른 활동으로 정한다(useTimerPet).
  const petEnabled = Boolean(currentPet);
  const timerPet = useMemo(() => {
    if (!petEnabled) return null;
    return {
      prefs: petPrefs,
      todayMinutes: learning.stats.todayMinutes,
      goalMinutes: learning.stats.goal?.minutes ?? 0,
      counts: countsTimer,
    };
  }, [petEnabled, petPrefs, learning.stats.todayMinutes, learning.stats.goal, countsTimer]);
  // 친구 그룹에는 펫 종류와 지금 보이는 그림 번호를 공유한다(펫을 껐으면 null).
  const sharedPet = useMemo(() => sharedPetFromProgress(currentPet, idlePet), [currentPet, idlePet]);
  // 모든 그룹의 내 계획·인증: 학습 기록 자동 인증과 하루 계획에 고정한 그룹 계획이 같이 쓴다.
  const myGroupPlanData = useMyGroupPlanData(user?.uid, friendGroups.groups);
  useCheckInAlert(user?.uid, discordId, tonkatsu, checkInAlertTime, {
    groups: friendGroups.groups,
    groupsReady: friendGroups.ready,
    groupDataById: myGroupPlanData,
  });
  const sharedParty = useMemo(
    () => buildSharedPartySummary(seasonBoard.board, { blocks: learning.blocks, mediaItems: mediaList.items, season: seasonBoard.board.season }),
    [seasonBoard.board, learning.blocks, mediaList.items],
  );
  useGroupBackgroundSync({
    uid: user?.uid,
    displayName: user?.displayName || '',
    groups: friendGroups.groups,
    groupDataById: myGroupPlanData,
    learning,
    pet: sharedPet,
    sharedParty,
    countsTimer,
  });
  const handleSyncQuestSub = useCallback((questId, subId, nextDone) => {
    seasonBoard.updateBoard(prev => {
      const quest = prev.activeQuests.find(q => q.id === questId);
      if (!quest) return prev;
      const { stats } = nextDone ? applyStatXp(prev.stats, quest.statId, 15) : { stats: prev.stats };
      return {
        ...prev,
        stats,
        activeQuests: prev.activeQuests.map(q => (q.id === questId ? {
          ...q,
          subquests: (q.subquests || []).map(s => (s.id === subId ? { ...s, done: nextDone } : s)),
        } : q)),
      };
    }).catch(() => {});
  }, [seasonBoard]);
  // 하루 계획에 고정한 그룹 계획: 오늘 할 일 탭과 시간 관리 상단 줄이 같이 쓴다.
  const groupPlans = useMemo(() => ({ groups: friendGroups.groups, dataById: myGroupPlanData }), [friendGroups.groups, myGroupPlanData]);
  const toggleGroupPlan = useCallback((item, action, date) => toggleFriendDayPlan(item, action, user?.uid, date), [user?.uid]);
  useGroupNudgeAlerts({ uid: user?.uid, groups: friendGroups.groups });
  // 같이 집중 세션: 다른 탭에서 공부하는 동안에도 집중 시간 기록·이어 열기·알림이 돌아야 해서 앱 전체에 둔다.
  const focus = useFocusSessions({ uid: user?.uid, groups: friendGroups.groups, runStart: runningStudyTimer?.startTs ?? null, pet: sharedPet });
  const focusAlerts = useFocusSessionAlerts({ uid: user?.uid, focus });
  const [focusRequest, setFocusRequest] = useState(null);
  // 휴대폰 웹앱의 화면: 홈·전체 서비스·서비스 하나(back은 서비스에서 돌아갈 곳).
  const [mobileRoute, setMobileRoute] = useState({ page: 'home' });
  const [shortcuts, saveShortcuts] = useMobileShortcuts(user?.uid, newAccount);
  const services = useMemo(() => availableServices(viewOrder(tabs)), [tabs]);
  const selectView = useCallback(viewId => {
    setActiveView(viewId);
    openView(viewId);
  }, [openView]);
  // 알림·타이머 전환처럼 화면을 직접 여는 곳은 웹앱에서도 그 서비스 화면으로 옮긴다.
  const activateView = useCallback(viewId => {
    selectView(viewId);
    const service = isWebApp ? serviceOfView(viewId) : null;
    if (service) setMobileRoute(route => ({ page: 'service', service, back: route.page === 'service' ? route.back : route.page }));
  }, [selectView]);
  useEffect(() => window.electronAPI?.onCheckInAlertClick?.(() => activateView('groups-plans')), [activateView]);
  useEffect(() => window.electronAPI?.onNudgeAlertClick?.(() => activateView('groups')), [activateView]);
  const { dismiss: dismissFocusAlert } = focusAlerts;
  const openFocusAlert = useCallback((item) => {
    dismissFocusAlert(item.key);
    setFocusRequest({ groupId: item.groupId });
    activateView('groups-focus');
  }, [dismissFocusAlert, activateView]);
  // 웹앱: 휴대폰 알림을 눌러 이미 열린 앱으로 돌아오면 그 화면을 연다.
  useEffect(() => onOpenViewRequest(activateView), [activateView]);
  const push = usePush(isWebApp ? user?.uid : null);
  // 보던 화면이 숨겨지면 같은 탭의 다른 화면(없으면 맨 앞 탭)으로 옮긴다.
  useEffect(() => { if (activeView !== currentView) selectView(currentView); }, [activeView, currentView, selectView]);
  const currentTabId = currentTab?.id;
  useEffect(() => {
    if (currentTabId) setLastViewByTab(last => last[currentTabId] === currentView ? last : { ...last, [currentTabId]: currentView });
  }, [currentTabId, currentView]);
  const signedIn = Boolean(user);
  useEffect(() => signedIn ? preloadLazyViews() : undefined, [signedIn]);
  // 계정이 바뀌면 이전 계정에서 열어 둔 탭·모달·선택 상태를 초기화한다.
  useEffect(() => {
    setLastViewByTab({});
    setHelpOpen(false);
    setFeaturesOpen(false);
    setPetDialogOpen(false);
    setSettingsUser(null);
    setActiveView(null);
    setMobileRoute({ page: 'home' });
  }, [user?.uid]);
  // 웹앱: 휴대폰 알림을 눌러 앱을 새로 열었으면(주소의 ?open=) 로그인 뒤 그 화면을 연다.
  useEffect(() => {
    if (!user?.uid) return;
    const view = takeOpenViewFromUrl();
    if (view) activateView(view);
  }, [user?.uid, activateView]);
  // 웹앱에서 지금 보이는 보기(홈·전체 서비스면 null). PC 앱은 언제나 currentView다.
  const routeService = mobileRoute.page === 'service' ? services.find(service => service.id === mobileRoute.service) : null;
  const mobilePage = mobileRoute.page === 'service' && !routeService ? 'home' : mobileRoute.page;
  const viewShown = !isWebApp ? currentView
    : routeService?.views.includes(currentView) ? currentView : null;
  const openService = id => {
    const service = services.find(item => item.id === id);
    if (!service) return;
    selectView(service.views.includes(currentView) ? currentView
      : service.views.find(view => view === lastViewByTab[tabOfView(tabs, view)?.id]) ?? service.views[0]);
    setMobileRoute(route => ({ page: 'service', service: id, back: route.page === 'service' ? route.back : route.page }));
  };
  // 처음 설치 안내: 시작 체크리스트와 키 힌트는 새 계정에만 보이고, 기능 소개는 어느 계정이든 화면을 처음 켤 때 한 번 본다.
  const [guide, updateGuide] = useGuideState(user?.uid);
  const startGuideOn = newAccount && !guide.startClosed && learning.ready;
  const startSteps = useStartGuide({ enabled: startGuideOn, guide, updateGuide, learning, runningTimerStart });
  const startShown = startGuideOn && (viewShown === 'planner' || viewShown === 'season');
  const coachMarks = useCoachMarks(startShown, startShown ? startSteps.find(step => !step.done)?.id : null, viewShown);
  const startActions = {
    record: () => { if (viewShown === 'planner') document.querySelector('.planner-right')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); else activateView('planner'); },
    goal: () => activateView('season'),
  };
  const [intros, setIntros] = useState([]);
  useEffect(() => { setIntros([]); }, [user?.uid]);
  const handleFeatureChange = changes => {
    setTabVisible(changes);
    const { intros: fresh, seen } = introsForChanges(changes, tabVisibility, guide.introsSeen);
    if (!fresh.length) return;
    updateGuide({ introsSeen: seen });
    setIntros(previous => [...previous, ...fresh]);
  };
  // 소개 카드는 기능 추가 창이 닫힌 뒤에 보인다(창이 열려 있는 동안은 모달에 가려진다).
  const shownIntro = featuresOpen ? null : intros[0];
  const nextIntro = () => setIntros(previous => previous.slice(1));
  const showTabHint = newAccount && !isWebApp && !guide.tabHintUsed;
  const arrowHint = newAccount && !isWebApp && !guide.arrowHintUsed;
  const [restTarget, setRestTarget] = useState(null);
  useEffect(() => { setRestTarget(null); }, [user?.uid]);
  const controlVisible = tabVisibility.control;
  useEffect(() => {
    if (user?.uid && controlVisible && restTimer.read(user.uid).session) activateView('control');
  }, [user?.uid, controlVisible, activateView]);

  // 타이머 정지 후 고른 다음 활동을 그 활동의 화면(기록·통제) 타이머에서 시작한다.
  // 시간 관리 탭을 보고 있었다면 그 화면으로 옮기고, 다른 탭이면 화면은 그대로 두고 타이머만 붙인다.
  const [timerSwitch, setTimerSwitch] = useState(null);
  useEffect(() => { setTimerSwitch(null); }, [user?.uid]);
  const switchTimer = (view, activityId) => {
    setTimerSwitch({ uid: user.uid, view, activityId });
    if (viewShown === 'planner' || viewShown === 'control') activateView(view);
    else openView(view);
  };
  // 다음 활동 창은 정지한 타이머의 화면 안에 있으므로, 창이 뜰 때 그 화면(기록 타이머면 기록 탭)으로 옮긴다.
  // 창은 기록을 저장한 뒤에 뜨므로, 그사이 화면이 바뀌었을 수 있다(예: 같이 집중 화면). 그때의 화면이 아니라 지금 화면과 비교한다.
  // 숨은 탭 안에 모달 창이 열리면 보이지 않은 채 앱 전체 클릭을 막는다.
  const viewShownRef = useRef(viewShown);
  useEffect(() => { viewShownRef.current = viewShown; }, [viewShown]);
  const showTimerPrompt = view => { if (viewShownRef.current !== view) activateView(view); };
  const switchTargetFor = view => timerSwitch?.uid === user?.uid && timerSwitch?.view === view ? timerSwitch : null;

  // 기록 타이머를 정지한 뒤 다음 활동 창에서 "휴식 시작 (N분)"을 누르면 통제 화면의 휴식 타이머에서 시작한다(Flowtime 연결).
  const [flowRest, setFlowRest] = useState(null);
  useEffect(() => { setFlowRest(null); }, [user?.uid]);
  const startFlowRest = request => {
    setFlowRest({ uid: user.uid, ...request });
    if (viewShown === 'planner' || viewShown === 'control') activateView('control');
    else openView('control');
  };

  // 같이 집중 세션 팝업의 '시작': 기록 타이머의 기존 시작 경로로 켠다(보던 화면은 그대로, 빈 시간 기록 창은 건너뜀).
  const startFromFocusPopup = useCallback(activityId => {
    if (!user?.uid) return;
    setTimerSwitch({ uid: user.uid, view: 'planner', activityId, quick: true });
    openView('planner');
  }, [user?.uid, openView]);
  // 그 그룹의 같이 집중 화면을 연다(웹에서 세션 중에 공부를 시작할 때, 세션이 끝난 뒤 정지·닫기를 할 때).
  const openFocusSession = useCallback(groupId => {
    setFocusRequest({ groupId });
    activateView('groups-focus');
  }, [activateView]);

  const resumeAfterRest = activityId => {
    setRestTarget({ uid: user.uid, activityId });
    activateView('planner');
  };

  useEffect(() => {
    if (isWebApp || loading || !user || settingsUser === user.uid) return;
    const onKeyDown = event => {
      if (event.key !== 'Tab' || event.repeat || event.defaultPrevented || event.isComposing
        || event.altKey || event.ctrlKey || event.metaKey
        || isEditingTarget(event.target) || hasVisibleModal()) return;
      // 탭 사이는 옮기지 않고, 하위 화면이 있는 탭에서만 그 안의 화면을 바꾼다.
      const next = stepSubView(tabs, currentView, event.shiftKey ? -1 : 1);
      if (!next) return;
      event.preventDefault();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      activateView(next);
      if (showTabHint) updateGuide({ tabHintUsed: true });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentView, tabs, activateView, loading, settingsUser, user, showTabHint, updateGuide]);

  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');
  // 웹앱: 휴대폰은 Google 로그인 페이지로 옮겨 갔다 돌아온다. 실패했으면 돌아온 화면에 알린다.
  useEffect(() => { finishRedirectLogin().catch(error => setLoginError(loginErrorMessage(error))); }, []);
  const dataError = tasksData.error || todosData.error;
  const handleLogin = async () => {
    if (loginBusy) return;
    setLoginBusy(true);
    setLoginError('');
    try { await loginWithGoogle(); }
    catch (error) { setLoginError(loginErrorMessage(error)); }
    finally { setLoginBusy(false); }
  };

  if (loading) {
    return (
      <div className="splash">
        <div className="splash-dots">
          <span /><span /><span />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="landing-bg">
        <div className="landing-card">
          <div className="landing-icon">🗓</div>
          <h1 className="landing-title">Planner</h1>
          <p className="landing-desc">
            장기 목표부터 일상 할 일까지<br />
            모든 계획을 한 곳에서 관리하세요.
          </p>
          <div className="landing-features">
            <span>🕐 공부 시간 기록</span>
            <span>📋 할 일</span>
            <span>👥 친구와 같이 집중</span>
          </div>
          <button className="btn-google" onClick={handleLogin} disabled={loginBusy}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.716v2.259h2.908C16.658 14.025 17.64 11.716 17.64 9.2z"/>
              <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/>
              <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"/>
              <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
            </svg>
            Google로 시작하기
          </button>
          {loginBusy && <p role="status">브라우저에서 로그인을 완료해 주세요.
            <button type="button" onClick={cancelLogin}>취소</button>
          </p>}
          {loginError && <p role="alert">{loginError}</p>}
        </div>
      </div>
    );
  }

  const showLearningSummary = Boolean(tabOfView(tabs, 'season'));
  const plannerProps = { uid: user.uid, scheduleHistory, settingsReady, settingsError, controlAvailable: controlVisible, onTimerSwitch: switchTimer, onTimerPrompt: showTimerPrompt,
    onFlowRest: startFlowRest, timerPet, focusTimer: isWebApp,
    arrowHint, onArrowUsed: arrowHint ? () => updateGuide({ arrowHintUsed: true }) : undefined };
  const afterBlockMigration = content => blockMigration.ready ? content
    : <BlockMigrationNotice error={blockMigration.error} retry={blockMigration.retry} />;
  const renderFriendGroup = groupView => (
    <FriendGroupsTab
      key={`${user.uid}-${groupView}`}
      user={user}
      friendGroups={friendGroups}
      learning={learning}
      pet={sharedPet}
      focus={focus}
      focusRequest={focusRequest}
      view={groupView}
      seasonBoard={seasonBoard}
      mediaItems={mediaList.items}
      tonkatsu={tonkatsu}
      discordId={discordId}
      myGroupPlanData={myGroupPlanData}
    />
  );
  // 보기 id(appTabs.mjs)마다 그릴 화면
  const panels = {
    season: () => <SeasonTab key={user.uid} seasonBoard={seasonBoard} learning={learning} mediaItems={mediaList.items}
      tasksData={tasksData} onReportOpen={() => setLearningFull(true)} />,
    today: () => <TodayTab key={user.uid} uid={user.uid} tasks={tasksData} todos={todosData}
      groupPlans={groupPlans} active={viewShown === 'today'} onSyncQuestSub={handleSyncQuestSub}
      habitsData={tabVisibility.habits ? habitsData : null}
      onOpenHabits={tabOfView(tabs, 'habits') ? () => activateView('habits') : null} />,
    media: () => <MediaTab key={user.uid} uid={user.uid} />,
    works: () => <WorksGallery key={user.uid} />,
    // 음악은 보는 동안만 붙인다(다른 화면으로 가면 재생·갱신을 멈춘다).
    music: () => viewShown === 'music' && <MusicGallery key={user.uid} uid={user.uid} />,
    planner: () => <>
      {showLearningSummary && <LearningSummary learning={learning} onOpen={() => activateView('season')} />}
      {afterBlockMigration(<PlannerTab key={user.uid} {...plannerProps} active={viewShown === 'planner'}
        restTarget={restTarget?.uid === user.uid ? restTarget : null} switchTarget={switchTargetFor('planner')}
        petProgress={currentPet} />)}
    </>,
    control: () => afterBlockMigration(<PlannerTab key={`${user.uid}-control`} {...plannerProps} control
      active={viewShown === 'control'} onRestReturn={resumeAfterRest} switchTarget={switchTargetFor('control')}
      flowRestTarget={flowRest?.uid === user.uid ? flowRest : null} />),
    habits: () => <HabitsTab key={user.uid} uid={user.uid} habitsData={habitsData} />,
    arrival: () => <ArrivalTab key={user.uid} uid={user.uid} />,
    notes: () => <NotesTab key={user.uid} uid={user.uid} />,
    groups: () => renderFriendGroup('friends'),
    'groups-plans': () => renderFriendGroup('my'),
    'groups-ledger': () => renderFriendGroup('ledger'),
    'groups-focus': () => renderFriendGroup('focus'),
  };

  return (
    <div className="app">
      {isWebApp ? <MobileHeader user={user} settingsReady={settingsReady} onHelp={() => setHelpOpen(true)}
        onSettings={() => setSettingsUser(user.uid)} onPet={() => setPetDialogOpen(true)} onLogout={logout} />
      : <header className="header">
        <div className="header-brand">
          <span className="brand-icon">🗓</span>
          <span className="brand-name">Planner</span>
        </div>
        <div className="header-user">
          {user.photoURL && (
            <img src={user.photoURL} alt="프로필" className="avatar" />
          )}
          <span className="user-name">{user.displayName}</span>
          <button type="button" className="header-help" aria-label="사용법 보기" title="사용법"
            onClick={() => setHelpOpen(true)}>?</button>
          <button className="btn-signout" onClick={() => setSettingsUser(user.uid)} disabled={!settingsReady}>⚙ 설정</button>
          <button className="btn-signout" onClick={() => setPetDialogOpen(true)}>🐾 펫</button>
          <button className="btn-signout" onClick={logout}>로그아웃</button>
        </div>
      </header>}
      <UpdateBanner />
      {isWebApp && <PushPrompt push={push} />}
      <FocusBanner banners={focusAlerts.banners} onOpen={openFocusAlert} onDismiss={dismissFocusAlert} />
      <FocusSessionPopup key={user.uid} uid={user.uid} focus={focus} activities={learning.activities} blocks={learning.blocks}
        timerPet={timerPet} onStart={startFromFocusPopup} onOpenSession={openFocusSession} />

      <ErrorBoundary scope="창" resetKey={`${user.uid}-${settingsUser}-${helpOpen}-${featuresOpen}-${petDialogOpen}`}
        onReset={() => { setSettingsUser(null); setHelpOpen(false); setFeaturesOpen(false); setPetDialogOpen(false); }}>
        <Suspense fallback={null}>
          {settingsUser === user.uid && <ScheduleSettings key={user.uid} uid={user.uid} history={scheduleHistory}
            ready={settingsReady} error={settingsError} onClose={() => setSettingsUser(null)} discord={discord} serverInfo={serverInfo}
            push={isWebApp ? push : null} />}
          {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
          {featuresOpen && <FeatureDialog tabs={orderTabs(tabOrder).filter(tab => tabAvailable(tab, tabContext))} context={tabContext} visibility={tabVisibility}
            onChange={handleFeatureChange} order={tabOrder} onOrderChange={setTabOrder} onClose={() => setFeaturesOpen(false)} />}
          {petDialogOpen && <PetSettingsWindow uid={user.uid} showControl={controlVisible} prefs={petPrefs} onUpdate={updatePetPrefs}
            onClose={() => setPetDialogOpen(false)} />}
        </Suspense>
      </ErrorBoundary>
      {!isWebApp && <nav className="tab-nav">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`tab-btn ${currentTab?.id === tab.id ? "tab-active" : ""}`}
            onClick={() => activateView(viewForTab(tab, lastViewByTab))}
          >
            {tab.label}
          </button>
        ))}
        <button type="button" className="tab-btn tab-add" onClick={() => setFeaturesOpen(true)}>＋ 기능 추가</button>
        {/* 선택한 탭에 하위 화면이 있으면 탭 바 오른쪽 끝에서 전환한다(본문 위에 줄을 더 만들지 않는다). */}
        {currentTab && currentTab.views.length > 1 && <div className="subtab-nav" role="group" aria-label={`${currentTab.label} 화면 선택`}>
          {currentTab.views.map(view => <button key={view.id} type="button" aria-pressed={currentView === view.id} data-view={view.id}
            className={`subtab-btn ${currentView === view.id ? 'subtab-active' : ''}`} onClick={() => activateView(view.id)}>
            {view.label}
          </button>)}
          {showTabHint && <kbd className="key-hint" title="키보드 Tab 키로도 화면을 바꿀 수 있어요">Tab</kbd>}
        </div>}
      </nav>}

      <main className="main">
        {dataError && <p role="alert">
          데이터를 불러오지 못했습니다. 인터넷 연결과 계정 접근 권한을 확인해 주세요.
        </p>}
        {isWebApp && mobilePage === 'home' && <MobileHome services={services} shortcuts={shortcuts} onSave={saveShortcuts} onOpen={openService}
          onAddFeature={() => setFeaturesOpen(true)} />}
        {isWebApp && mobilePage === 'services' && <MobileServices services={services} onOpen={openService} onAddFeature={() => setFeaturesOpen(true)} />}
        {routeService && <MobileServiceHeading service={routeService} currentView={viewShown}
          views={routeService.views.map(id => tabOfView(tabs, id)?.views.find(view => view.id === id)).filter(Boolean)}
          onView={selectView} onBack={() => setMobileRoute({ page: mobileRoute.back || 'home' })} />}
        {startShown && <StartChecklist steps={startSteps} actions={startActions} onClose={() => updateGuide({ startClosed: true })} />}
        {(viewShown === 'planner' || viewShown === 'control') && <TaskReminder key={user.uid} tasks={tasksData.tasks} onToggle={tasksData.toggleTask}
          habits={tabVisibility.habits ? habitsData.habits : NO_HABITS} onSetHabitLog={habitsData.setLog}
          uid={user.uid} groupPlans={groupPlans} onToggleGroupPlan={toggleGroupPlan} />}
        {availableViews(tabContext).map(view => <div key={view.id} hidden={viewShown !== view.id}>
          {openedViews[view.id] && <ErrorBoundary scope={view.label || '화면'} resetKey={`${user.uid}-${view.id}`}>
            <Suspense fallback={viewLoading}>{panels[view.id]()}</Suspense>
          </ErrorBoundary>}
        </div>)}
      </main>
      {coachMarks.map(mark => <CoachBubble key={mark.text} mark={mark} />)}
      {shownIntro && <FeatureIntro intro={shownIntro} onGo={() => { activateView(shownIntro.view); nextIntro(); }} onClose={nextIntro} />}
      {isWebApp && <MobileNav current={mobilePage === 'service' ? mobileRoute.back || 'home' : mobilePage} onNavigate={page => setMobileRoute({ page })} />}
    </div>
  );
}

export default App;
