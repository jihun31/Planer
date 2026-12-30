// 켜 둔 기록·통제 타이머와 서버가 아직 받지 않은 기록의 이 기기 사본(계정별)과 창 사이의 잠금. 상태는 timerSaves가 정한다.
// 타이머 하나가 localStorage 항목 하나다. 창·탭마다 다른 타이머를 켜도 서로 덮지 않는다.
// 값: { startTs, control, metadata, seenTs(마지막으로 켜져 있던 시각), segments(정지한 뒤에만) }
// segments[i]는 문서 `..._timer_<startTs>_<i>`다. 저장하지 않을 조각(이미 기록한 시간, 사용자가 지운 기록, 서버가 받은 조각)은 null로 남겨 번호를 지킨다.
// 겹친 시간을 뺀 뒤에도 남길 분량을 다시 계산할 수 있게 까닭을 나눠 둔다(없으면 뺀 것이 없다):
//   source 빼기 전 구간, cut 사용자가 지운 시간(되살리지 않는다), taken 다른 기록과 겹쳐 뺀 시간 { id: 그 기록, pending: 서버가 아직 받지 않았는지 }
const PREFIX = 'planer:timer:v1:';
const keyOf = (uid, { control, startTs }) => `${PREFIX}${uid}:${control ? 'control' : 'planner'}:${startTs}`;

/** 이 타이머가 저장하는 문서 ID의 앞부분. 뒤에 조각 번호가 붙는다. */
export const recordPrefix = (uid, { control, startTs }) => `${control ? 'control_' : ''}${uid}_timer_${startTs}_`;
// 타이머가 저장한 문서면 { control, startTs, index }, 아니면 null.
export function parseRecordId(uid, blockId) {
  for (const control of [false, true]) {
    const prefix = recordPrefix(uid, { control, startTs: '' }).slice(0, -1);
    const match = blockId.startsWith(prefix) && /^(\d+)_(\d+)$/.exec(blockId.slice(prefix.length));
    if (match) return { control, startTs: Number(match[1]), index: Number(match[2]) };
  }
  return null;
}

const isText = value => typeof value === 'string';
// 날짜로 바꿀 수 있는 범위만 받는다(손상된 큰 값이 복구 창의 날짜 계산을 깨뜨리지 않게).
const isTime = value => Number.isSafeInteger(value) && value >= Date.UTC(2000, 0) && value < Date.UTC(2200, 0);
const isMinute = value => Number.isInteger(value) && value >= -1440 && value <= 2880;
const isMetadata = (value, control) => Boolean(value) && typeof value === 'object'
  && (isText(value.activityId) ? Boolean(value.activityId) : value.activityId === null && isText(value.customName) && Boolean(value.customName))
  && ['activityName', 'activityColor', 'customColor'].every(field => value[field] === undefined || isText(value[field]))
  && (!control || value.activityId !== null || value.group === 'controlled' || value.group === 'foolish');
const isSegment = value => /^\d{4}-\d{2}-\d{2}$/.test(value?.date) && isMinute(value.startMin) && isMinute(value.endMin) && value.endMin > value.startMin;

const isList = (value, test) => Array.isArray(value) && value.every(test);
const isSource = item => item === null || isSegment(item);

// 남은 값 | null(없거나 깨짐) | undefined(저장소를 읽지 못함)
function readKey(key) {
  let text, value;
  try { text = localStorage.getItem(key); } catch { return undefined; }
  try { value = JSON.parse(text); } catch { return null; }
  if (!value || typeof value.control !== 'boolean' || !isTime(value.startTs) || !isMetadata(value.metadata, value.control)
    || !key.endsWith(`:${value.control ? 'control' : 'planner'}:${value.startTs}`)) return null;
  // 시작 시각과 활동이 멀쩡하면 나머지가 깨졌어도 끝난 시각을 물어 살린다.
  return { ...value, seenTs: isTime(value.seenTs) ? value.seenTs : value.startTs,
    segments: isList(value.segments, isSource) ? value.segments : undefined,
    source: isList(value.source, isSource) ? value.source : undefined,
    cut: isList(value.cut, isSegment) ? value.cut : undefined,
    taken: isList(value.taken, item => isSegment(item) && isText(item.id)) ? value.taken : undefined };
}
/** 서버가 아직 받지 않은 기록과 겹쳐 잠정으로 뺀 시간. 그 기록이 거절되면 이 타이머로 채운다. */
export const pendingOverlaps = ({ taken = [] }) => taken.filter(item => item.pending);
export const readKeptTimer = (uid, timer) => readKey(keyOf(uid, timer));

const removeKey = key => { try { localStorage.removeItem(key); } catch { /* 지우지 못하면 다음에 다시 확인한다 */ } };
export const forgetTimer = (uid, timer) => removeKey(keyOf(uid, timer));

// 이 계정이 남긴 타이머. 깨진 값은 되살릴 방법이 없으므로 지우고, 읽지 못한 값은 그대로 둔다(다음에 다시 읽는다).
export function listKeptTimers(uid) {
  let keys;
  try { keys = Object.keys(localStorage).filter(key => key.startsWith(`${PREFIX}${uid}:`)); } catch { return []; }
  return keys.flatMap(key => {
    const value = readKey(key);
    if (value === null) removeKey(key);
    return value ? [value] : [];
  }).sort((a, b) => a.startTs - b.startTs);
}

// 사본을 쓰고, 다시 읽어 그대로 들어갔는지 돌려준다. 쓰지 못했으면 false(저장 공간 부족 등).
export function keepTimer(uid, { startTs, control, metadata, segments, source, cut, taken }) {
  const key = keyOf(uid, { control, startTs }), text = JSON.stringify({ startTs, control, metadata, segments, source, cut, taken, seenTs: Date.now() });
  try {
    localStorage.setItem(key, text);
    return localStorage.getItem(key) === text;
  } catch { return false; }
}

// 이 타이머를 처리하는 창은 하나뿐이다. 다른 창이 쥐고 있으면 그 창이 놓거나 꺼질 때까지 기다렸다가 onOwned를 부른다(꺼진 창의 잠금은 브라우저가 푼다).
// 돌려받는 잠금: { owned(지금 쥐고 있는지), tried(바로 쥐었는지 알게 되는 약속), release() }. Web Locks가 없는 브라우저는 창끼리 나눌 수 없으므로 쥔 것으로 본다.
export function lockTimer(uid, timer, onOwned) {
  const abort = new AbortController();
  let free, tell;
  const freed = new Promise(resolve => { free = resolve; });
  const lock = { owned: false, tried: new Promise(resolve => { tell = resolve; }), release() { if (!lock.owned) abort.abort(); lock.owned = false; free(); } };
  const own = () => {
    tell(true); // 쥐기 전에 놓았으면(계정 전환) 하던 저장은 그대로 보낸다
    if (lock.owned || abort.signal.aborted) return undefined;
    lock.owned = true;
    onOwned?.();
    return freed;
  };
  const locks = globalThis.navigator?.locks;
  if (locks) locks.request(keyOf(uid, timer), { ifAvailable: true }, async granted => {
    await null; // Node는 바로 부른다. 잠금을 돌려준 뒤에 onOwned를 부르게 한다.
    if (granted) return own();
    tell(false);
    return void locks.request(keyOf(uid, timer), { signal: abort.signal }, own).catch(own);
  }).catch(own);
  else queueMicrotask(own);
  return lock;
}
