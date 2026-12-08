import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { nextDevModeTap } from './devModeTaps.mjs';

// 숨은 개발자 모드. 계정과 상관없이 이 기기에만 저장한다.
const KEY = 'planer:dev-mode';
const changeEvent = 'planer:dev-mode';

function subscribe(onChange) {
  window.addEventListener(changeEvent, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function readDevMode() {
  try { return window.localStorage.getItem(KEY) === 'true'; } catch { return false; }
}

export function setDevMode(on) {
  if (on) window.localStorage.setItem(KEY, 'true');
  else window.localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(changeEvent));
}

export function useDevMode() {
  return useSyncExternalStore(subscribe, readDevMode, () => false);
}

/** 원래 있던 글자(설정 창 제목)에 붙이는 7번 누르기. tap을 onClick에 달고, notice는 잠깐 보일 안내 문구. */
export function useDevModeTaps() {
  const taps = useRef(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  const tap = () => {
    taps.current = nextDevModeTap(taps.current, Date.now());
    if (!taps.current.toggle) return;
    const on = !readDevMode();
    try {
      setDevMode(on);
      setNotice(on ? '🛠 개발자 모드 켜짐' : '개발자 모드 꺼짐');
    } catch {
      setNotice('개발자 모드를 저장하지 못했어요.');
    }
  };

  return { tap, notice };
}
