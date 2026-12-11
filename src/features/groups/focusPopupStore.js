import { useSyncExternalStore } from 'react';

// 같이 집중 세션 팝업을 화면 여러 곳이 함께 본다(메모리에만).
// - 세션: App의 세션 팝업(FocusSessionPopup)이 올린다 → 기록·통제 타이머의 떠 있는 카드, 휴식 카드, 같이 집중 화면이 읽는다.
//   { key, groupId, title, durationMin, endTs(이 기기 시각), hidden, hide(), show() } 또는 null
// - 진행 중: 참가한 세션이 진행 중이면 그 끝 시각(이 기기 시각), 아니면 null. 팝업 설정을 꺼도 올린다
//   → 타이머가 세션 중에 통제 자동 기록·다음 활동 창·휴식 연결을 끈다.
// - 휴식: 휴식 타이머가 켜져 있는 동안 올린다 → 세션 팝업이 휴식 카드와 겹쳐 뜨지 않게.
let session = null;
let liveEnd = null;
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

export function setFocusLiveEnd(next) {
  if (liveEnd === next) return;
  liveEnd = next;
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
export const useFocusLiveEnd = () => useSyncExternalStore(subscribe, () => liveEnd, () => null);
export const useRestActive = () => useSyncExternalStore(subscribe, () => restCount > 0, () => false);
