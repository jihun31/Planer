// 앱 탭(= "기능 추가"에서 켜고 끄는 기능) 정의를 한 곳에 모은다. 탭을 추가할 때는 여기에 한 줄을 넣고 App.jsx의 panels에 화면을 연결한다.
// - 보기(view): 실제로 보이는 화면. 탭 안에 하위 화면(views)이 없으면 탭 id가 곧 보기 id다.
// - hideable: 켜고 끌 수 있는 보기. 저장 키는 보기 id라서 바꾸면 기존 설정이 사라진다.
// - hiddenByDefault: 예전부터 쓰던 계정(tabVisibility.mjs의 isNewAccount가 아닌 계정)에서 켜기 전까지 숨긴다.
//   새 계정은 hideable 전부가 꺼진 채로 시작한다(기록만 보인다). 단 shownForNewAccount인 보기는 새 계정도 처음부터 켠다.
// - shownForNewAccount: 새 계정에서도 켜진 채 시작한다(저장한 값이 없을 때). 학습 기록은 첫 화면에서 하루 목표 안내를 보여 줘야 해서 켠다.
// - desc: 기능 추가 창의 한 줄 설명
// - requires: 'discord'면 디스코드 연동 계정에만, 'desktop'이면 PC 앱에만 보인다.
// - defaultFrom: 저장한 값이 없으면 이 보기의 켜짐 여부를 따른다(나중에 나눈 보기가 예전 설정을 이어받게).
// - everyViewOptional: 기능 추가 창에서 첫 보기까지 모든 보기를 따로 켜고 끈다.
// 기본 탭 순서는 DEFAULT_TAB_ORDER다. 사용자는 기능 추가 창에서 순서를 바꿀 수 있다(탭 id로 저장).
export const APP_TABS = [
  { id: 'today', label: '⚔️ 할 일', desc: '시즌 목표·별자리 스킬 맵과 하루 계획·캘린더를 관리해요', views: [
    { id: 'season', label: '목표', hideable: true, shownForNewAccount: true },
    { id: 'today', label: '할 일', hideable: true },
  ] },
  { id: 'time', label: '🕐 기록', desc: '타이머·시간표로 공부·활동 시간을 남겨요', views: [
    { id: 'planner', label: '기록' },
    { id: 'control', label: '통제', hideable: true },
  ] },
  { id: 'habits', label: '🔁 습관', desc: '매일 반복할 작은 습관을 체크해요', views: [
    { id: 'habits', label: '습관', hideable: true, hiddenByDefault: true },
    { id: 'arrival', label: '아침 도착', hideable: true, hiddenByDefault: true },
  ] },
  { id: 'memo', label: '📝 메모', desc: '폴더별로 메모를 정리해요', views: [{ id: 'notes', label: '메모', hideable: true }] },
  // 남는 시간에 볼 것: 매체(채널, MediaTab.jsx)·작품(PC 앱의 갤러리)·음악(MusicGallery). 작품·음악은 예전에 여가 설정 하나로 켜고 껐다.
  { id: 'media', label: '🎈 여가', desc: '빈 시간에 볼 매체·작품·음악을 골라요', everyViewOptional: true, views: [
    { id: 'media', label: '매체', hideable: true, hiddenByDefault: true },
    { id: 'works', label: '작품', hideable: true, hiddenByDefault: true, requires: 'desktop', defaultFrom: 'media' },
    { id: 'music', label: '음악', hideable: true, hiddenByDefault: true, defaultFrom: 'media' },
  ] },
  // 친구 그룹: 파티(친구들·협동 레이드) · 계획(내 계획·돈까스 인증 통합) · 벌금 · 집중
  { id: 'groups', label: '👥 친구', desc: '친구와 협동 레이드·계획 인증·같이 집중을 함께해요', views: [
    { id: 'groups', label: '파티', hideable: true },
    { id: 'groups-plans', label: '계획', hideable: true, defaultFrom: 'groups' },
    { id: 'groups-ledger', label: '벌금', hideable: true, defaultFrom: 'groups' },
    { id: 'groups-focus', label: '집중 🔥', hideable: true, defaultFrom: 'groups' },
  ] },
];

