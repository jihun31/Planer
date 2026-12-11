import { useSyncExternalStore } from 'react';

// 같이 집중 세션 팝업을 화면 여러 곳이 함께 본다(메모리에만).
// - 세션: App의 세션 팝업(FocusSessionPopup)이 올린다 → 기록·통제 타이머의 떠 있는 카드, 휴식 카드, 같이 집중 화면이 읽는다.
//   { key, groupId, title, durationMin, endTs(이 기기 시각), hidden, hide(), show() } 또는 null
// - 휴식: 휴식 타이머가 켜져 있는 동안 올린다 → 세션 팝업이 휴식 카드와 겹쳐 뜨지 않게.
let session = null;
let restCount = 0;
const listeners = new Set();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function setFocusPopup(next) {
  if (session === next) return;
  session = next;
  notify();
}

export function publishRestActive() {
  restCount += 1;
  notify();
  return () => {
    restCount -= 1;
    notify();
  };
}

export const useFocusPopup = () => useSyncExternalStore(subscribe, () => session, () => null);
export const useRestActive = () => useSyncExternalStore(subscribe, () => restCount > 0, () => false);
