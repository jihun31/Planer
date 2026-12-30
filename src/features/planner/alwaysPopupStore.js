import { useSyncExternalStore } from 'react';

// 타이머 팝업 '항상'(timerPreferences.useTimerPopupMode)이 쓰는 값(메모리, 최근 활동만 이 기기에 저장).
// - 다음 활동 목록: 기록 화면(PlannerTab)이 정지 후 창과 같은 배지 묶음을 올린다 → App의 useAlwaysTimerPopup이 팝업에 보낸다.
// - 정지 후 요청: 팝업에서 타이머를 정지했거나 휴식을 마치고 '다른 활동'을 고르면 올린다 → 팝업이 다음 활동 칸을 펼친다.
//   { key, uid, finished: { name, color, seconds, activityId } | null, rest: { minutes, returnActivityId } | null } 또는 null
//   저장을 기다리는 동안 계정이 바뀔 수 있으므로 정지한 계정(uid)의 팝업에만 보이고, 계정이 바뀌면 버린다.
// - 최근 활동: 타이머로 시작한 활동(기록·통제)을 최근 것부터 → 멈춤 팝업의 바로 시작 버튼.
let groups = null;
let prompt = null;
let promptUid = null; // 지금 로그인한 계정
const listeners = new Set();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function publishSwitchGroups(next) {
  groups = next;
  notify();
  return () => {
    if (groups !== next) return;
    groups = null;
    notify();
  };
}

export function openAlwaysPrompt(uid) {
  promptUid = uid;
  prompt = null;
  notify();
}

export function setAlwaysPrompt(uid, next) {
  if (uid !== promptUid) return;
  prompt = next ? { ...next, uid, key: `${Date.now()}:${Math.random()}` } : null;
  notify();
}

const recentKey = uid => `planer:timer-recent:${uid}`;
let recentCache = { uid: null, raw: null, list: [] };
function readRecent(uid) {
  let raw = null;
  try { raw = uid ? window.localStorage.getItem(recentKey(uid)) : null; } catch { /* 저장소를 못 쓰면 최근 활동 없이 */ }
  if (recentCache.uid === uid && recentCache.raw === raw) return recentCache.list;
  let list = [];
  try { list = JSON.parse(raw) ?? []; } catch { /* 깨진 값은 버린다 */ }
  list = Array.isArray(list) ? list.filter(item => (item?.view === 'planner' || item?.view === 'control') && typeof item.id === 'string') : [];
  recentCache = { uid, raw, list };
  return list;
}

// 타이머를 시작한 활동을 최근 목록 맨 앞에 둔다(같은 활동은 한 번만, 5개까지).
export function recordRecentActivity(uid, view, id) {
  if (!uid || !id) return;
  const list = [{ view, id }, ...readRecent(uid).filter(item => !(item.view === view && item.id === id))].slice(0, 5);
  try { window.localStorage.setItem(recentKey(uid), JSON.stringify(list)); } catch { return; }
  notify();
}

export const useSwitchGroups = () => useSyncExternalStore(subscribe, () => groups, () => null);
export const useAlwaysPrompt = uid => useSyncExternalStore(subscribe, () => (prompt?.uid === uid ? prompt : null), () => null);
export const useRecentActivities = uid => useSyncExternalStore(subscribe, () => readRecent(uid), () => []);
