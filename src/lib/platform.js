// 실행 환경 구분 (docs/web-app.md).
// - PC 앱(Electron): preload(electron/preload.cjs)가 window.electronAPI를 넣어 준다. 창·파일·Windows 알림은 이 통로로 한다.
// - 휴대폰 웹앱: `npm run build:web`(vite --mode web)으로 만든 배포본. PC 전용 기능은 숨기거나 웹 방식으로 대신한다.
// - 그 밖의 브라우저(개발 서버, 화면 테스트)는 예전처럼 동작한다. 웹앱 전용 화면은 isWebApp일 때만 보인다.

/** PC 앱의 Electron 통로. 브라우저에서는 null */
export function desktopApi() {
  return (typeof window !== 'undefined' && window.electronAPI) || null;
}

/** 휴대폰 웹앱 배포본인지 (빌드할 때 정해진다) */
export const isWebApp = import.meta.env?.MODE === 'web';

/** iPhone·iPad (iPadOS는 Mac처럼 보이므로 터치 지원으로 가린다) */
export function isIos() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** 홈 화면에 추가한 앱으로 열었는지 */
export function isStandalone() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone);
}

/** 휴대폰·태블릿 브라우저인지 (로그인 방식을 고를 때 쓴다) */
export function isMobileBrowser() {
  if (typeof navigator === 'undefined') return false;
  return isIos() || /Android|Mobi/i.test(navigator.userAgent);
}

// 알림을 눌러 열 화면(App.jsx의 보기 id). 주소의 ?open= 과 서비스 워커 메시지로 받는다.
const OPENABLE_VIEWS = new Set(['checkin', 'groups']);

/** 웹앱 주소에 담겨 온 열 화면을 꺼내고 주소에서 지운다 */
export function takeOpenViewFromUrl() {
  if (!isWebApp || typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const view = url.searchParams.get('open');
  if (!view) return null;
  url.searchParams.delete('open');
  window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  return OPENABLE_VIEWS.has(view) ? view : null;
}

/** 이미 열린 웹앱에서 알림을 눌렀을 때 서비스 워커가 보내는 '화면 열기' 요청. 해제 함수를 돌려준다 */
export function onOpenViewRequest(callback) {
  if (!isWebApp || typeof navigator === 'undefined' || !navigator.serviceWorker) return undefined;
  const listener = event => {
    const view = event.data?.type === 'planer:open' ? event.data.view : null;
    if (OPENABLE_VIEWS.has(view)) callback(view);
  };
  navigator.serviceWorker.addEventListener('message', listener);
  return () => navigator.serviceWorker.removeEventListener('message', listener);
}
