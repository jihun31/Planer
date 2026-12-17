import { useEffect, useRef, useState } from 'react';
import { useTimerCompactPreference, useTimerPopupPosition } from './timerPreferences';

// 타이머 팝업 우클릭 메뉴(electron/timer-menu.cjs)와 이어지는 앱 쪽(PC 앱만).
// - 메뉴에서 고른 자리·최소화를 설정에 저장한다(팝업에는 main이 바로 반영했다) → App의 useTimerPopupMenu
// - '팝업 숨기기'로 숨긴 동안 타이머 칸에 '팝업 다시 띄우기'를 보인다 → usePopupHidden, showPopupAgain
export function useTimerPopupMenu(uid) {
  const [, setPosition] = useTimerPopupPosition(uid);
  const [, setCompact] = useTimerCompactPreference(uid);
  const latest = useRef(null);
  latest.current = { setPosition, setCompact };
  useEffect(() => {
    if (!uid) return undefined;
    return window.electronAPI?.onTimerPopupLook?.(look => {
      try {
        if (typeof look?.position === 'string') latest.current.setPosition(look.position);
        if (typeof look?.compact === 'boolean') latest.current.setCompact(look.compact);
      } catch { /* 저장소를 못 쓰면 이번 팝업에만 반영된다 */ }
    });
  }, [uid]);
}

export function usePopupHidden() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onTimerPopupHidden) return undefined;
    let heard = false;
    const stop = api.onTimerPopupHidden(value => { heard = true; setHidden(value === true); });
    Promise.resolve(api.getTimerPopupHidden?.()).then(value => { if (!heard) setHidden(value === true); }).catch(() => {});
    return () => { heard = true; stop?.(); };
  }, []);
  return hidden;
}

export const showPopupAgain = () => window.electronAPI?.showTimerPopup?.();
