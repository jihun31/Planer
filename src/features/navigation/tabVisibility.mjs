import { DEFAULT_HIDDEN_VIEW_IDS, HIDEABLE_VIEW_IDS, normalizeTabOrder } from './appTabs.mjs';

// 숨길 수 있는 보기(appTabs.mjs의 hideable)마다 표시 여부를 읽는다. 값이 없거나 깨졌으면 기본값(hiddenByDefault만 숨김)이다.
export function readTabVisibility(value) {
  let data = null;
  try { data = JSON.parse(value); } catch { /* 기본값 사용 */ }
  return Object.fromEntries(HIDEABLE_VIEW_IDS.map(id => [id, typeof data?.[id] === 'boolean' ? data[id] : !DEFAULT_HIDDEN_VIEW_IDS.includes(id)]));
}

// 저장된 탭 순서(탭 id 배열)를 읽는다. 값이 없거나 깨졌으면 기본 순서다.
export function readTabOrder(value) {
  let data = null;
  try { data = JSON.parse(value); } catch { /* 기본값 사용 */ }
  return normalizeTabOrder(data);
}