// 기본 탭 순서: 할 일(목표·할 일)이 가장 왼쪽에 온다.
export const DEFAULT_TAB_ORDER = ['today', 'time', 'habits', 'memo', 'media', 'groups'];
export const LEGACY_TAB_ORDER = APP_TABS.map(tab => tab.id);

// 하나의 탭으로 합쳐진 예전 탭 id. 저장된 순서에서 먼저 나온 자리를 합친 탭이 이어받는다.
const MERGED_TAB_IDS = { notes: 'memo', calendar: 'today', learning: 'time', checkin: 'groups' };

// 저장된 순서를 정리한다. 모르는 id·중복은 버리고, 빠진 탭(나중에 추가된 탭 등)은
// base(기본 순서)에서 바로 앞에 있던 탭 뒤에 끼운다.
export function normalizeTabOrder(order, base = DEFAULT_TAB_ORDER) {
  const result = [];
  for (const saved of Array.isArray(order) ? order : []) {
    const id = MERGED_TAB_IDS[saved] ?? saved;
    if (base.includes(id) && !result.includes(id)) result.push(id);
  }
  base.forEach((id, index) => {
    if (result.includes(id)) return;
    const before = base.slice(0, index).reverse().find(prev => result.includes(prev));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, id);
  });
  return result;
}

export const orderTabs = order => normalizeTabOrder(order).map(id => APP_TABS.find(tab => tab.id === id));

// candidates(기능 추가 창에 보이는 탭) 안에서 tabId를 to번째 자리로 옮긴다. 보이지 않는 탭은 제자리에 둔다.
export function placeTab(order, tabId, to, candidates = DEFAULT_TAB_ORDER) {
  const list = normalizeTabOrder(order);
  const shown = list.filter(id => candidates.includes(id));
  if (!shown.includes(tabId) || to < 0 || to >= shown.length) return list;
  const next = shown.filter(id => id !== tabId);
  next.splice(to, 0, tabId);
  let index = 0;
  return list.map(id => candidates.includes(id) ? next[index++] : id);
}

export const tabAvailable = (tab, context) => !tab.requires || Boolean(context?.[tab.requires]);

export const tabViews = tab => (tab.views ?? [{ id: tab.id, label: tab.label }])
  .map(view => ({ ...view, tabId: tab.id,
    hideable: view.hideable ?? (!tab.views && tab.hideable) ?? false,
    hiddenByDefault: view.hiddenByDefault ?? (!tab.views && tab.hiddenByDefault) ?? false, requires: view.requires ?? tab.requires }));

export const allViews = (tabs = APP_TABS) => tabs.flatMap(tabViews);

// 켜고 끌 수 있는 보기 id와, 예전 계정에서 처음부터 꺼 두는 보기 id
export const HIDEABLE_IDS = allViews().filter(view => view.hideable).map(view => view.id);
export const LEGACY_HIDDEN_IDS = allViews().filter(view => view.hiddenByDefault).map(view => view.id);
export const NEW_ACCOUNT_SHOWN_IDS = allViews().filter(view => view.shownForNewAccount).map(view => view.id);

export const meetsRequirement = (view, context) => !view.requires || Boolean(context?.[view.requires]);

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

// 보이지 않는 보기면 같은 탭의 첫 보기로, 탭째 안 보이면 홈(맨 앞 탭의 첫 보기)으로 보낸다. 기록은 끌 수 없어서 탭이 비지 않는다.
export function resolveView(tabs, viewId) {
  if (tabOfView(tabs, viewId)) return viewId;
  const owner = APP_TABS.find(tab => tabViews(tab).some(view => view.id === viewId));
  return (tabs.find(tab => tab.id === owner?.id) ?? tabs[0]).views[0].id;
}

// Tab / Shift+Tab: 같은 탭 안의 하위 화면(기록·통제·학습 기록, 습관·아침 도착 등)을 차례로 바꾼다.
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
