import { useCollection } from './lib/useCollection';
import { subscribeScheduleSettings } from './features/planner/scheduleSettings';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./features/auth/useAuth";
import { useSeasonBoard } from "./features/season/useSeasonBoard";
import { setSubquestDone } from "./features/season/seasonModel.mjs";
import { useMediaList } from "./features/media/useMediaList";
import { useTasks } from "./features/tasks/useTasks";
import { useTodos } from "./features/todos/useTodos";
import { useLegacyBlockMigration } from './features/planner/useLegacyBlockMigration';
import { logout } from "./features/auth/authService";
import { useGoogleLogin } from './features/auth/useGoogleLogin';
import { LandingScreen, SplashScreen } from './components/auth/LandingScreen';
import { isWebApp } from './lib/platform';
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
import { useCheckInAlertTime } from './features/tonkatsu/useCheckInAlert';
import { useMyFriendGroups } from './features/groups/useFriendGroups';
import { useGroupServices } from './features/groups/useGroupServices';
import FocusSessionPopup from './components/groups/FocusSessionPopup';
import FocusBanner from './components/groups/FocusBanner';
import { useHabits } from './features/habits/useHabits';
import { useSubViewKeys } from './features/navigation/useSubViewKeys';
import { useAppNavigation } from './features/navigation/useAppNavigation';
import { useTabVisibility } from './features/navigation/useTabVisibility';
import { useTabOrder } from './features/navigation/useTabOrder';
import { availableViews, orderTabs, tabAvailable, tabOfView, viewForTab, visibleTabs } from './features/navigation/appTabs.mjs';
import { isNewAccount } from './features/navigation/tabVisibility.mjs';
import { useMobileShortcuts } from './features/navigation/useMobileShortcuts';
import { MobileHeader, MobileNav } from './components/mobile/MobileChrome';
import { MobileHome, MobileServiceHeading, MobileServices } from './components/mobile/MobileHome';
import { usePetPreferences } from './features/pet/usePetPreferences';
import { useLivePet } from './features/pet/useLivePet';
import { useRunningActivityId, useRunningStudyTimer, useRunningTimerStart } from './features/planner/runningTimer';
import { useGuideState } from './features/guide/useGuideState';
import { useStartGuide } from './features/guide/useStartGuide';
import { useCoachMarks } from './features/guide/useCoachMarks';
import { introsForChanges } from './features/guide/startGuide.mjs';
import StartChecklist from './components/guide/StartChecklist';
import CoachBubble from './components/guide/CoachBubble';
import FeatureIntro from './components/guide/FeatureIntro';
import { ArrivalTab, FeatureDialog, FriendGroupsTab, HabitsTab, HelpDialog, MediaTab, MusicGallery, NotesTab, PetSettingsWindow, PlannerTab, ScheduleSettings, SeasonTab, WorksGallery, preloadLazyViews } from './features/navigation/lazyViews';

// 습관 탭을 숨기면 할 일 알림에도 습관을 넣지 않는다.
const NO_HABITS = [];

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
  // 새 계정은 기록만 켠 채로 시작한다(tabVisibility.mjs).
  const newAccount = isNewAccount(user);
  const [tabVisibility, setTabVisible] = useTabVisibility(user?.uid, newAccount);
  const discord = useDiscordLink(user?.uid);
  const discordId = discord.link?.discordId || null;
  const tabContext = useMemo(() => ({ discord: Boolean(discordId), desktop: !isWebApp }), [discordId]);
  const [tabOrder, setTabOrder] = useTabOrder(user?.uid, newAccount);
  const tabs = useMemo(() => visibleTabs(tabVisibility, tabContext, orderTabs(tabOrder)), [tabVisibility, tabContext, tabOrder]);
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
  const [scheduleHistory, settingsReady, settingsError] = useCollection(user?.uid, subscribeScheduleSettings);
  const { currentView, currentTab, openedViews, openView, lastViewByTab, selectView, activateView, services, mobileRoute, setMobileRoute,
    routeService, mobilePage, viewShown, openService } = useAppNavigation(user?.uid, tabs);
  // 인증 PC 알림을 켜 두면 인증 탭을 열지 않아도 내 인증 상태를 받아 둔다.
  const [checkInAlertTime] = useCheckInAlertTime(user?.uid);
  const groupsOpened = Boolean(openedViews.groups || openedViews['groups-plans'] || openedViews['groups-ledger'] || openedViews['groups-focus']);
  const tonkatsu = useTonkatsu(discordId, Boolean(openedViews['groups-plans'] || checkInAlertTime));
  const friendGroups = useMyFriendGroups(user?.uid);
  const needsLearning = Boolean(openedViews.planner || openedViews.season || groupsOpened || friendGroups.groups.length > 0);
  const learning = useLearning(needsLearning && user?.uid ? user.uid : null,
    { full: Boolean(learningFull || openedViews.season || friendGroups.groups.length > 0) });
  const { countsTimer, currentPet, timerPet, sharedPet } = useLivePet({ signedIn: Boolean(user), petPrefs, learning, runningStudyTimer,
    runningTimerStart, runningActivityId });
  const { myGroupPlanData, groupPlans, toggleGroupPlan, focus, focusAlerts, focusRequest, openFocusAlert, openFocusSession } = useGroupServices({
    user, discordId, tonkatsu, checkInAlertTime, friendGroups, learning, sharedPet, countsTimer,
    seasonBoard, mediaItems: mediaList.items, runStart: runningStudyTimer?.startTs ?? null, activateView });
  const handleSyncQuestSub = useCallback((questId, subId, nextDone) => {
    seasonBoard.updateBoard(prev => setSubquestDone(prev, questId, subId, nextDone)).catch(() => {});
  }, [seasonBoard]);
  const [shortcuts, saveShortcuts] = useMobileShortcuts(user?.uid, newAccount);
  const push = usePush(isWebApp ? user?.uid : null);
  const signedIn = Boolean(user);
  useEffect(() => signedIn ? preloadLazyViews() : undefined, [signedIn]);
  // 계정이 바뀌면 이전 계정에서 열어 둔 모달·선택 상태를 초기화한다.
  useEffect(() => {
    setHelpOpen(false);
    setFeaturesOpen(false);
    setPetDialogOpen(false);
    setSettingsUser(null);
  }, [user?.uid]);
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
  const resumeAfterRest = activityId => {
    setRestTarget({ uid: user.uid, activityId });
    activateView('planner');
  };

  useSubViewKeys(!isWebApp && !loading && Boolean(user) && settingsUser !== user.uid, tabs, currentView, next => {
    activateView(next);
    if (showTabHint) updateGuide({ tabHintUsed: true });
  });

  const googleLogin = useGoogleLogin();
  const dataError = tasksData.error || todosData.error;

  if (loading) return <SplashScreen />;

  if (!user) return <LandingScreen busy={googleLogin.busy} error={googleLogin.error} onLogin={googleLogin.login} />;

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
      <FocusBanner banners={focusAlerts.banners} onOpen={openFocusAlert} onDismiss={focusAlerts.dismiss} />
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
