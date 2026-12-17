import { useSyncExternalStore } from 'react';

const changeEvent = 'planer:timer-preferences';
function subscribe(onChange) {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function useBooleanPreference(key, fallback) {
  const enabled = useSyncExternalStore(subscribe, () => {
    try {
      const value = key ? window.localStorage.getItem(key) : null;
      if (value === 'true') return true;
      if (value === 'false') return false;
      return fallback;
    } catch { return fallback; }
  }, () => fallback);
  const setEnabled = value => {
    if (!key || typeof value !== 'boolean') throw new Error('Invalid timer preference');
    window.localStorage.setItem(key, String(value));
    window.dispatchEvent(new Event(changeEvent));
  };
  return [enabled, setEnabled];
}

// 정해진 값 중 하나를 고르는 설정. 저장한 값이 없거나 이상하면 fallback(key)를 쓴다.
function useChoicePreference(key, choices, fallback) {
  const value = useSyncExternalStore(subscribe, () => {
    try {
      const saved = key && window.localStorage.getItem(key);
      return choices.includes(saved) ? saved : fallback(key);
    } catch { return fallback(null); }
  }, () => fallback(null));
  const setValue = next => {
    if (!key || !choices.includes(next)) throw new Error('Invalid timer preference');
    window.localStorage.setItem(key, next);
    window.dispatchEvent(new Event(changeEvent));
  };
  return [value, setValue];
}

// 타이머 팝업: 'off' 끔 · 'run' 타이머가 돌 때만(기본) · 'always' 항상(멈춰 있어도 떠 있고, 정지하면 팝업에서 다음 활동을 고른다).
// 창 설정은 이 기기·계정에 속하고 기록 이력과는 따로 둔다. 예전 켜기/끄기 값(planer:timer-popup)은 run/off로 읽는다.
// electron/main.js와 previews/always-popup-timer.html도 같은 세 값을 쓴다.
export function useTimerPopupMode(uid) {
  return useChoicePreference(uid ? `planer:timer-popup-mode:${uid}` : null, ['off','run','always'],
    () => {
      try { return uid && window.localStorage.getItem(`planer:timer-popup:${uid}`) === 'false' ? 'off' : 'run'; }
      catch { return 'run'; }
    });
}

export function useStudyGapPreference(uid) {
  return useBooleanPreference(uid ? `planer:study-gap-control:${uid}` : null, false);
}

// 팝업 자리: 왼쪽 위(top-left)·오른쪽 위(top-right)·왼쪽 아래(left)·오른쪽 아래(right, 기본). electron/main.js도 같은 값을 받는다.
export function useTimerPopupPosition(uid) {
  return useChoicePreference(uid ? `planer:timer-popup-position:${uid}` : null, ['left','right','top-left','top-right'], () => 'right');
}

// 타이머 팝업을 콤팩트한 크기로 표시한다. 기본은 끔.
export function useTimerCompactPreference(uid) {
  return useBooleanPreference(uid ? `planer:timer-compact:${uid}` : null, false);
}
