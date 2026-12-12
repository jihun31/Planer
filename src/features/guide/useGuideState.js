import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { readGuideState } from './startGuide.mjs';

const changeEvent = 'planer:guide-state';
function subscribe(onChange) {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener('storage', onChange);
  return () => { window.removeEventListener(changeEvent, onChange); window.removeEventListener('storage', onChange); };
}

// 계정별 안내 진행 상태(시작 체크리스트·키 힌트·기능 소개). 이 기기에만 저장한다.
export function useGuideState(uid) {
  const key = uid ? `planer:guide:${uid}` : null;
  const read = () => { try { return key ? window.localStorage.getItem(key) : null; } catch { return null; } };
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const state = useMemo(() => readGuideState(raw), [raw]);
  // patch의 값만 바꿔 저장한다(여러 곳에서 서로 다른 항목을 바꿔도 남는다).
  const update = useCallback(patch => {
    if (!key) return;
    try {
      window.localStorage.setItem(key, JSON.stringify({ ...readGuideState(window.localStorage.getItem(key)), ...patch }));
      window.dispatchEvent(new Event(changeEvent));
    } catch { /* 저장소를 못 쓰면 이번 실행에서만 보인다 */ }
  }, [key]);
  return [state, update];
}
