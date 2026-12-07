// 매체(채널) 목록: 남는 시간에 무엇을 볼지 고르는 목록
// (docs/intent/2026-12-07_매체-목록-고르기.md, docs/intent/2026-12-07_매체-종류-매일-올라올때-한번.md)
// 종류별 묶음(매일 → 올라올 때만 → 한 번 → 오늘 본 매일) 안의 순서는 사용자가 정한 배열 순서 그대로다.
import { isCalendarDate } from '../calendar/calendarDates.mjs';

export const MEDIA_KINDS = [
  { id: 'daily', label: '매일' },
  { id: 'upload', label: '올라올 때만' },
  { id: 'once', label: '한 번' },
];
// 배움·휴식은 서로 다른 목록이다. 화면 위쪽에서 한쪽만 골라 본다.
export const MEDIA_MODES = [
  { id: 'learn', label: '배움' },
  { id: 'rest', label: '휴식' },
];
export const MEDIA_LIMITS = { items: 100, name: 60, url: 2000, memo: 200, next: 100, unit: 6, count: 9999 };

const kindIds = MEDIA_KINDS.map(option => option.id);
const modeIds = MEDIA_MODES.map(option => option.id);
export const kindLabel = id => MEDIA_KINDS.find(option => option.id === id)?.label ?? '';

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

// 진행 칸: 빈칸은 0, 그 밖에는 0~9999 정수만. 못 쓰면 null.
function readCount(value) {
  const text = String(value ?? '').trim();
  if (!text) return 0;
  if (!/^\d+$/.test(text)) return null;
  const count = Number(text);
  return count <= MEDIA_LIMITS.count ? count : null;
}

// 입력 칸의 값을 저장할 모양으로 바꾼다. 잘못된 곳이 있으면 { error }.
// 진행(done·total·unit)과 다음에 볼 곳(next)은 '한 번'일 때만 보이지만, 종류를 바꿔도 잃지 않게 늘 함께 저장한다.
export function mediaFromForm(form) {
  const name = String(form?.name ?? '').trim();
  if (!name) return { error: '이름을 적어 주세요.' };
  if (name.length > MEDIA_LIMITS.name) return { error: `이름은 ${MEDIA_LIMITS.name}자까지 적을 수 있어요.` };
  const url = normalizeMediaUrl(form?.url);
  if (url === null) return { error: '링크는 https://로 시작하는 주소로 적어 주세요.' };
  if (!kindIds.includes(form?.kind)) return { error: '종류를 골라 주세요.' };
  if (!modeIds.includes(form?.mode)) return { error: '배움인지 휴식인지 골라 주세요.' };
  const done = readCount(form?.done), total = readCount(form?.total);
  if (done === null || total === null) return { error: `진행은 0부터 ${MEDIA_LIMITS.count}까지 숫자로 적어 주세요.` };
  if (total > 0 && done > total) return { error: '본 만큼이 전체보다 많아요.' };
  const unit = String(form?.unit ?? '').trim();
  if (unit.length > MEDIA_LIMITS.unit) return { error: `단위는 ${MEDIA_LIMITS.unit}자까지 적을 수 있어요.` };
  const next = String(form?.next ?? '').trim();
  if (next.length > MEDIA_LIMITS.next) return { error: `다음에 볼 곳은 ${MEDIA_LIMITS.next}자까지 적을 수 있어요.` };
  const memo = String(form?.memo ?? '').trim();
  if (memo.length > MEDIA_LIMITS.memo) return { error: `메모는 ${MEDIA_LIMITS.memo}자까지 적을 수 있어요.` };
  return { value: { name, url, kind: form.kind, mode: form.mode, memo, done, total, unit, next } };
}

const countOf = value => Number.isInteger(value) && value >= 0 && value <= MEDIA_LIMITS.count ? value : 0;
const dateOf = value => isCalendarDate(value) ? value : '';
const textOf = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';

// 배움·휴식. 예전의 집중도(focus)는 집중·가볍게 → 배움, 휴식 → 휴식으로 읽는다(다음 저장 때 focus는 빠진다).
const readMode = item => modeIds.includes(item.mode) ? item.mode : item.focus === 'rest' ? 'rest' : 'learn';

// 저장된 목록을 읽는다. 모양이 깨진 항목·중복 id는 건너뛴다.
// 종류가 없는 예전 매체는 '한 번'으로 읽고, 예전의 길이(length)·집중도(focus)는 버린다(다음 저장 때 문서에서도 빠진다).
export function readMediaItems(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const items = [];
  for (const item of raw) {
    if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
    if (typeof item.name !== 'string' || !item.name.trim()) continue;
    seen.add(item.id);
    const total = countOf(item.total);
    items.push({
      id: item.id,
      name: item.name,
      url: typeof item.url === 'string' ? item.url : '',
      kind: kindIds.includes(item.kind) ? item.kind : 'once',
      mode: readMode(item),
      memo: typeof item.memo === 'string' ? item.memo : '',
      lastSeen: dateOf(item.lastSeen),
      prevSeen: dateOf(item.prevSeen),
      done: total ? Math.min(countOf(item.done), total) : countOf(item.done),
      total,
      unit: textOf(item.unit, MEDIA_LIMITS.unit),
      next: textOf(item.next, MEDIA_LIMITS.next),
      archived: item.archived === true,
    });
  }
  return items;
}

