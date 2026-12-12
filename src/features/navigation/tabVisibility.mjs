import { DEFAULT_TAB_ORDER, HIDEABLE_IDS, LEGACY_HIDDEN_IDS, LEGACY_TAB_ORDER, NEW_ACCOUNT_SHOWN_IDS, allViews, normalizeTabOrder } from './appTabs.mjs';

// 이 시각 이후에 만든 계정은 기록만 켠 채로 시작한다. 그 전 계정은 저장한 설정이 없어도 예전 기본값을 그대로 쓴다.
const NEW_ACCOUNT_SINCE = Date.parse('2026-12-12T00:00:00+09:00');
/** Firebase 사용자(metadata.creationTime)가 새 계정인지 */
export const isNewAccount = user => Date.parse(user?.metadata?.creationTime ?? '') >= NEW_ACCOUNT_SINCE;

// 휴대폰 웹앱에서는 예전 계정이면 hiddenByDefault여도 처음부터 보인다(매체는 웹앱의 기본 바로가기다).
const WEB_APP_SHOWN_IDS = ['media'];

// 켜고 끌 수 있는 항목(appTabs.mjs의 HIDEABLE_IDS)마다 표시 여부를 읽는다. 값이 없거나 깨졌으면 기본값이다.
// 기본값: 새 계정은 학습 기록(shownForNewAccount)만 켜지고 나머지는 꺼짐, 예전 계정은 hiddenByDefault만 꺼짐. defaultFrom이 있는 보기는 그 보기의 값을 따른다.
export function readTabVisibility(value, { webApp = false, newAccount = false } = {}) {
  let data = null;
  try { data = JSON.parse(value); } catch { /* 기본값 사용 */ }
  const shownByDefault = id => newAccount
    ? NEW_ACCOUNT_SHOWN_IDS.includes(id)
    : !LEGACY_HIDDEN_IDS.includes(id) || (webApp && WEB_APP_SHOWN_IDS.includes(id));
  const saved = id => typeof data?.[id] === 'boolean' ? data[id] : null;
  const result = Object.fromEntries(HIDEABLE_IDS.map(id => [id, saved(id) ?? shownByDefault(id)]));
  for (const view of allViews()) if (view.defaultFrom && saved(view.id) === null) result[view.id] = result[view.defaultFrom];
  return result;
}

// 저장된 탭 순서(탭 id 배열)를 읽는다. 값이 없거나 깨졌으면 기본 순서다.
// 저장한 순서가 없으면 새 계정은 기본 순서, 예전 계정은 예전 기본 순서를 쓴다.
export function readTabOrder(value, newAccount = false) {
  let data = null;
  try { data = JSON.parse(value); } catch { /* 기본값 사용 */ }
  return normalizeTabOrder(data, newAccount ? DEFAULT_TAB_ORDER : LEGACY_TAB_ORDER);
}
