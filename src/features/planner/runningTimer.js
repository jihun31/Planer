import { useEffect, useState, useSyncExternalStore } from 'react';

// 실행 중인 타이머의 시작 시각 및 학습 활동 정보(메모리에만).
// - 아침 도착·펫 화면: useRunningTimerStart(uid)로 첫 활동 시작 시각을 읽는다.
// - 친구 그룹 실시간 공부 현황: useRunningStudyTimer(uid)로 학습 타이머(!control)만 읽는다.
// - 활동별 펫: useRunningActivityId(uid)로 켜 둔 타이머(기록·통제)의 활동 id를 읽는다.
const running = new Map(); // owner → { uid, startTs, kind, activityId, activityName, activityColor, learningIncluded }
const listeners = new Set();
let cachedStudyUid = null;
let cachedStudySnapshot = null;
const notify = () => {
  cachedStudyUid = null;
  cachedStudySnapshot = null;
  listeners.forEach((listener) => listener());
  // 앱을 끄면 켜 둔 타이머가 멈춘다. 설치 스크립트의 종료 요청을 거절할 수 있게 PC 앱에 알린다.
  reportRunning();
};
// 정지했지만 아직 저장하지 못한 기록도 앱을 끄면 사라지므로 켜 둔 타이머처럼 센다.
// 기기에는 저장했지만 서버가 아직 받지 않은 기록(unsynced)은 앱을 꺼도 남으므로 창을 닫을 때 묻지 않는다. 설치 종료만 전처럼 전송을 기다린다.
const held = { unsaved: 0, unsynced: 0 };
const reportRunning = () => globalThis.window?.electronAPI?.setTimerRunning?.(running.size > 0 || held.unsaved > 0, held.unsynced > 0);

function hold(kind) {
  held[kind] += 1;
  reportRunning();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held[kind] -= 1;
    reportRunning();
  };
}
// 정지한 타이머의 기록을 저장하는 동안 잡아 두고, 저장이 끝나면 돌려받은 함수로 놓는다.
export const holdUnsavedTimer = () => hold('unsaved');
// 기기에 저장한 기록을 서버가 받을 때까지 잡아 둔다.
export const holdUnsyncedTimer = () => hold('unsynced');

// 앱이 꺼지며 남은 공부 타이머를 어떻게 할지 묻는 동안 올린다(그사이 레이드 기여도를 줄이지 않게).
let questions = 0;
export function publishTimerQuestion() {
  questions += 1;
  notify();
  return () => { questions -= 1; notify(); };
}

export function publishRunningTimer(uid, startTs, meta = null) {
  const owner = Symbol('running-timer');
  running.set(owner, {
    uid,
    startTs,
    kind: meta?.kind || 'study',
    activityId: meta?.activityId ?? null,
    activityName: meta?.activityName || '',
    activityColor: meta?.activityColor || '',
    // 직접 입력 활동의 "학습 기록에 포함" 선택(펫이 켜 둔 타이머 시간을 셀지 정할 때 쓴다).
    learningIncluded: meta?.learningIncluded,
  });
  notify();
  return () => {
    running.delete(owner);
    notify();
  };
}

function earliestStart(uid) {
  let earliest = null;
  for (const entry of running.values()) {
    if (entry.uid === uid && (earliest === null || entry.startTs < earliest)) earliest = entry.startTs;
  }
  return earliest;
}

function activeStudyTimer(uid) {
  if (cachedStudyUid === uid) return cachedStudySnapshot;
  let picked = null;
  for (const entry of running.values()) {
    if (entry.uid !== uid || entry.kind !== 'study') continue;
    if (!picked || entry.startTs < picked.startTs) picked = entry;
  }
  cachedStudyUid = uid;
  cachedStudySnapshot = picked
    ? Object.freeze({
        startTs: picked.startTs,
        activityId: picked.activityId,
        activityName: picked.activityName,
        activityColor: picked.activityColor,
        learningIncluded: picked.learningIncluded,
      })
    : null;
  return cachedStudySnapshot;
}

// 켜 둔 타이머 중 가장 먼저 시작한 것의 활동 id(직접 입력이거나 타이머가 없으면 null). 문자열이라 따로 캐시하지 않는다.
function runningActivityId(uid) {
  let picked = null;
  for (const entry of running.values()) {
    if (entry.uid === uid && (!picked || entry.startTs < picked.startTs)) picked = entry;
  }
  return picked?.activityId ?? null;
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// 켜 둔 타이머가 지난 분(내림). 1분이 바뀔 때만 다시 그린다. 타이머가 없으면 0.
export function useTimerElapsedMinutes(startTs) {
  const [state, setState] = useState({ startTs: null, minutes: 0 });
  useEffect(() => {
    if (!Number.isFinite(startTs)) return undefined;
    const refresh = () => {
      const minutes = Math.max(0, Math.floor((Date.now() - startTs) / 60000));
      setState(prev => (prev.startTs === startTs && prev.minutes === minutes ? prev : { startTs, minutes }));
    };
    refresh();
    const timer = setInterval(refresh, 5000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [startTs]);
  return Number.isFinite(startTs) && state.startTs === startTs ? state.minutes : 0;
}

export const useTimerQuestionOpen = () => useSyncExternalStore(subscribe, () => questions > 0, () => false);
export const useRunningTimerStart = (uid) => useSyncExternalStore(subscribe, () => earliestStart(uid), () => null);
export const useRunningStudyTimer = (uid) => useSyncExternalStore(subscribe, () => activeStudyTimer(uid), () => null);
export const useRunningActivityId = (uid) => useSyncExternalStore(subscribe, () => runningActivityId(uid), () => null);
