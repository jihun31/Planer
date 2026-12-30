import { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { controlColor } from '../../features/planner/controlColors.mjs';
import { clockLabel, timerSegments } from '../../features/planner/scheduleTime.mjs';
import { COLORS, CUSTOM_ID, fmtElapsed } from './plannerDisplay.mjs';
import CustomActivityFields from './CustomActivityFields';
import { useTimerPopupMode, useTimerCompactPreference, useStudyGapPreference, useTimerPopupPosition } from '../../features/planner/timerPreferences';
import { recordRecentActivity, setAlwaysPrompt } from '../../features/planner/alwaysPopupStore';
import { flowRestMinutes } from '../../features/planner/flowtime.mjs';
import { prepareStudyGap } from '../../features/planner/studyGapService';
import StudyGapDialog from './StudyGapDialog';
import TimerSwitchDialog from './TimerSwitchDialog';
import { restTimer } from './restTimer';
import { holdUnsavedTimer, publishRunningTimer } from '../../features/planner/runningTimer';
import { sendTimerRecord, useTimerSaves } from '../../features/planner/timerSaves';
import { holdTimer, keepTimer, touchKeptTimer } from '../../features/planner/timerKeeper';
import { PetTimerGoal, PetTimerSlot } from '../pet/PetStatusCard';
import { petArtAt } from '../../features/pet/petModel.mjs';
import { timerPetSignature, useTimerPet } from '../../features/pet/useTimerPet';
import { useFocusLiveEnd, useFocusPopup } from '../../features/groups/focusPopupStore';
import { focusPopupClock, focusPopupView } from '../../features/groups/focusPopupModel.mjs';
import FocusPopupCard from './FocusPopupCard';
import { GUIDE_STOP_TIMER_EVENT } from '../../features/guide/startGuide.mjs';
import { showPopupAgain, usePopupHidden } from '../../features/planner/timerPopupWindow';

let activeTimerOwner = null;

// 휴대폰 웹앱의 집중 화면: 타이머를 시작하면 화면 전체로 열린다. 접어도 타이머는 계속 돌고, 정지하면 기존 저장 흐름을 탄다.
function TimerFocusScreen({ name, color, elapsed, startLabel, saving, onCollapse, onStop, session = null }) {
  const collapse = useRef(null);
  const latestCollapse = useRef(onCollapse);
  latestCollapse.current = onCollapse;
  useEffect(() => {
    collapse.current?.focus();
    const onKey = event => { if (event.key === 'Escape') latestCollapse.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return <section className="timer-focus" role="dialog" aria-modal="true" aria-label={`${name} 집중 화면`} style={{ '--timer-color': color }}>
    <header className="timer-focus-header">
      <span className="timer-focus-label"><span className="timer-pulse" style={{ background: color }} />기록 중</span>
      <button type="button" ref={collapse} className="btn-signout" onClick={onCollapse}>접기</button>
    </header>
    <div className="timer-focus-center">
      <h2 className="timer-focus-name">{name}</h2>
      <div className="timer-focus-clock">
        <span>경과 시간</span>
        <time className={`timer-focus-time${elapsed >= 3600 ? ' is-long' : ''}`}>{fmtElapsed(elapsed)}</time>
      </div>
      {startLabel && <p className="timer-focus-start">{startLabel} 시작</p>}
      {session && <p className="timer-focus-start">{session}</p>}
    </div>
    <button type="button" className="timer-btn timer-btn-stop timer-focus-stop" disabled={saving} onClick={onStop}>
      {saving ? '저장 중...' : '■ 정지 & 기록'}
    </button>
  </section>;
}

// 정지한 기록이 기기에만 있고 아직 서버로 가지 않았을 때의 안내(이 화면의 타이머만).
function QueuedSaveNote({ uid, control }) {
  const queued = useTimerSaves().some(item => item.uid === uid && item.status === 'queued' && item.data.control === control);
  return queued && <p role="status">기기에 저장했어요. 인터넷에 연결되면 보낼게요.</p>;
}

function TimerBlock({ uid, activities, allActivities, onSaveTimer, startActivityRef, control = false,
  restAvailable, returnActivities, onRestReturn, restTarget, switchGroups, onSwitch, switchTarget, onSwitchPrompt, onFlowRest, flowRestTarget, todayPlans, petProgress = null, timerPet = null,
  focusScreen = false }) {
  const [popupMode] = useTimerPopupMode(uid);
  const popupEnabled = popupMode !== 'off';
  const [compactEnabled] = useTimerCompactPreference(uid);
  const [popupPosition] = useTimerPopupPosition(uid);
  // 팝업 우클릭 메뉴의 '팝업 숨기기'로 숨긴 동안 정지 버튼 아래에 '팝업 다시 띄우기'를 보인다.
  const popupHidden = usePopupHidden();
  const [studyGapEnabled] = useStudyGapPreference(uid);
  // 기록 타이머를 정지하면 저장한 뒤 일한 시간에 맞춘 휴식을 통제 화면에서 바로 시작한다.
  const flowRestApplied = useRef(null);
  // 정지한 기록이 저장되면 다음 활동을 고르는 창을 띄운다. 팝업 '항상'에서 팝업의 ■ 정지로 멈췄으면 창 대신 팝업 안에 펼친다.
  const [switchPrompt, setSwitchPrompt] = useState(null);
  const promptAfterSave = useRef(null);
  const stopInPopup = useRef(false);
  const switchApplied = useRef(null);
  const [starting,setStarting] = useState(false);
  const [gap,setGap] = useState(null);
  const startRequest = useRef(null);
  const [sessionPopupEnabled, setSessionPopupEnabled] = useState(true);
  const timerOwner = useRef(Symbol('timer'));
  const [actId, setActId]             = useState('');
  const [customName, setCustomName]   = useState('');
  const [customColor, setCustomColor] = useState(COLORS[0]);
  const [customGroup, setCustomGroup] = useState('');
  const [customLearning, setCustomLearning] = useState(false);
  const [running, setRunning]         = useState(false);
  const [startTs, setStartTs]         = useState(null);
  const [elapsed, setElapsed]         = useState(0);
  const [saving, setSaving]           = useState(false);
  const [electronPopupOpen, setElectronPopupOpen] = useState(false);
  // 같이 집중 세션 팝업(App의 FocusSessionPopup이 올린다). 있으면 떠 있는 카드·항상 위 창이 세션 모양이 된다.
  const focusPopup = useFocusPopup();
  // 이 타이머가 도는 동안 본 마지막 세션의 끝 시각. 세션이 끝나며 팝업 정보가 사라져도(다음 세션 로비 등) 끝난 뒤의 정지로 본다.
  const runFocusEnd = useRef(null);
  useEffect(() => { if (running && focusPopup) runFocusEnd.current = focusPopup.endTs; }, [running, focusPopup]);
  // 참가한 세션이 진행 중에는 통제 자동 기록·정지 후 다음 활동 창(휴식 버튼 포함)을 쓰지 않는다.
  const focusLiveEnd = useFocusLiveEnd();
  const inFocusSession = ts => focusLiveEnd != null && ts < focusLiveEnd;
  // 세션 전에 떠 있던 다음 활동 창은 닫는다. 남겨 두면 같이 집중 화면으로 옮길 때 숨은 탭에서 클릭을 막는다.
  useEffect(() => { if (focusLiveEnd != null) setSwitchPrompt(null); }, [focusLiveEnd]);
  const popupOpening = useRef(false);
  // focusScreen(휴대폰 웹앱)일 때 집중 화면을 펼쳐 둘지. 시작하면 펼치고, 접기를 누르면 접는다.
  const [focusOpen, setFocusOpen] = useState(false);
  const handleStopRef = useRef(null);
  const releaseUnsaved = useRef(null);
  const stoppingRef   = useRef(false);
  const savingRef     = useRef(false);
  const sessionRef = useRef(null);
  const pendingSave = useRef(null);
  const [saveError, setSaveError] = useState('');
  const [desktopError, setDesktopError] = useState('');
  const isCustom = actId === CUSTOM_ID;
  const isElectron = typeof window !== 'undefined' && !!window.electronAPI;
  const alwaysPopup = popupMode === 'always' && isElectron && !focusScreen;
  // 팝업(항상 위 창·떠 있는 카드)의 펫 그림. 고른 활동에 정해 둔 펫(없으면 기본 펫)이고, 생활 타이머는 0단계 그림으로 고정한다.
  const buildPopupPet = useTimerPet(timerPet, control, actId);
  const sentPopupPet = useRef('none');
  // 휴식 타이머 팝업 펫: 생활 타이머처럼 0단계 그림. 휴식 활동이 목록에 있으면 그 활동의 펫·그림, 없으면 기본 펫.
  const restActivityId = control ? restTimer.findRest(activities)?.id ?? null : null;
  const buildRestPopupPet = useTimerPet(control ? timerPet : null, true, restActivityId);
  const rest = restTimer.useTimer({
    uid, enabled: control, popupPosition, popupCompact: compactEnabled, returnActivities, onSaveTimer, onReturn: onRestReturn,
    buildPet: startTs => buildRestPopupPet(startTs, { activityId: restActivityId }), floatEnabled: popupEnabled, always: alwaysPopup,
    lock: () => { activeTimerOwner = timerOwner.current; },
    unlock: () => { if (activeTimerOwner === timerOwner.current) activeTimerOwner = null; },
  });
  // 아침 도착·펫·친구 그룹 실시간 공부 현황이 실행 중 타이머를 볼 수 있게 알린다.
  useEffect(() => {
    if (!running || startTs === null) return undefined;
    const meta = sessionRef.current?.metadata;
    const activityName = meta?.activityId ? (meta.activityName || '') : (meta?.customName || '');
    const activityColor = meta?.activityId ? (meta.activityColor || '') : (meta?.customColor || '');
    const unpublish = publishRunningTimer(uid, startTs, {
      kind: control ? 'control' : 'study',
      activityId: meta?.activityId ?? null,
      activityName,
      activityColor,
      learningIncluded: meta?.learningIncluded,
    });
    // 앱이 갑자기 꺼져도 다시 켤 때 물을 수 있게 이 기기에 남기고, 켜져 있던 시각을 이어 적는다.
    const kept = { startTs, control, metadata: meta };
    const release = holdTimer(uid, kept);
    keepTimer(uid, kept);
    const touch = () => touchKeptTimer(uid, kept);
    const beat = setInterval(touch, 60000);
    document.addEventListener('visibilitychange', touch);
    return () => { unpublish(); clearInterval(beat); document.removeEventListener('visibilitychange', touch); release(); };
  }, [uid, running, startTs, control]);
  const defaultRest = restAvailable && !restTimer.findRest(activities);
  useEffect(() => () => {
    startRequest.current = null;
    if (activeTimerOwner === timerOwner.current) activeTimerOwner = null;
  }, []);

  const actMap    = useMemo(() => Object.fromEntries(allActivities.map(a => [a.id, a])), [allActivities]);
  useEffect(() => {
    if (!running && actId && actId !== CUSTOM_ID && !(defaultRest && actId === restTimer.optionId) &&
      !activities.some(a => a.id === actId)) setActId('');
  }, [activities, actId, running, defaultRest]);
  const curAct    = actMap[actId];
  const timerColor = isCustom ? (control ? controlColor(customGroup) : customColor) : (curAct?.color ?? '#6366f1');

  useEffect(() => {
    if (!running || startTs === null) return;
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTs) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [running, startTs]);

  // Electron: 팝업 창에서 정지 명령을 받으면 handleStop 실행
  useEffect(() => {
    if (!isElectron) return;
    // reveal: false면 팝업의 ■ 정지(앱을 띄우지 않음), 아니면 ✕(앱을 띄움)
    const cb = stop => {
      setElectronPopupOpen(false);
      stopInPopup.current = stop?.reveal === false;
      handleStopRef.current?.();
    };
    return window.electronAPI.onTimerStopped(cb);
  }, [isElectron]);

  // 설치 스크립트가 앱을 끄려 하면 지금까지 기록하고 정지한다. 저장이 끝나면 앱이 스스로 꺼진다.
  useEffect(() => {
    if (!isElectron) return undefined;
    return window.electronAPI.onStopTimersForQuit?.(() => handleStopRef.current?.({ prompt: false }));
  }, [isElectron]);
  useEffect(() => () => releaseUnsaved.current?.(), []);

  // 시작 체크리스트의 타이머 연습은 켠 뒤 바로 정지한다(기록 타이머만). 연습이라 다음 활동 창은 띄우지 않는다.
  useEffect(() => {
    if (control) return undefined;
    const stop = () => handleStopRef.current?.({ prompt: false });
    window.addEventListener(GUIDE_STOP_TIMER_EVENT, stop);
    return () => window.removeEventListener(GUIDE_STOP_TIMER_EVENT, stop);
  }, [control]);

  // resumed: 앱이 꺼지며 남은 타이머를 이어서 켤 때 그 타이머의 활동 정보. 시작했으면 true.
  const beginTimer = (ts = Date.now(), selectedActId = actId, resumed = null) => {
    const selectedIsCustom = selectedActId === CUSTOM_ID;
    const selectedActivity = actMap[selectedActId];
    const selectedColor = resumed ? resumed.activityColor || resumed.customColor : selectedIsCustom ? timerColor : (selectedActivity?.color ?? '#6366f1');
    if (running || saving || pendingSave.current || (sessionRef.current && !stoppingRef.current) || !selectedActId
      || (selectedIsCustom && !resumed && (!customName.trim() || (control && !customGroup)))) return false;
    if (activeTimerOwner && activeTimerOwner !== timerOwner.current) {
      setDesktopError('다른 탭의 타이머를 먼저 정지해 주세요.');
      return false;
    }
    activeTimerOwner = timerOwner.current;
    stoppingRef.current = false;
    setDesktopError('');
    sessionRef.current = {
      startTs: ts,
      metadata: resumed ?? (selectedIsCustom ? { activityId: null, customName: customName.trim(), customColor: selectedColor, ...(control ? { group: customGroup } : { learningIncluded: customLearning }) }
        : { activityId: selectedActId, activityName: selectedActivity?.name || '', activityColor: selectedColor, ...(control ? { group: selectedActivity?.group } : {}) }),
    };
    if (!selectedIsCustom) recordRecentActivity(uid, control ? 'control' : 'planner', selectedActId);
    setStartTs(ts);
    setElapsed(Math.max(0,Math.floor((Date.now() - ts) / 1000)));
    setSessionPopupEnabled(popupEnabled && !focusScreen);
    // 같이 집중 세션 중에 공부를 시작하면 같이 집중 화면으로 옮기므로(FocusSessionPopup) 집중 화면으로 덮지 않는다.
    setFocusOpen(focusScreen && !(!control && focusPopup && ts < focusPopup.endTs));
    setRunning(true);

    if (focusScreen) return true;
    if (popupEnabled && isElectron) {
      const actName = resumed ? resumed.activityName || resumed.customName : selectedIsCustom ? customName : (selectedActivity?.name ?? '');
      const pet = buildPopupPet(ts, sessionRef.current.metadata);
      sentPopupPet.current = timerPetSignature(pet);
      const data = { actName, color: selectedColor, startTs: ts, startLabel: clockLabel(ts), position: popupPosition, compact: compactEnabled, pet };
      const api = window.electronAPI;
      if (typeof api.startTimerPopup === 'function') {
        popupOpening.current = true;
        Promise.resolve().then(() => api.startTimerPopup(data)).finally(() => { popupOpening.current = false; }).then(result => {
          if (!result?.ok) {
            setDesktopError('별도 타이머 창을 열지 못했습니다. 앱을 다시 시작해 주세요.');
            return;
          }
          if (stoppingRef.current || sessionRef.current?.startTs !== ts) {
            api.closeTimerPopup();
            return;
          }
          setElectronPopupOpen(true);
        }).catch(() => setDesktopError('별도 타이머 창을 열지 못했습니다. 앱을 다시 시작해 주세요.'));
      } else {
        setDesktopError('데스크톱 연결이 끊겼습니다. 앱을 다시 시작해 주세요.');
      }
    } else if (popupEnabled && typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent)) {
      setDesktopError('데스크톱 연결이 끊겼습니다. 앱을 다시 시작해 주세요.');
    }
    return true;
  };
  // 앱이 꺼지며 남은 타이머를 그때의 시작 시각과 활동으로 이어서 켠다. 켜지 못하면 false.
  const resumeTimer = ({ startTs: ts, metadata }) => {
    if (rest.busy || startRequest.current) return false;
    const custom = metadata.activityId === null;
    if (!beginTimer(ts, custom ? CUSTOM_ID : metadata.activityId, metadata)) return false;
    setActId(custom ? CUSTOM_ID : metadata.activityId);
    if (custom) {
      setCustomName(metadata.customName); setCustomColor(metadata.customColor || COLORS[0]);
      setCustomGroup(metadata.group || ''); setCustomLearning(metadata.learningIncluded === true);
    }
    return true;
  };

  const cancelStart = () => {
    startRequest.current = null;setGap(null);setStarting(false);
    if (activeTimerOwner === timerOwner.current) activeTimerOwner = null;
  };
  const continueStart = () => {
    const request = startRequest.current;
    if (!request) return;
    startRequest.current = null;setGap(null);setStarting(false);
    request.begin();
  };
  const checkGap = async request => {
    if (!request || request.checking) return;
    request.checking = true;setGap(null);
    try {
      const result = await prepareStudyGap(uid,request.startTs);
      if (startRequest.current !== request) return;
      if (result) setGap(result);
      else continueStart();
    } catch {
      if (startRequest.current === request) setGap({error:true,startTs:request.startTs});
    } finally {request.checking = false;}
  };
  // skipGap: 같이 집중 세션 팝업의 '시작'. 빈 시간 기록 창은 숨은 메인 창에 떠서 시작을 막으므로 건너뛴다.
  const handleStart = (selectedActId = actId, { skipGap = false } = {}) => {
    const selectedIsCustom = selectedActId === CUSTOM_ID;
    const isRest = control && ((defaultRest && selectedActId === restTimer.optionId) || restTimer.isRestName(actMap[selectedActId]?.name));
    if (rest.active && isRest) { rest.open(); return; }
    if (rest.busy || startRequest.current || running || saving || pendingSave.current || (sessionRef.current && !stoppingRef.current) || !selectedActId
      || (!selectedIsCustom && !isRest && !activities.some(activity => activity.id === selectedActId))
      || (selectedIsCustom && (!customName.trim() || (control && !customGroup)))) return;
    if (activeTimerOwner && activeTimerOwner !== timerOwner.current) {
      setDesktopError('다른 탭의 타이머를 먼저 정지해 주세요.');return;
    }
    setActId(selectedActId);
    if (!selectedIsCustom) setCustomLearning(false);
    if (isRest) { rest.open(); return; }
    const ts = Date.now();
    if (control || !studyGapEnabled || skipGap || inFocusSession(ts)) {beginTimer(ts,selectedActId);return;}
    const request = {startTs:ts,begin:() => beginTimer(ts,selectedActId),checking:false};
    startRequest.current = request;activeTimerOwner = timerOwner.current;
    setStarting(true);setDesktopError('');
    void checkGap(request);
  };

  // 앱 안의 떠 있는 타이머를 별도 '항상 위' 창으로 옮기거나 다시 닫는다.
  const handlePopup = async () => {
    if (!isElectron) return;
    if (electronPopupOpen) {
      window.electronAPI.closeTimerPopup();
      setElectronPopupOpen(false);
      return;
    }
    const actName = isCustom ? customName : (curAct?.name ?? '');
    const activeStartTs = startTs;
    setDesktopError('');
    popupOpening.current = true;
    try {
      const pet = buildPopupPet(activeStartTs, sessionRef.current?.metadata);
      sentPopupPet.current = timerPetSignature(pet);
      const result = await window.electronAPI.openTimerPopup({ actName, color: timerColor, startTs: activeStartTs, startLabel, position: popupPosition, compact: compactEnabled, pet });
      if (!result?.ok) {
        setDesktopError('별도 타이머 창을 열지 못했습니다. 앱을 다시 시작해 주세요.');
        return;
      }
      if (stoppingRef.current || sessionRef.current?.startTs !== activeStartTs) {
        window.electronAPI.closeTimerPopup();
        return;
      }
      setElectronPopupOpen(true);
    } catch {
      setDesktopError('별도 타이머 창을 열지 못했습니다. 앱을 다시 시작해 주세요.');
    } finally {
      popupOpening.current = false;
    }
  };

  const handleStop = async ({ prompt = true } = {}) => {
    const inPopup = stopInPopup.current;
    stopInPopup.current = false;
    if (!running || startTs === null) return;
    if (stoppingRef.current) return;
    stoppingRef.current = true;
    if (activeTimerOwner === timerOwner.current) activeTimerOwner = null;

    const endTs = Date.now();
    setRunning(false);
    setFocusOpen(false);
    if (isElectron && electronPopupOpen) {
      window.electronAPI.closeTimerPopup();
      setElectronPopupOpen(false);
    }

    const session = sessionRef.current;
    // 정지 후 창 하나에서 휴식(기록 타이머를 5분 넘게 썼을 때)·다음 활동 배지·종료 중 하나를 고른다.
    // 같이 집중 세션이 끝난 뒤의 정지는 그 그룹의 같이 집중 화면이 뜨므로 이 창을 겹쳐 띄우지 않는다.
    const focusEnd = focusPopup?.endTs ?? runFocusEnd.current;
    runFocusEnd.current = null;
    const sessionEnded = focusEnd != null && endTs >= focusEnd;
    const restMinutes = !control && onFlowRest ? flowRestMinutes(endTs - session.startTs) : null;
    promptAfterSave.current = prompt && !sessionEnded && !inFocusSession(endTs) && (restMinutes || onSwitch) ? {
      name: session.metadata.activityName || session.metadata.customName || '',
      color: session.metadata.activityColor || session.metadata.customColor,
      seconds: Math.max(0, Math.floor((endTs - session.startTs) / 1000)),
      activityId: control ? null : session.metadata.activityId,
      inPopup: inPopup && alwaysPopup,
      rest: restMinutes ? { minutes: restMinutes, returnActivityId: session.metadata.activityId ?? undefined } : null,
    } : null;
    pendingSave.current = { startTs: session.startTs, control, segments: timerSegments(session.startTs, endTs), metadata: session.metadata };
    keepTimer(uid, pendingSave.current);
    const releaseSave = holdUnsavedTimer(), releaseKept = holdTimer(uid, pendingSave.current);
    releaseUnsaved.current = () => { releaseSave(); releaseKept(); };
    await savePending();
  };

  const savePending = async () => {
    if (!pendingSave.current || savingRef.current) return;
    savingRef.current = true;
    setSaving(true); setSaveError('');
    try {
      const queued = await sendTimerRecord(uid, pendingSave.current, onSaveTimer) === 'queued';
      if (pendingSave.current.metadata.activityId === null) setCustomLearning(false);
      pendingSave.current = null;
      releaseUnsaved.current?.();
      // 다른 탭에서 정지했으면 이 타이머의 탭으로 옮긴다. 숨은 탭 안에서 모달 창이 열리면 보이지 않은 채 앱 전체를 막는다.
      const next = promptAfterSave.current && { ...promptAfterSave.current, queued };
      promptAfterSave.current = null;
      if (next?.inPopup) setAlwaysPrompt({ finished: next, rest: next.rest });
      else if (next) { setSwitchPrompt(next); onSwitchPrompt?.(); }
    } catch {
      setSaveError('기록을 저장하지 못했습니다. 연결을 확인하고 다시 저장해 주세요.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  handleStopRef.current = handleStop;
  const handleStartRef = useRef(handleStart);
  handleStartRef.current = handleStart;
  const resumeTimerRef = useRef(resumeTimer);
  resumeTimerRef.current = resumeTimer;
  const restStartNowRef = useRef(rest.startNow);
  restStartNowRef.current = rest.startNow;

  useEffect(() => {
    if (!startActivityRef) return;
    const invoke = (...args) => handleStartRef.current(...args);
    startActivityRef.current = invoke;
    return () => {
      if (startActivityRef.current === invoke) startActivityRef.current = null;
    };
  }, [startActivityRef]);

  // 다음 활동 창에서 고른 활동을 이 타이머(기록 또는 통제)에서 시작한다. 활동 목록을 불러올 때까지 기다린다.
  useEffect(() => {
    if (!switchTarget || switchApplied.current === switchTarget || saving || pendingSave.current) return;
    if (switchTarget.resume) {
      switchApplied.current = switchTarget;
      if (!resumeTimerRef.current(switchTarget.resume)) switchTarget.onFail();
      return;
    }
    const builtinRest = switchTarget.activityId === restTimer.optionId;
    const ownRest = builtinRest ? restTimer.findRest(activities) : null;
    if (builtinRest ? !(ownRest || defaultRest) : !activities.some(activity => activity.id === switchTarget.activityId)) return;
    switchApplied.current = switchTarget;
    handleStartRef.current(ownRest ? ownRest.id : switchTarget.activityId, { skipGap: switchTarget.quick === true });
  }, [switchTarget, activities, defaultRest, saving]);

  // 기록 타이머에서 넘어온 휴식 요청을 받아 바로 시작한다. 다른 타이머가 돌고 있으면 건너뛴다.
  useEffect(() => {
    if (!control || !flowRestTarget || flowRestApplied.current === flowRestTarget) return;
    flowRestApplied.current = flowRestTarget;
    if (running || starting || saving || pendingSave.current || rest.busy
      || (activeTimerOwner && activeTimerOwner !== timerOwner.current)) return;
    restStartNowRef.current(flowRestTarget);
  }, [control, flowRestTarget, running, starting, saving, rest.busy]);

  const startLabel = running && startTs !== null ? clockLabel(startTs) : null;
  const runningName = (isCustom ? customName.trim() : curAct?.name) || '타이머';
  const pet = control ? null : petProgress;
  const popupPet = running && startTs !== null ? buildPopupPet(startTs, sessionRef.current?.metadata) : null;
  const popupPetSignature = timerPetSignature(popupPet);
  // 펫 설정·목표가 바뀌면(또는 그림 준비가 늦게 끝나면) 열려 있는 항상 위 창에 새 그림·일정만 보낸다.
  useEffect(() => {
    if (!electronPopupOpen || sentPopupPet.current === popupPetSignature) return;
    sentPopupPet.current = popupPetSignature;
    window.electronAPI?.updateTimerPet?.(popupPet);
  }, [electronPopupOpen, popupPetSignature, popupPet]);
  const floatArt = !compactEnabled && popupPet ? popupPet.arts[petArtAt(popupPet.schedule, startTs + elapsed * 1000).art] : null;
  // 같이 집중 세션 중에는 타이머 하나만 세션 모양으로 띄운다: Electron은 항상 위 창을 열어 두고(📌를 풀어도 다시 연다),
  // 웹은 떠 있는 카드를 세션 카드로 그린다(휴대폰 웹앱은 집중 화면을 접었을 때).
  const handlePopupRef = useRef(handlePopup);
  handlePopupRef.current = handlePopup;
  const sessionShown = Boolean(focusPopup) && running && startTs !== null;
  useEffect(() => {
    if (!isElectron || !sessionShown || !sessionPopupEnabled || electronPopupOpen || popupOpening.current || stoppingRef.current) return;
    void handlePopupRef.current();
  }, [isElectron, sessionShown, sessionPopupEnabled, electronPopupOpen]);
  const sessionNow = startTs + elapsed * 1000;
  const sessionView = sessionShown && !isElectron && (focusScreen ? popupEnabled && !focusOpen : sessionPopupEnabled)
    && !focusPopup.hidden ? focusPopupView({ ...focusPopup, now: sessionNow, timer: { name: runningName, color: timerColor, startTs } }) : null;
  const sessionLine = sessionShown ? (() => {
    const clock = focusPopupClock(focusPopup.endTs, sessionNow);
    return `🔥 ${focusPopup.title} · ${clock.ended ? `세션 끝 ${clock.text}` : `${clock.text} 남음`}`;
  })() : null;
  restTimer.useReturnTimer(restTarget, activities, activityId => {
    setActId(activityId);
    setCustomLearning(false);
    beginTimer(Date.now(), activityId);
  });

  return (
    <div
      className={`timer-block${running ? ' timer-running' : ''}`}
      style={running ? { '--timer-color': timerColor } : {}}
    >
      <div className="timer-header">
        {running ? <>
          <span className="timer-pulse" style={{ background: timerColor }} />
          <span className="timer-title timer-activity" title={runningName}>{runningName}</span>
          <span className="timer-since">{startLabel} 시작</span>
        </> : <span className="timer-title">⏱ 타이머</span>}
      </div>

      {/* 실행 중에는 활동을 바꿀 수 없으므로 선택창 대신 제목 줄에 활동 이름을 보여 준다. */}
      {!running && <select
        className="form-select-sm"
        style={{ width: '100%', ...(control && curAct ? { color: timerColor, fontWeight: 700 } : {}) }}
        value={actId}
        onChange={(e) => { setActId(e.target.value); if (e.target.value !== CUSTOM_ID) setCustomLearning(false); }}
        disabled={starting || rest.busy}
      >
        <option value="">활동 선택</option>
        {defaultRest && <option value={restTimer.optionId}>{restTimer.restName}</option>}
        {activities.map(a => <option key={a.id} value={a.id} style={control ? { color: a.color } : undefined}>{a.name}</option>)}
        <option value={CUSTOM_ID}>✏️ 직접 입력</option>
      </select>}

      {isCustom && !running && !starting && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <CustomActivityFields control={control} name={customName} onName={setCustomName} group={customGroup} onGroup={setCustomGroup}
            color={customColor} onColor={setCustomColor} learning={customLearning} onLearning={setCustomLearning}
            inputStyle={{ width: '100%', padding: '7px 9px', fontSize: '0.83rem' }} autoFocus />
        </div>
      )}

      <div className={`timer-display-row${pet ? ' has-pet' : ''}`}>
        {pet && <PetTimerSlot progress={pet} />}
        <div className="timer-display-col">
          <div className={`timer-display${elapsed >= 3600 ? ' is-long' : ''}`} style={running ? { color: timerColor } : {}}>
            {fmtElapsed(elapsed)}
          </div>
          {pet && <div className="pet-timer-stage">{pet.stage}단계 · {pet.stageName}</div>}
        </div>
      </div>

      {pet && <PetTimerGoal progress={pet} />}

      <button
        type="button"
        className={`timer-btn${running ? ' timer-btn-stop' : ' timer-btn-start'}`}
        style={running || actId ? { background: timerColor, borderColor: timerColor, color: '#fff' } : {}}
        disabled={!rest.active && (rest.busy || starting || saving || !!saveError || (!running && (!actId || (isCustom && (!customName.trim() || (control && !customGroup))))))}
        onClick={rest.active ? rest.open : running ? handleStop : () => handleStart()}
      >
        {rest.active ? '휴식 타이머 보기' : starting ? '시작 준비 중…' : saving ? '저장 중...' : running ? '■ 정지 & 기록' : '▶ 시작'}
      </button>

      {focusScreen && running && !focusOpen && <button type="button" className="btn-signout timer-focus-open" onClick={() => setFocusOpen(true)}>
        집중 화면 열기</button>}
      {popupHidden && <button type="button" className="timer-popup-show" onClick={showPopupAgain}>⧉ 팝업 다시 띄우기</button>}

      <QueuedSaveNote uid={uid} control={control} />
      {saveError && <p role="alert">{saveError}<button disabled={saving} onClick={savePending}>다시 저장</button></p>}
      {desktopError && <p role="alert">{desktopError}</p>}
      {starting && !gap && <div><p role="status">오늘의 이전 기록을 확인하는 중…</p>
        <button type="button" className="btn-signout" onClick={continueStart}>빈 시간 기록 건너뛰고 시작</button></div>}
      {gap && <StudyGapDialog key={`${gap.startTs}-${gap.error ? 'error' : 'ready'}`} uid={uid} gap={gap}
        onContinue={continueStart} onRetry={() => checkGap(startRequest.current)} onCancel={cancelStart} />}

      {sessionView && <FocusPopupCard view={sessionView} position={popupPosition} compact={compactEnabled} art={floatArt}
        saving={saving} onAction={handleStop} onHide={focusPopup.hide} />}

      {running && sessionPopupEnabled && !electronPopupOpen && !sessionShown && createPortal(
        <div className={`float-timer float-timer-${popupPosition}${compactEnabled ? ' float-timer-compact' : ''}${floatArt ? ' float-timer-pet' : ''}`} style={{ '--ft-color': timerColor }}>
          <div className="ft-header">
            <span className="ft-dot" style={{ background: timerColor }} />
            <span className="ft-name">{isCustom ? customName : (curAct?.name ?? '')}</span>
            {compactEnabled && <span className="ft-time" style={{ color: timerColor }}>{fmtElapsed(elapsed)}</span>}
            {isElectron && <button type="button" className="ft-pin" onClick={handlePopup} title="항상 위에 고정" aria-label="항상 위에 고정">📌</button>}
          </div>
          {floatArt ? <div className="ft-pet-row">
            <span className="ft-pet" style={{ width: floatArt.width }}><img src={floatArt.src} alt="" draggable={false} /></span>
            <div className="ft-pet-col">
              <div className="ft-time" style={{ color: timerColor }}>{fmtElapsed(elapsed)}</div>
              <button className="ft-stop" style={{ borderColor: timerColor, color: timerColor }}
                disabled={saving} onClick={handleStop}>
                {saving ? '저장 중...' : '■ 정지'}
              </button>
            </div>
          </div> : <>
            {!compactEnabled && <div className="ft-time" style={{ color: timerColor }}>{fmtElapsed(elapsed)}</div>}
            {!compactEnabled && startLabel && <div className="ft-start" style={{ color: timerColor }}>{startLabel} 시작</div>}
            <button className="ft-stop" style={{ borderColor: timerColor, color: timerColor }}
              disabled={saving} onClick={handleStop}>
              {saving ? '저장 중...' : '■ 정지'}
            </button>
          </>}
        </div>,
        document.body
      )}

      {focusScreen && running && focusOpen && createPortal(<TimerFocusScreen name={runningName} color={timerColor} elapsed={elapsed}
        startLabel={startLabel} saving={saving} onCollapse={() => setFocusOpen(false)} onStop={handleStop} session={sessionLine} />, document.body)}

      {switchPrompt && <TimerSwitchDialog finished={switchPrompt} groups={onSwitch ? switchGroups ?? [] : []}
        rest={switchPrompt.rest} plans={todayPlans} onClose={() => setSwitchPrompt(null)}
        onRest={request => { setSwitchPrompt(null); onFlowRest?.(request); }}
        onPick={(view, activityId) => { setSwitchPrompt(null); onSwitch(view, activityId); }} />}

      {rest.panel}
    </div>
  );
}

export default TimerBlock;
