import { useMemo, useSyncExternalStore } from 'react';
import { readShortcuts } from './mobileServices.mjs';

// 계정별 휴대폰 홈 바로가기. 탭 순서처럼 이 기기에만 저장한다.
const changeEvent = 'planer:mobile-shortcuts';
function subscribe(onChange) {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener('storage', onChange);
  return () => { window.removeEventListener(changeEvent, onChange); window.removeEventListener('storage', onChange); };
}

export function useMobileShortcuts(uid, newAccount = false) {
  const key = uid ? `planer:mobile-shortcuts:${uid}` : null;
  const read = () => { try { return key ? window.localStorage.getItem(key) : null; } catch { return null; } };
  const value = useSyncExternalStore(subscribe, read, () => null);
  // 저장하지 못하면(사생활 보호 모드 등) false를 돌려준다.
  const save = list => {
    if (!key || !Array.isArray(list)) throw new Error('Invalid shortcuts');
    try { window.localStorage.setItem(key, JSON.stringify(readShortcuts(JSON.stringify(list)))); }
    catch { return false; }
    window.dispatchEvent(new Event(changeEvent));
    return true;
  };
  return [useMemo(() => readShortcuts(value, newAccount), [value, newAccount]), save];
}
