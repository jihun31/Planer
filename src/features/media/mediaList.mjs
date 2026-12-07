// 매체(채널) 목록: 남는 시간에 무엇을 볼지 고르는 목록 (docs/intent/2026-12-07_매체-목록-고르기.md)
// 순서는 사용자가 정한 배열 순서 그대로다. 자동으로 다시 정렬하지 않는다.

export const MEDIA_LENGTHS = [
  { id: 'short', label: '짧음' },
  { id: 'medium', label: '중간' },
  { id: 'long', label: '긺' },
];
export const MEDIA_FOCUSES = [
  { id: 'focus', label: '집중' },
  { id: 'light', label: '가볍게' },
  { id: 'rest', label: '휴식' },
];
export const MEDIA_LIMITS = { items: 100, name: 60, url: 2000, memo: 200 };

const lengthIds = MEDIA_LENGTHS.map(option => option.id);
const focusIds = MEDIA_FOCUSES.map(option => option.id);
export const lengthLabel = id => MEDIA_LENGTHS.find(option => option.id === id)?.label ?? '';
export const focusLabel = id => MEDIA_FOCUSES.find(option => option.id === id)?.label ?? '';

// 링크는 http·https만 연다. 'youtube.com/@x'처럼 앞부분을 빼고 적으면 https://를 붙인다. 못 쓰는 주소면 null.
export function normalizeMediaUrl(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname.includes('.')) return null;
    return url.href.length <= MEDIA_LIMITS.url ? url.href : null;
  } catch { return null; }
}

// 입력 칸의 값을 저장할 모양으로 바꾼다. 잘못된 곳이 있으면 { error }.
export function mediaFromForm(form) {
  const name = String(form?.name ?? '').trim();
  if (!name) return { error: '이름을 적어 주세요.' };
  if (name.length > MEDIA_LIMITS.name) return { error: `이름은 ${MEDIA_LIMITS.name}자까지 적을 수 있어요.` };
  const url = normalizeMediaUrl(form?.url);
  if (url === null) return { error: '링크는 https://로 시작하는 주소로 적어 주세요.' };
  if (!lengthIds.includes(form?.length)) return { error: '길이를 골라 주세요.' };
  if (!focusIds.includes(form?.focus)) return { error: '집중도를 골라 주세요.' };
  const memo = String(form?.memo ?? '').trim();
  if (memo.length > MEDIA_LIMITS.memo) return { error: `메모는 ${MEDIA_LIMITS.memo}자까지 적을 수 있어요.` };
  return { value: { name, url, length: form.length, focus: form.focus, memo } };
}

// 저장된 목록을 읽는다. 모양이 깨진 항목·중복 id는 건너뛴다.
export function readMediaItems(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const items = [];
  for (const item of raw) {
    if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
    if (typeof item.name !== 'string' || !item.name.trim()) continue;
    seen.add(item.id);
    items.push({
      id: item.id,
      name: item.name,
      url: typeof item.url === 'string' ? item.url : '',
      length: lengthIds.includes(item.length) ? item.length : 'medium',
      focus: focusIds.includes(item.focus) ? item.focus : 'light',
      memo: typeof item.memo === 'string' ? item.memo : '',
    });
  }
  return items;
}

export const addMediaItem = (items, id, value) => [...items, { id, ...value }];
export const updateMediaItem = (items, id, value) => items.map(item => item.id === id ? { ...item, ...value, id } : item);
export const removeMediaItem = (items, id) => items.filter(item => item.id !== id);

// 'all'이면 그 조건으로는 거르지 않는다. 순서는 그대로다.
export const filterMedia = (items, { length = 'all', focus = 'all' } = {}) =>
  items.filter(item => (length === 'all' || item.length === length) && (focus === 'all' || item.focus === focus));

// ↑·↓: 보이는 항목(visibleIds, 거른 결과) 안의 이웃과 자리를 바꾼다. 숨은 항목의 자리는 그대로다.
export function moveMediaItem(items, id, delta, visibleIds = items.map(item => item.id)) {
  const shown = visibleIds.filter(shownId => items.some(item => item.id === shownId));
  const from = shown.indexOf(id), to = from + delta;
  if (from < 0 || to < 0 || to >= shown.length) return items;
  const list = [...items];
  const a = list.findIndex(item => item.id === shown[from]), b = list.findIndex(item => item.id === shown[to]);
  [list[a], list[b]] = [list[b], list[a]];
  return list;
}

// 끌어 놓기: id 항목을 targetId 항목 자리로 옮긴다(아래로 옮기면 target 뒤, 위로 옮기면 target 앞).
export function moveMediaItemTo(items, id, targetId) {
  const from = items.findIndex(item => item.id === id);
  const to = items.findIndex(item => item.id === targetId);
  if (from < 0 || to < 0 || from === to) return items;
  const list = [...items];
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  return list;
}