const freshState = { lastSeen: '', prevSeen: '', archived: false };
export const addMediaItem = (items, id, value) => [...items, { id, ...freshState, ...value }];
export const updateMediaItem = (items, id, value) => items.map(item => item.id === id ? { ...item, ...value, id } : item);
export const removeMediaItem = (items, id) => items.filter(item => item.id !== id);
// change(최신 항목) → 바꿀 필드. 다른 기기에서 먼저 바뀌었어도 최신 값 기준으로 바꾼다(예: +1을 두 기기에서 누르면 +2).
export const changeMediaItem = (items, id, change) =>
  items.map(item => item.id === id ? { ...item, ...change(item), id } : item);

// ----- 종류별 동작. 모두 '바꿀 필드'를 돌려준다 -----

// 봄(매일·올라올 때만): 본 날을 오늘로. 되돌리기를 위해 그 전에 본 날을 남긴다. 오늘 이미 봤으면 그대로.
export const markMediaSeen = today => item => item.lastSeen === today ? {} : { lastSeen: today, prevSeen: item.lastSeen };
// 되돌리기: 실수로 누른 '봄'을 그 전에 본 날로 돌린다.
export const undoMediaSeen = item => ({ lastSeen: item.prevSeen, prevSeen: '' });
// 진행 +1(한 번). 전체를 알면 전체를 넘지 않는다.
export const stepMediaProgress = (delta = 1) => item => {
  const done = Math.max(0, Math.min(item.done + delta, item.total || MEDIA_LIMITS.count));
  return { done };
};
export const archiveMedia = () => ({ archived: true });
export const restoreMedia = () => ({ archived: false });

export const seenToday = (item, today) => item.lastSeen === today;
export const mediaFinished = item => item.total > 0 && item.done >= item.total;

// 'YYYY-MM-DD' 두 날 사이의 날 수(현지 날짜 기준, 서머타임과 무관).
function daysBetween(from, to) {
  const utc = value => { const [y, m, d] = value.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(to) - utc(from)) / 86400000);
}
// '오늘 봄', '어제 봄', '3일 전에 봄', '아직 안 봄'
export function seenLabel(lastSeen, today) {
  if (!lastSeen) return '아직 안 봄';
  const days = daysBetween(lastSeen, today);
  if (days <= 0) return '오늘 봄';
  if (days === 1) return '어제 봄';
  return `${days}일 전에 봄`;
}
// '12/40강', '12강'(전체를 모를 때), 아직 0이고 전체도 모르면 ''
export function progressLabel(item) {
  if (item.total > 0) return `${item.done}/${item.total}${item.unit}`;
  return item.done > 0 ? `${item.done}${item.unit}` : '';
}

// mode(배움·휴식)는 늘 한쪽만, kind는 'all'이면 거르지 않는다. 순서는 그대로다.
export const filterMedia = (items, { kind = 'all', mode = 'all' } = {}) =>
  items.filter(item => (kind === 'all' || item.kind === kind) && (mode === 'all' || item.mode === mode));

// 고르는 화면의 묶음 순서. 오늘 이미 본 매일은 흐리게 맨 아래.
export const MEDIA_GROUPS = [
  { id: 'daily', label: '매일' },
  { id: 'upload', label: '올라올 때만' },
  { id: 'once', label: '한 번(긴 과정)' },
  { id: 'seen', label: '오늘 이미 본 매일' },
];
export const mediaGroup = (item, today) => item.kind === 'daily' && seenToday(item, today) ? 'seen' : item.kind;

// 보관하지 않은 매체를 묶음별로 나눈다. 빈 묶음은 뺀다. 묶음 안은 사용자가 정한 순서다.
export function groupMedia(items, today) {
  return MEDIA_GROUPS
    .map(group => ({ ...group, items: items.filter(item => !item.archived && mediaGroup(item, today) === group.id) }))
    .filter(group => group.items.length > 0);
}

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

// ----- 동그라미·고리 화면 -----

// 동그라미 안 글자: 이름의 첫 글자. 첫 낱말이 영문·숫자이고 뒤에 낱말이 더 있으면 둘째 낱말의 첫 글자를 붙인다
// (예: 'Valley 스페이스' → 'V스', 'X (돈스 등)' → 'X돈', '엉드루' → '엉', 'SixSigma' → 'S').
export function mediaInitials(name) {
  const words = String(name ?? '').split(/\s+/).map(word => word.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
  if (!words.length) return '?';
  const first = [...words[0]][0].toUpperCase();
  return /[A-Za-z0-9]/.test(first) && words[1] ? first + [...words[1]][0].toUpperCase() : first;
}

// 동그라미 색: 이름으로 정해지는 색(흰 글자가 잘 보이는 색만). 이름이 같으면 어느 기기에서나 같은 색.
const AVATAR_COLORS = ['#4c6ef5', '#7048e8', '#ae3ec9', '#d6336c', '#e03131', '#e8590c', '#2b8a3e', '#0c8599', '#1971c2', '#495057'];
export function mediaColor(name) {
  let hash = 0;
  for (const char of String(name ?? '')) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

// 진행 고리의 퍼센트(0~100). 전체를 모르면 null.
export const progressPercent = item => item.total > 0 ? Math.min(100, Math.floor(item.done / item.total * 100)) : null;

// 동그라미 아래 작은 글씨: 매일은 '매일'/'오늘 봄', 올라올 때만은 '3일 전'/'오늘 봄'/'아직 안 봄'.
export function storyStatus(item, today) {
  if (seenToday(item, today)) return '오늘 봄';
  if (item.kind === 'daily') return '매일';
  return seenLabel(item.lastSeen, today).replace(/에 봄$/, '').replace(/^어제 봄$/, '어제');
}
