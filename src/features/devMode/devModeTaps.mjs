// 숨은 개발자 모드 켜고 끄기: 설정 창 제목을 7번 연달아 누른다(docs/intent/2026-12-08_개발자-모드-깨우기.md).
export const DEV_MODE_TAPS = 7;
export const DEV_MODE_TAP_GAP_MS = 1000;

/** 누른 횟수 세기. 앞 탭에서 1초가 지나면 처음부터 센다. 7번째에 toggle=true를 돌려주고 다시 0부터 센다. */
export function nextDevModeTap(prev, nowMs) {
  const count = prev && prev.count > 0 && nowMs - prev.atMs <= DEV_MODE_TAP_GAP_MS ? prev.count + 1 : 1;
  if (count >= DEV_MODE_TAPS) return { count: 0, atMs: nowMs, toggle: true };
  return { count, atMs: nowMs, toggle: false };
}
