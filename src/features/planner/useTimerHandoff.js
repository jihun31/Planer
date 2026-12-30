import { useCallback, useEffect, useRef, useState } from 'react';
import { restTimer } from '../../components/planner/restTimer';

// 기록·통제 타이머 화면 사이에서 일을 넘겨 주는 연결(타이머 정지 뒤 다음 활동, 휴식 시작·복귀, 같이 집중 팝업의 시작).
// 넘기는 값에는 계정(uid)을 함께 담아, 계정이 바뀐 뒤에는 이전 계정의 값이 새 계정 화면에 가지 않게 한다.
// viewShown은 지금 보이는 보기, activateView·openView(보기 id)는 화면을 옮기거나 붙이기만 한다.
export function useTimerHandoff({ uid, viewShown, activateView, openView, controlVisible }) {
  const [restTarget, setRestTarget] = useState(null);
  useEffect(() => { setRestTarget(null); }, [uid]);
  useEffect(() => {
    if (uid && controlVisible && restTimer.read(uid).session) activateView('control');
  }, [uid, controlVisible, activateView]);

  // 타이머 정지 후 고른 다음 활동을 그 활동의 화면(기록·통제) 타이머에서 시작한다.
  // 시간 관리 탭을 보고 있었다면 그 화면으로 옮기고, 다른 탭이면 화면은 그대로 두고 타이머만 붙인다.
  // activate: 팝업에서 고른 경우. 앱이 내려가 있으니 그 화면으로 옮겨 둔다(빈 시간 기록 창이 숨은 탭에 뜨지 않게).
  const [timerSwitch, setTimerSwitch] = useState(null);
  useEffect(() => { setTimerSwitch(null); }, [uid]);
  const switchTimer = (view, activityId, { activate = false } = {}) => {
    setTimerSwitch({ uid, view, activityId });
    if (activate || viewShown === 'planner' || viewShown === 'control') activateView(view);
    else openView(view);
  };
  // 앱이 꺼지며 남은 타이머를 원래 화면에서 이어서 켠다(TimerRecovery). 켜지 못하면 onFail을 부른다.
  const resumeTimer = (timer, onFail) => {
    const view = timer.control ? 'control' : 'planner';
    setTimerSwitch({ uid, view, resume: timer, onFail });
    activateView(view);
  };
  // 다음 활동 창은 정지한 타이머의 화면 안에 있으므로, 창이 뜰 때 그 화면(기록 타이머면 기록 탭)으로 옮긴다.
  // 창은 기록을 저장한 뒤에 뜨므로, 그사이 화면이 바뀌었을 수 있다(예: 같이 집중 화면). 그때의 화면이 아니라 지금 화면과 비교한다.
  // 숨은 탭 안에 모달 창이 열리면 보이지 않은 채 앱 전체 클릭을 막는다.
  const viewShownRef = useRef(viewShown);
  useEffect(() => { viewShownRef.current = viewShown; }, [viewShown]);
  const showTimerPrompt = view => { if (viewShownRef.current !== view) activateView(view); };
  const switchTargetFor = view => timerSwitch?.uid === uid && timerSwitch?.view === view ? timerSwitch : null;

  // 기록 타이머를 정지한 뒤 다음 활동 창에서 "휴식 시작 (N분)"을 누르면 통제 화면의 휴식 타이머에서 시작한다(Flowtime 연결).
  const [flowRest, setFlowRest] = useState(null);
  useEffect(() => { setFlowRest(null); }, [uid]);
  const startFlowRest = request => {
    setFlowRest({ uid, ...request });
    if (viewShown === 'planner' || viewShown === 'control') activateView('control');
    else openView('control');
  };

  // 같이 집중 세션 팝업의 '시작': 기록 타이머의 기존 시작 경로로 켠다(보던 화면은 그대로, 빈 시간 기록 창은 건너뜀).
  const startFromFocusPopup = useCallback(activityId => {
    if (!uid) return;
    setTimerSwitch({ uid, view: 'planner', activityId, quick: true });
    openView('planner');
  }, [uid, openView]);
  const resumeAfterRest = activityId => {
    setRestTarget({ uid, activityId });
    activateView('planner');
  };
  return { restTarget: restTarget?.uid === uid ? restTarget : null, flowRest: flowRest?.uid === uid ? flowRest : null,
    switchTimer, resumeTimer, showTimerPrompt, switchTargetFor, startFlowRest, startFromFocusPopup, resumeAfterRest };
}
