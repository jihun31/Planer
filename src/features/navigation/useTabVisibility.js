import { useMemo, useSyncExternalStore } from 'react';
import { isWebApp } from '../../lib/platform.js';
import { HIDEABLE_IDS } from './appTabs.mjs';
import { readTabVisibility } from './tabVisibility.mjs';

const changeEvent = 'planer:tab-visibility';
function subscribe(onChange) {
  window.addEventListener(changeEvent,onChange);
  window.addEventListener('storage',onChange);
  return () => {window.removeEventListener(changeEvent,onChange);window.removeEventListener('storage',onChange);};
}

// 계정별 기능 켜기·끄기. 이 기기에만 저장한다. newAccount면 저장한 값이 없는 항목은 꺼져 있다.
export function useTabVisibility(uid,newAccount = false) {
  const key = uid ? `planer:tab-visibility:${uid}` : null;
  const options = {webApp:isWebApp,newAccount};
  const read = () => {try {return key ? window.localStorage.getItem(key) : null;} catch {return null;}};
  const value = useSyncExternalStore(subscribe,read,() => null);
  // changes: { 항목 id: true/false } 여러 개를 한 번에 저장한다. 기본값으로 보이던 항목도 그대로 적어 둔다.
  const setVisible = changes => {
    const entries = Object.entries(changes ?? {});
    if (!key || !entries.length || entries.some(([id,visible]) => !HIDEABLE_IDS.includes(id) || typeof visible !== 'boolean')) throw new Error('Invalid tab preference');
    window.localStorage.setItem(key,JSON.stringify({...readTabVisibility(read(),options),...changes}));
    window.dispatchEvent(new Event(changeEvent));
  };
  return [useMemo(() => readTabVisibility(value,{webApp:isWebApp,newAccount}),[value,newAccount]),setVisible];
}
