import { DEFAULT_HIDDEN_VIEW_IDS, HIDEABLE_VIEW_IDS, normalizeTabOrder } from './appTabs.mjs';

// 휴대폰 웹앱에서는 hiddenByDefault여도 처음부터 보인다(매체는 웹앱의 기본 바로가기다).
const WEB_APP_SHOWN_VIEW_IDS = ['media'];

// 숨길 수 있는 보기(appTabs.mjs의 hideable)마다 표시 여부를 읽는다. 값이 없거나 깨졌으면 기본값(hiddenByDefault만 숨김)이다.
export function readTabVisibility(value, webApp = false) {
  let data = null;
  try { data = JSON.parse(value); } catch { /* 기본값 사용 */ }
  const shownByDefault = id => !DEFAULT_HIDDEN_VIEW_IDS.includes(id) || (webApp && WEB_APP_SHOWN_VIEW_IDS.includes(id));
  return Object.fromEntries(HIDEABLE_VIEW_IDS.map(id => [id, typeof data?.[id] === 'boolean' ? data[id] : shownByDefault(id)]));
}

// 저장된 탭 순서(탭 id 배열)를 읽는다. 값이 없거나 깨졌으면 기본 순서다.
export function readTabOrder(value) {
  let data = null;
  try { data = JSON.parse(value); } catch { /* 기본값 사용 */ }
  return normalizeTabOrder(data);
}
