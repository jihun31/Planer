import { useCollection } from './lib/useCollection';
import { subscribeScheduleSettings } from './features/planner/scheduleSettings';
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "./features/auth/useAuth";
import { useSeasonBoard } from "./features/season/useSeasonBoard";
import { useMediaList } from "./features/media/useMediaList";
import { useTasks } from "./features/tasks/useTasks";
import { useTodos } from "./features/todos/useTodos";
import { useLegacyBlockMigration } from './features/planner/useLegacyBlockMigration';
import { useGoogleLogin } from './features/auth/useGoogleLogin';
import { LandingScreen, SplashScreen } from './components/auth/LandingScreen';
import { isWebApp } from './lib/platform';
import { usePush } from './features/push/usePush';
import { PushPrompt } from './components/push/PushSettings';
import TodayTab from "./components/tabs/TodayTab";
import LearningSummary from './components/learning/LearningSummary';
import TaskReminder from './components/planner/TaskReminder';
import BlockMigrationNotice from './components/planner/BlockMigrationNotice';
import UpdateBanner from './components/UpdateBanner';
import TimerRecovery from './components/planner/TimerRecovery';
import ErrorBoundary from './components/ErrorBoundary';
import { useLearning } from './features/learning/useLearning';
import { useDiscordLink, useServerInfo } from './features/discord/useDiscord';
import { useTonkatsu } from './features/tonkatsu/useTonkatsu';
import { useCheckInAlertTime } from './features/tonkatsu/useCheckInAlert';
import { useMyFriendGroups } from './features/groups/useFriendGroups';
import { useGroupServices } from './features/groups/useGroupServices';
import FocusSessionPopup from './components/groups/FocusSessionPopup';
import FocusBanner from './components/groups/FocusBanner';
import SeasonProblem from './components/season/SeasonProblem';
import { useHabits } from './features/habits/useHabits';
import { useSubViewKeys } from './features/navigation/useSubViewKeys';
import { useAppNavigation } from './features/navigation/useAppNavigation';
import { useAppDialogs } from './features/navigation/useAppDialogs';
import { useTabVisibility } from './features/navigation/useTabVisibility';
import { useTabOrder } from './features/navigation/useTabOrder';
import { availableViews, orderTabs, tabOfView, visibleTabs } from './features/navigation/appTabs.mjs';
import { isNewAccount } from './features/navigation/tabVisibility.mjs';
import { useMobileShortcuts } from './features/navigation/useMobileShortcuts';
import { MobileNav } from './components/mobile/MobileChrome';
import AppHeader from './components/app/AppHeader';
import AppTabNav from './components/app/AppTabNav';
import AppDialogs from './components/app/AppDialogs';
import { MobileHome, MobileServiceHeading, MobileServices } from './components/mobile/MobileHome';
import { usePetPreferences } from './features/pet/usePetPreferences';
import { useLivePet } from './features/pet/useLivePet';
import { useRunningActivityId, useRunningStudyTimer, useRunningTimerStart } from './features/planner/runningTimer';
import { useTimerHandoff } from './features/planner/useTimerHandoff';
import { useAlwaysTimerPopup } from './features/planner/useAlwaysTimerPopup';
import { useTodayPlans } from './features/tasks/useTodayPlans';
import { useTimerPopupMenu } from './features/planner/timerPopupWindow';
import { useAppGuide } from './features/guide/useAppGuide';
import StartChecklist from './components/guide/StartChecklist';
import CoachBubble from './components/guide/CoachBubble';
import FeatureIntro from './components/guide/FeatureIntro';
import { ArrivalTab, FriendGroupsTab, HabitsTab, LearningGoalDialog, MediaTab, MusicGallery, NotesTab, PlannerTab, SeasonTab, WorksGallery, preloadLazyViews } from './features/navigation/lazyViews';

// 습관 탭을 숨기면 할 일 알림에도 습관을 넣지 않는다.
const NO_HABITS = [];

