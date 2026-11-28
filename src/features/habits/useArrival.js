import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useLiveData } from '../../lib/useCollection';
import { subscribeAllBlocks } from '../planner/plannerService';
import { useRunningTimerStart } from '../planner/runningTimer';
import { arrivalDates, arrivalMonth, arrivalStreak, arrivalsByDate, parseTargetTime, plannerClock, readTarget,
  streakEarliest, withRunningStart } from './arrivalCore.mjs';

// 아침 도착 목표 시각. 이 기기·계정에만 저장하고, 바꾸면 지난 날까지 모두 새 목표로 판정한다.
const changeEvent = 'planer:arrival-target';
const keyFor = uid => (uid ? `planer:arrival-target:v1:${uid}` : null);
function subscribeTarget(onChange) {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener('storage', onChange);
  };
}
const readRaw = key => { try { return key ? window.localStorage.getItem(key) : null; } catch { return null; } };

export function useArrivalTarget(uid) {
  const key = keyFor(uid);
  const raw = useSyncExternalStore(subscribeTarget, () => readRaw(key), () => null);
  const target = readTarget(raw);
  const setTarget = time => {
    if (!key || parseTargetTime(time) === null) throw new Error('Invalid arrival target');
    window.localStorage.setItem(key, time);
    window.dispatchEvent(new Event(changeEvent));
  };
  return [target, setTarget];
}

// 1분마다 지금 시각(하루 기준)을 다시 읽는다. 새벽 5시를 넘기면 '오늘'도 바뀐다.
function useNowClock() {
  const [now, setNow] = useState(() => plannerClock(Date.now()));
  useEffect(() => {
    const timer = setInterval(() => setNow(plannerClock(Date.now())), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function useArrival(uid, year, month) {
  const now = useNowClock();
  const today = now.date;
  const [target] = useArrivalTarget(uid);
  const runningStart = useRunningTimerStart(uid);
  const [retry, setRetry] = useState(0);
  const dates = useMemo(() => arrivalDates(year, month, today), [year, month, today]);
  const scope = dates.join(',');
  const subscribe = useCallback((userId, cb, onError) => subscribeAllBlocks(userId, dates, cb, onError), [dates]);
  const blocks = useLiveData(uid, scope, subscribe, retry);
  const arrivals = useMemo(() => withRunningStart(arrivalsByDate(blocks.data), runningStart), [blocks.data, runningStart]);
  const input = { arrivals, target, today, nowMinutes: now.minutes };
  return {
    today,
    loading: blocks.loading,
    error: blocks.error,
    retry: () => setRetry(value => value + 1),
    todayArrival: arrivals.get(today) ?? null,
    todayTarget: target,
    streak: arrivalStreak({ ...input, earliest: streakEarliest(today) }),
    month: arrivalMonth({ ...input, year, month }),
  };
}
