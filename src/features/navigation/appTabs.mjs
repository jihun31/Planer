// 앱 탭 정의를 한 곳에 모은다. 탭을 추가할 때는 여기에 한 줄을 넣고 App.jsx의 panels에 화면을 연결한다.
// - 보기(view): 실제로 보이는 화면. 탭 안에 하위 화면(views)이 없으면 탭 id가 곧 보기 id다.
// - hideable: 설정에서 숨길 수 있는 보기. 저장 키는 보기 id라서 바꾸면 기존 숨김 설정이 사라진다.
// - hiddenByDefault: 설정에서 켜기 전까지는 숨긴다.
// - requires: 'discord'면 디스코드 연동 계정에만 보인다.
// - eager: 앱을 열 때 바로 그린다. 나머지는 처음 열 때 그린다.
// 배열 순서가 기본 탭 순서다. 사용자는 설정에서 순서를 바꿀 수 있다(탭 id로 저장).
export const APP_TABS = [
  { id: 'today', label: '📋 오늘 할 일', eager: true },
  { id: 'time', label: '🕐 시간 관리', views: [
    { id: 'planner', label: '기록' },
    { id: 'control', label: '통제', hideable: true },
  ] },
  { id: 'habits', label: '🔁 습관', views: [
    { id: 'habits', label: '습관', hideable: true, hiddenByDefault: true },
    { id: 'arrival', label: '아침 도착', hideable: true, hiddenByDefault: true },
  ] },
  { id: 'memo', label: '📝 메모', views: [
    { id: 'notes', label: '메모', hideable: true },
    { id: 'calendar', label: '캘린더', hideable: true },
  ] },
  // 남는 시간에 볼 것: 매체(채널)·작품·음악(MediaTab.jsx).
  { id: 'media', label: '🎈 여가', hideable: true, hiddenByDefault: true },
  { id: 'learning', label: '🌱 학습 기록', hideable: true, hiddenByDefault: true },
  { id: 'groups', label: '👥 친구 그룹', hideable: true },
  // 친구 그룹의 내 계획과(디스코드 연동 계정은) 돈까스 계획을 한 화면에서 인증한다(CheckInTab.jsx).
  { id: 'checkin', label: '🔥 인증', hideable: true },
];

export const HOME_VIEW = 'today';
export const DEFAULT_TAB_ORDER = APP_TABS.map(tab => tab.id);

// 하나의 탭으로 합쳐진 예전 탭 id. 저장된 순서에서 먼저 나온 자리를 합친 탭이 이어받는다.
const MERGED_TAB_IDS = { notes: 'memo', calendar: 'memo' };

// 저장된 순서를 정리한다. 모르는 id·중복은 버리고, 빠진 탭(나중에 추가된 탭 등)은
// 기본 순서에서 바로 앞에 있던 탭 뒤에 끼운다.
export function normalizeTabOrder(order) {
  const result = [];
  for (const saved of Array.isArray(order) ? order : []) {
    const id = MERGED_TAB_IDS[saved] ?? saved;
    if (DEFAULT_TAB_ORDER.includes(id) && !result.includes(id)) result.push(id);
  }
  DEFAULT_TAB_ORDER.forEach((id, index) => {
    if (result.includes(id)) return;
    const before = DEFAULT_TAB_ORDER.slice(0, index).reverse().find(prev => result.includes(prev));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, id);
  });
  return result;
}

export const orderTabs = order => normalizeTabOrder(order).map(id => APP_TABS.find(tab => tab.id === id));

// candidates(설정 화면에 보이는 탭) 안에서 이웃한 탭과 자리를 바꾼다. 보이지 않는 탭은 건너뛴다.
export function moveTab(order, tabId, delta, candidates = DEFAULT_TAB_ORDER) {
  const list = normalizeTabOrder(order);
  const shown = list.filter(id => candidates.includes(id));
  const from = shown.indexOf(tabId), to = from + delta;
  if (from < 0 || to < 0 || to >= shown.length) return list;
  const a = list.indexOf(shown[from]), b = list.indexOf(shown[to]);
  [list[a], list[b]] = [list[b], list[a]];
  return list;
}

export const tabAvailable = (tab, context) => !tab.requires || Boolean(context?.[tab.requires]);

export const tabViews = tab => (tab.views ?? [{ id: tab.id, label: tab.label }])
  .map(view => ({ ...view, tabId: tab.id, eager: view.eager ?? tab.eager ?? false,
    hideable: view.hideable ?? (!tab.views && tab.hideable) ?? false,
    hiddenByDefault: view.hiddenByDefault ?? (!tab.views && tab.hiddenByDefault) ?? false, requires: view.requires ?? tab.requires }));

export const allViews = (tabs = APP_TABS) => tabs.flatMap(tabViews);

export const HIDEABLE_VIEW_IDS = allViews().filter(view => view.hideable).map(view => view.id);
export const DEFAULT_HIDDEN_VIEW_IDS = allViews().filter(view => view.hiddenByDefault).map(view => view.id);

const meetsRequirement = (view, context) => !view.requires || Boolean(context?.[view.requires]);

// 연동 조건에 맞는 보기 전체(숨김 설정과 무관). 화면을 붙여 둘 대상이다.
export const availableViews = (context, tabs = APP_TABS) => allViews(tabs).filter(view => meetsRequirement(view, context));

// 숨김 설정과 연동 조건을 적용한 탭 목록. 보이는 보기가 하나도 없는 탭은 뺀다.
export function visibleTabs(visibility, context, tabs = APP_TABS) {
  return tabs.map(tab => ({ ...tab, views: tabViews(tab)
    .filter(view => meetsRequirement(view, context) && (!view.hideable || visibility?.[view.id] !== false)) }))
    .filter(tab => tab.views.length > 0);
}

// 하위 화면까지 펼친 보기 id 목록(탭 순서대로)
export const viewOrder = tabs => tabs.flatMap(tab => tab.views.map(view => view.id));

export const tabOfView = (tabs, viewId) => tabs.find(tab => tab.views.some(view => view.id === viewId)) ?? null;

// 보이지 않는 보기면 같은 탭의 첫 보기로, 탭째 안 보이면 홈으로 보낸다.
export function resolveView(tabs, viewId) {
  if (tabOfView(tabs, viewId)) return viewId;
  const owner = APP_TABS.find(tab => tabViews(tab).some(view => view.id === viewId));
  return tabs.find(tab => tab.id === owner?.id)?.views[0].id ?? HOME_VIEW;
}

// Tab / Shift+Tab: 같은 탭 안의 하위 화면(기록·통제, 습관·아침 도착, 메모·캘린더)을 차례로 바꾼다.
// 하위 화면이 하나뿐인 탭이면 null(키 기본 동작을 그대로 둔다).
export function stepSubView(tabs, viewId, delta) {
  const views = tabOfView(tabs, viewId)?.views ?? [];
  if (views.length < 2) return null;
  const index = views.findIndex(view => view.id === viewId);
  return views[(index + delta + views.length) % views.length].id;
}

// 상단 탭을 누르면 그 탭에서 마지막으로 본 화면으로 간다.
export function viewForTab(tab, lastViewByTab) {
  const last = lastViewByTab?.[tab.id];
  return tab.views.some(view => view.id === last) ? last : tab.views[0].id;
}
