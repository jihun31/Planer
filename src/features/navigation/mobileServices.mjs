// 휴대폰 웹앱의 서비스 목록(홈 바로가기·전체 서비스). PC 앱의 탭(appTabs.mjs)과 달리 자주 쓰는 화면을 하나씩 따로 연다.
// - views: 서비스가 여는 보기 id(appTabs.mjs). 둘 이상이면 서비스 화면 위에서 바꾼다(시간 관리 › 기록·통제).
// - 'music'은 탭에 없는 웹앱 전용 보기다(PC는 여가 › 음악으로 연다). 여가를 켜야 보인다.
// 배열 순서가 전체 서비스 격자의 순서다.
export const MOBILE_SERVICES = [
  { id: 'media', label: '매체', icon: '📺', hint: '빈 시간에 볼 매체 고르기', views: ['media'] },
  { id: 'music', label: '음악 갤러리', icon: '🎵', hint: '오늘의 아침 음악', views: ['music'] },
  { id: 'checkin', label: '인증', icon: '🔥', hint: '오늘 할 인증', views: ['checkin'] },
  { id: 'today', label: '할 일', icon: '📋', hint: '하루 계획과 할 일', views: ['today'] },
  { id: 'time', label: '기록', icon: '🕐', hint: '공부 시간 기록 · 통제 타이머', views: ['planner', 'control'] },
  { id: 'groups', label: '친구', icon: '👥', hint: '그룹과 내 계획', views: ['groups'] },
  { id: 'notes', label: '메모', icon: '📝', hint: '메모장', views: ['notes'] },
  { id: 'calendar', label: '캘린더', icon: '📅', hint: '일정과 마감일', views: ['calendar'] },
  { id: 'habits', label: '습관', icon: '🔁', hint: '습관 · 아침 도착', views: ['habits', 'arrival'] },
  { id: 'learning', label: '학습 기록', icon: '🌱', hint: '공부한 시간', views: ['learning'] },
];

export const MUSIC_VIEW = 'music';
// 예전 계정의 기본 바로가기. 새 계정(기록만 켠 채 시작)은 기록 하나다.
export const DEFAULT_SHORTCUTS = ['media', 'music', 'checkin'];
const NEW_ACCOUNT_SHORTCUTS = ['time'];
const SERVICE_IDS = MOBILE_SERVICES.map(service => service.id);

/** 저장된 바로가기(서비스 id 배열)를 정리한다. 모르는 id·중복은 버리고, 값이 없거나 깨졌으면 기본값이다. 빈 배열은 그대로 둔다. */
export function readShortcuts(value, newAccount = false) {
  let data = null;
  try { data = JSON.parse(value); } catch { /* 기본값 사용 */ }
  if (!Array.isArray(data)) return [...(newAccount ? NEW_ACCOUNT_SHORTCUTS : DEFAULT_SHORTCUTS)];
  return [...new Set(data.filter(id => SERVICE_IDS.includes(id)))];
}

/** 지금 볼 수 있는 서비스(탭 숨김·디스코드 연동 조건을 적용한 보기 id 목록 기준). views는 보이는 것만 남긴다. */
export function availableServices(visibleViewIds) {
  const shown = new Set(visibleViewIds);
  if (shown.has('media')) shown.add(MUSIC_VIEW);
  return MOBILE_SERVICES.map(service => ({ ...service, views: service.views.filter(view => shown.has(view)) }))
    .filter(service => service.views.length > 0);
}

/** 보기 id가 속한 서비스 id (없으면 null) */
export const serviceOfView = viewId => MOBILE_SERVICES.find(service => service.views.includes(viewId))?.id ?? null;

/** 홈 편집: 한 칸 위(-1)·아래(+1)로 옮긴다. 끝을 넘으면 그대로다. */
export function moveShortcut(list, id, delta) {
  const from = list.indexOf(id), to = from + delta;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export const addShortcut = (list, id) => (SERVICE_IDS.includes(id) && !list.includes(id) ? [...list, id] : list);
export const removeShortcut = (list, id) => list.filter(item => item !== id);