const viewLoading = <p role="status" className="view-loading">화면을 불러오는 중…</p>;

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
  const [goalOpen, setGoalOpen] = useState(false);
  // 하루 목표를 저장하려면 전체 기록이 필요하다(useLearning의 full).
  const openGoal = useCallback(() => { setLearningFull(true); setGoalOpen(true); }, []);
  const closeGoal = useCallback(() => setGoalOpen(false), []);
  const blockMigration = useLegacyBlockMigration(user?.uid);
  const serverInfo = useServerInfo(!!discord.link);
  const dialogs = useAppDialogs(user?.uid);
  const { settingsUser, setHelpOpen, setSettingsUser, featuresOpen, setFeaturesOpen, setPetDialogOpen } = dialogs;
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
  const { postEdit: postSeasonEdit } = seasonBoard;
  const handleSyncQuestSub = useCallback((questId, subId, nextDone, taskId) => {
    postSeasonEdit('setSubquestDone', { questId, subId, done: nextDone, taskId });
  }, [postSeasonEdit]);
  const [shortcuts, saveShortcuts] = useMobileShortcuts(user?.uid, newAccount);
  const push = usePush(isWebApp ? user?.uid : null);
  const signedIn = Boolean(user);
  useEffect(() => signedIn ? preloadLazyViews() : undefined, [signedIn]);
  const { updateGuide, startShown, startSteps, startActions, coachMarks, shownIntro, nextIntro, onFeatureChange, showTabHint, arrowHint } = useAppGuide({
    uid: user?.uid, newAccount, learning, runningTimerStart, viewShown, activateView, tabVisibility, setTabVisible, featuresOpen, openGoal });
  const controlVisible = tabVisibility.control;
  const { restTarget, flowRest, switchTimer, resumeTimer, showTimerPrompt, switchTargetFor, startFlowRest, startFromFocusPopup, resumeAfterRest } = useTimerHandoff({
    uid: user?.uid, viewShown, activateView, openView, controlVisible });
  // 오늘 탭처럼, 목표 마일스톤에서 보낸 할 일을 체크하면 목표 탭의 마일스톤도 함께 바꾼다.
  const toggleTodayTask = async (id, completed, task) => {
    // 할 일 저장은 오프라인이면 연결될 때까지 끝나지 않아 기다리지 않는다. 목표는 할 일이 서버에 저장된 것을 확인하고 바뀐다.
    const saving = tasksData.toggleTask(id, completed);
    if (task?.questId && task?.subId) handleSyncQuestSub(task.questId, task.subId, !completed, id);
    await saving;
  };
  const todayPlanProps = { tasks: tasksData.tasks, onToggle: toggleTodayTask, habits: tabVisibility.habits ? habitsData.habits : NO_HABITS,
    onSetHabitLog: habitsData.setLog, uid: user?.uid, groupPlans, onToggleGroupPlan: toggleGroupPlan };
  const todayPlans = useTodayPlans(todayPlanProps);
  useAlwaysTimerPopup({ uid: user?.uid, timerPet, openView, switchTimer, startFlowRest, todayPlans });
  useTimerPopupMenu(user?.uid);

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
    onFlowRest: startFlowRest, todayPlans, timerPet, focusTimer: isWebApp,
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
    season: () => <SeasonTab key={user.uid} uid={user.uid} seasonBoard={seasonBoard} learning={learning} mediaItems={mediaList.items}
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
      {showLearningSummary && <LearningSummary learning={learning} onOpen={openGoal} />}
      {afterBlockMigration(<PlannerTab key={user.uid} {...plannerProps} active={viewShown === 'planner'}
        restTarget={restTarget} switchTarget={switchTargetFor('planner')}
        petProgress={currentPet} />)}
    </>,
    control: () => afterBlockMigration(<PlannerTab key={`${user.uid}-control`} {...plannerProps} control
      active={viewShown === 'control'} onRestReturn={resumeAfterRest} switchTarget={switchTargetFor('control')}
      flowRestTarget={flowRest} />),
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
      <AppHeader user={user} settingsReady={settingsReady} onHelp={() => setHelpOpen(true)}
        onSettings={() => setSettingsUser(user.uid)} onPet={() => setPetDialogOpen(true)} />
      <UpdateBanner />
      <TimerRecovery key={`${user.uid}-timer`} uid={user.uid} onResume={resumeTimer} onRecorded={focus.creditStoppedRun} />
      {isWebApp && <PushPrompt push={push} />}
      <FocusBanner banners={focusAlerts.banners} onOpen={openFocusAlert} onDismiss={focusAlerts.dismiss} />
      <FocusSessionPopup key={user.uid} uid={user.uid} focus={focus} activities={learning.activities} blocks={learning.blocks}
        timerPet={timerPet} onStart={startFromFocusPopup} onOpenSession={openFocusSession} />

      <AppDialogs uid={user.uid} dialogs={dialogs} schedule={{ history: scheduleHistory, ready: settingsReady, error: settingsError }}
        discord={discord} serverInfo={serverInfo} push={push}
        features={{ tabOrder, setTabOrder, tabContext, tabVisibility, onChange: onFeatureChange }}
        pet={{ showControl: controlVisible, prefs: petPrefs, onUpdate: updatePetPrefs }} />
      {!isWebApp && <AppTabNav tabs={tabs} currentTab={currentTab} currentView={currentView} lastViewByTab={lastViewByTab}
        activateView={activateView} showTabHint={showTabHint} onAddFeature={() => setFeaturesOpen(true)} />}

      <main className="main">
        {dataError && <p role="alert">
          데이터를 불러오지 못했습니다. 인터넷 연결과 계정 접근 권한을 확인해 주세요.
        </p>}
        <SeasonProblem problem={seasonBoard.problem} onDismiss={seasonBoard.dismissProblem} />
        {isWebApp && mobilePage === 'home' && <MobileHome services={services} shortcuts={shortcuts} onSave={saveShortcuts} onOpen={openService}
          onAddFeature={() => setFeaturesOpen(true)} />}
        {isWebApp && mobilePage === 'services' && <MobileServices services={services} onOpen={openService} onAddFeature={() => setFeaturesOpen(true)} />}
        {routeService && <MobileServiceHeading service={routeService} currentView={viewShown}
          views={routeService.views.map(id => tabOfView(tabs, id)?.views.find(view => view.id === id)).filter(Boolean)}
          onView={selectView} onBack={() => setMobileRoute({ page: mobileRoute.back || 'home' })} />}
        {startShown && <StartChecklist steps={startSteps} actions={startActions} onClose={() => updateGuide({ startClosed: true })} />}
        {(viewShown === 'planner' || viewShown === 'control') && <TaskReminder key={user.uid} {...todayPlanProps} />}
        {availableViews(tabContext).map(view => <div key={view.id} hidden={viewShown !== view.id}>
          {openedViews[view.id] && <ErrorBoundary scope={view.label || '화면'} resetKey={`${user.uid}-${view.id}`}>
            <Suspense fallback={viewLoading}>{panels[view.id]()}</Suspense>
          </ErrorBoundary>}
        </div>)}
      </main>
      {goalOpen && <Suspense fallback={null}><LearningGoalDialog learning={learning} onClose={closeGoal} /></Suspense>}
      {coachMarks.map(mark => <CoachBubble key={mark.text} mark={mark} />)}
      {shownIntro && <FeatureIntro intro={shownIntro} onGo={() => { activateView(shownIntro.view); nextIntro(); }} onClose={nextIntro} />}
      {isWebApp && <MobileNav current={mobilePage === 'service' ? mobileRoute.back || 'home' : mobilePage} onNavigate={page => setMobileRoute({ page })} />}
    </div>
  );
}

export default App;
