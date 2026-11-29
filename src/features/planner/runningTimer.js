import { useSyncExternalStore } from 'react';

// 실행 중인 타이머의 시작 시각 및 학습 활동 정보(메모리에만).
// - 아침 도착·펫 화면: useRunningTimerStart(uid)로 첫 활동 시작 시각을 읽는다.
// - 친구 그룹 실시간 공부 현황: useRunningStudyTimer(uid)로 학습 타이머(!control)만 읽는다.
const running = new Map(); // owner → { uid, startTs, kind, activityId, activityName, activityColor }
const listeners = new Set();
let cachedStudyUid = null;
let cachedStudySnapshot = null;
const notify = () => {
  cachedStudyUid = null;
  cachedStudySnapshot = null;
  listeners.forEach((listener) => listener());
};

export function publishRunningTimer(uid, startTs, meta = null) {
  const owner = Symbol('running-timer');
  running.set(owner, {
    uid,
    startTs,
    kind: meta?.kind || 'study',
    activityId: meta?.activityId ?? null,
    activityName: meta?.activityName || '',
    activityColor: meta?.activityColor || '',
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
      })
    : null;
  return cachedStudySnapshot;
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useRunningTimerStart = (uid) => useSyncExternalStore(subscribe, () => earliestStart(uid), () => null);
export const useRunningStudyTimer = (uid) => useSyncExternalStore(subscribe, () => activeStudyTimer(uid), () => null);
