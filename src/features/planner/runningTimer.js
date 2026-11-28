import { useSyncExternalStore } from 'react';

// 실행 중인 타이머의 시작 시각(메모리에만). 타이머 기록은 정지할 때 저장되므로,
// 아침 도착 화면이 지금 돌고 있는 첫 활동도 도착으로 보이게 한다.
const running = new Map(); // owner → { uid, startTs }
const listeners = new Set();
const notify = () => listeners.forEach(listener => listener());

export function publishRunningTimer(uid, startTs) {
  const owner = Symbol('running-timer');
  running.set(owner, { uid, startTs });
  notify();
  return () => { running.delete(owner); notify(); };
}

function earliestStart(uid) {
  let earliest = null;
  for (const entry of running.values()) {
    if (entry.uid === uid && (earliest === null || entry.startTs < earliest)) earliest = entry.startTs;
  }
  return earliest;
}

const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener); };

export const useRunningTimerStart = uid => useSyncExternalStore(subscribe, () => earliestStart(uid), () => null);
