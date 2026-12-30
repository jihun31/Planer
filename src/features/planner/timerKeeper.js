// 켜 둔 기록·통제 타이머와 서버가 아직 받지 않은 기록을 계정별로 이 기기에 남긴다(앱이 갑자기 꺼져도 다시 켤 때 물을 수 있게).
// 타이머 하나가 localStorage 항목 하나다. 창·탭마다 다른 타이머를 켜도 서로 덮지 않는다.
// 값: { startTs, control, metadata, seenTs(마지막으로 켜져 있던 시각), segments(정지한 뒤에만) }
const PREFIX = 'planer:timer:v1:';
const keyOf = (uid, { control, startTs }) => `${PREFIX}${uid}:${control ? 'control' : 'planner'}:${startTs}`;

const isText = value => typeof value === 'string';
const isTime = value => Number.isSafeInteger(value) && value > 0;
const isMetadata = (value, control) => Boolean(value) && typeof value === 'object'
  && (isText(value.activityId) ? Boolean(value.activityId) : value.activityId === null && isText(value.customName) && Boolean(value.customName))
  && ['activityName', 'activityColor', 'customColor'].every(field => value[field] === undefined || isText(value[field]))
  && (!control || value.activityId !== null || value.group === 'controlled' || value.group === 'foolish');
const isSegment = value => /^\d{4}-\d{2}-\d{2}$/.test(value?.date) && Number.isInteger(value.startMin) && Number.isInteger(value.endMin) && value.endMin > value.startMin;

function readKey(key) {
  let value;
  try { value = JSON.parse(localStorage.getItem(key)); } catch { return null; }
  if (!value || typeof value.control !== 'boolean' || !isTime(value.startTs) || !isTime(value.seenTs) || !isMetadata(value.metadata, value.control)
    || !key.endsWith(`:${value.control ? 'control' : 'planner'}:${value.startTs}`)
    || (value.segments !== undefined && !(Array.isArray(value.segments) && value.segments.every(isSegment)))) return null;
  return value;
}

// 이 계정이 남긴 타이머. 읽을 수 없는 값은 되살릴 방법이 없으므로 지운다.
export function listKeptTimers(uid) {
  const prefix = `${PREFIX}${uid}:`;
  try {
    return Object.keys(localStorage).filter(key => key.startsWith(prefix)).flatMap(key => {
      const value = readKey(key);
      if (!value) localStorage.removeItem(key);
      return value ? [value] : [];
    }).sort((a, b) => a.startTs - b.startTs);
  } catch { return []; }
}

export function keepTimer(uid, { startTs, control, metadata, segments }) {
  // 저장소를 못 쓰면 전처럼 메모리에만 둔다.
  try { localStorage.setItem(keyOf(uid, { control, startTs }), JSON.stringify({ startTs, control, metadata, segments, seenTs: Date.now() })); } catch { /* 타이머는 그대로 돈다 */ }
}

// 켜져 있던 시각만 고친다. 이미 지운 타이머를 되살리지 않는다.
export function touchKeptTimer(uid, timer) {
  const value = readKey(keyOf(uid, timer));
  if (value && !value.segments) keepTimer(uid, value);
}

export function forgetTimer(uid, timer) {
  try { localStorage.removeItem(keyOf(uid, timer)); } catch { /* 저장소를 못 쓰면 남긴 것도 없다 */ }
}

// 이 창이 타이머를 쓰는 동안 잠가 둔다. 창이 꺼지면 브라우저가 풀어 주므로, 다른 창에서 켜 둔 타이머를 꺼진 것으로 보지 않는다.
// 같은 창 안에서는 여러 곳이 잡을 수 있고(복구 창 → 타이머 화면), 모두 놓아야 풀린다.
const held = new Map(); // key → { count, free, freed }
const newLock = () => {
  const lock = { count: 0 };
  lock.freed = new Promise(resolve => { lock.free = resolve; });
  return lock;
};
function take(key, lock) {
  held.set(key, lock);
  lock.count += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lock.count -= 1;
    if (lock.count) return;
    held.delete(key);
    lock.free();
  };
}
const requestLock = (key, options, onGranted) => globalThis.navigator?.locks?.request(key, options, onGranted).catch(() => {});

export function holdTimer(uid, timer) {
  const key = keyOf(uid, timer);
  if (held.has(key)) return take(key, held.get(key));
  const lock = newLock();
  requestLock(key, {}, () => lock.freed);
  return take(key, lock);
}

// 다른 창이 쓰지 않을 때까지 기다렸다가 onClaim(남은 값)을 부른다. 돌려받은 함수로 놓거나 기다리기를 그만둔다.
export function claimTimer(uid, timer, onClaim) {
  const key = keyOf(uid, timer), abort = new AbortController();
  let release = () => {};
  const claimed = () => {
    // 기다리는 동안 그 창이 정지하고 저장했을 수 있으므로 다시 읽는다.
    const value = abort.signal.aborted || held.has(key) ? null : readKey(key);
    if (!value) return undefined;
    const lock = newLock();
    release = take(key, lock);
    onClaim(value);
    return lock.freed;
  };
  if (!requestLock(key, { signal: abort.signal }, claimed)) queueMicrotask(claimed);
  return () => { abort.abort(); release(); };
}
