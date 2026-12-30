import { useSyncExternalStore } from 'react';
import { publishTimerSaves } from './runningTimer';
import { forgetTimer, keepTimer, listKeptTimers, lockTimer, parseRecordId, readKeptTimer } from './timerKeeper';
import { findTimerRecord, saveTimerRecord, watchTimerRecord } from './timerRecords';

// 기록·통제 타이머(휴식 포함) 하나하나의 상태와 처리권을 정하는 유일한 곳. 종료 보호·화면 안내·복구 창은 모두 이 목록만 읽는다.
//   running    켜짐
//   asking     켜 둔 채 꺼져 어떻게 할지 묻는 중(TimerRecovery)
//   saving     저장 중. 서버도 받지 않았고 기기에 남았는지도 아직 모른다
//   queued     기기 대기. 기기에는 저장했고 서버가 받을 때까지 지켜본다
//   checking   확인 중. 앱을 다시 켜서 찾은 기록이 서버에 있는지 알아보는 중
//   unverified 확인 실패. 서버에 있는지 모른다. 지우거나 다시 보내지 않고 다시 확인만 한다
//   rejected   거절됨. 서버에 없는 것이 확실하다
// 끝난 기록(서버가 받음, 사용자가 버리거나 지움)은 목록에서 빠지고, 기기 사본도 그때만 지운다.
// 잠금(lock)은 상태가 바뀌어도 그대로 두고 목록에서 뺄 때만 놓는다.
const SAVE_WAIT_MS = 4000;
const items = new Map(); // id → { id, uid, status, data, kept, alert, save, lock, op, unwatch }
//   data: { startTs, control, metadata, segments }, kept: 기기 사본이 지금 값과 같은지, alert: 실패를 정지한 화면이 아니라 TimerSaveAlert가 알릴지
//   op: 지금 이 상태를 만든 작업. 늦게 끝난 옛 작업이 새 상태를 덮지 않게 비교한다.
let snapshot = [];
const listeners = new Set();
const subscribe = listener => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useTimerSaves = () => useSyncExternalStore(subscribe, () => snapshot, () => snapshot);

function publish() {
  snapshot = [...items.values()];
  const has = test => snapshot.some(test);
  publishTimerSaves({
    // 앱을 끄면 잃을 수 있는 기록: 창을 닫을 때도 묻는다.
    unsaved: has(({ status, kept }) => status === 'saving' || status === 'rejected' || (!kept && status !== 'running' && status !== 'asking')),
    // 기기에는 있지만 서버가 받았는지 모르는 기록: 설치 종료만 막는다.
    unsynced: has(({ status, data }) => status === 'queued' || status === 'unverified' || (status === 'checking' && Boolean(data.segments))),
  });
  listeners.forEach(listener => listener());
}

const timerId = (uid, { control, startTs }) => `${uid}:${control ? 'control' : 'planner'}:${startTs}`;

function update(id, patch) {
  const item = items.get(id);
  if (patch.status) item.unwatch?.();
  items.set(id, { ...item, ...(patch.status ? { unwatch: undefined } : {}), ...patch });
  publish();
}
// 새 기록을 넣거나, 이미 있으면 잠금을 그대로 둔 채 상태만 바꾼다.
function enter(id, uid, patch) {
  if (items.has(id)) { update(id, patch); return; }
  items.set(id, { id, uid, alert: false, ...patch, lock: patch.lock ?? lockTimer(uid, patch.data) });
  publish();
}
function drop(id) {
  const item = items.get(id);
  if (!item) return;
  items.delete(id);
  item.unwatch?.();
  item.lock.release();
  publish();
}
function finish(id, uid, data) { forgetTimer(uid, data); drop(id); }

// 기기 사본을 다시 읽어 지운 조각을 반영한다. 사용자가 지웠거나 다른 창이 끝낸 기록이면 목록에서 빼고 null을 돌려준다.
function reread(id) {
  const item = items.get(id);
  if (!item?.kept) return item ?? null;
  const value = readKeptTimer(item.uid, item.data);
  if (value === null) { drop(id); return null; }
  return value ? { ...item, data: { ...item.data, ...value } } : item;
}
// 서버에 없는 것이 확실한 기록. 정지한 적이 없으면(끝난 시각을 모르면) 묻는다.
function reject(id, alert) {
  const item = reread(id);
  if (item) update(id, { status: item.data.segments ? 'rejected' : 'asking', data: item.data, alert });
}

// data: { startTs, control, segments, metadata }, save(data, { onPlan(segments), onQueued }): 서버가 받으면 끝나는 저장.
// 'saved'(서버가 받음) 또는 'queued'(기기에 저장됨, 연결되면 Firestore가 보냄)로 끝나고, 그 전에 실패하면 예외를 던진다.
// 서버 응답이 늦어도, 기기 사본까지 확인한 뒤에만 'queued'로 다음 동작을 풀어 준다.
export async function sendTimerRecord(uid, data, save) {
  const id = timerId(uid, data), op = Symbol('send');
  let current = data, kept = keepTimer(uid, data), settled = false;
  // 계정이 바뀐 뒤의 저장은 목록에 넣지 않는다(새 계정의 앱 종료를 막지 않게). 다시 들어오면 기기 사본으로 확인한다.
  if (!closed.has(uid)) enter(id, uid, { status: 'saving', data, kept, save, op });
  const mine = () => items.get(id)?.op === op;
  const store = () => {
    if (!mine()) return;
    kept = keepTimer(uid, current);
    update(id, { data: current, kept });
  };
  const onPlan = segments => { current = { ...current, segments }; store(); };
  let markQueued, waiting;
  const onDevice = new Promise(resolve => { markQueued = resolve; }).then(async () => {
    while (!kept && !settled && mine()) { await new Promise(resolve => setTimeout(resolve, SAVE_WAIT_MS)); if (!settled) store(); }
  });
  const waited = new Promise(resolve => { waiting = setTimeout(resolve, globalThis.navigator?.onLine === false ? 0 : SAVE_WAIT_MS); });
  const sent = (async () => { await save(data, { onPlan, onQueued: markQueued }); })().finally(() => { settled = true; });
  let result;
  try {
    result = await Promise.race([sent.then(() => 'saved'), Promise.all([onDevice, waited]).then(() => 'queued')]);
  } catch (error) {
    if (mine()) reject(id, items.get(id).alert);
    throw error;
  } finally { clearTimeout(waiting); }
  if (result === 'saved') { finish(id, uid, data); return result; }
  if (mine()) update(id, { status: 'queued' });
  sent.then(() => finish(id, uid, data), () => { if (mine()) reject(id, true); });
  return result;
}

// 앱을 다시 켜서 찾은 기록이 어떻게 됐는지 알아본다. 이 기기 캐시에 없는 것만으로는 거절로 보지 않고 서버에 묻는다.
async function check(id) {
  const item = reread(id);
  if (!item) return;
  const { uid, data } = item, op = Symbol('check');
  if (data.segments && !data.segments.some(Boolean)) { finish(id, uid, data); return; }
  update(id, { status: 'checking', data, op });
  let state = await findTimerRecord(uid, data).catch(() => null);
  if (!state && data.segments) state = await findTimerRecord(uid, data, { server: true }).catch(() => 'unknown');
  const mine = () => items.get(id)?.op === op;
  const settle = next => {
    if (!mine() || next === 'queued') return;
    if (next === 'synced') finish(id, uid, data);
    else if (next === 'unknown') update(id, { status: 'unverified', alert: true });
    else reject(id, true);
  };
  if (state !== 'queued') { settle(state); return; }
  if (!mine()) return;
  update(id, { status: 'queued' });
  const unwatch = watchTimerRecord(uid, data, settle, () => settle('unknown'));
  if (mine()) update(id, { unwatch });
  else unwatch();
}

// 다른 창이 처리하는 기록은 건드리지 않는다. 다시 저장·버리기·다시 확인 직전에 잠금과 기기 사본을 확인한다.
const owned = ({ id }) => Boolean(items.get(id)?.lock.owned);
export function recheckTimerSave(item) { if (owned(item)) void check(item.id); }
export async function retryTimerSave(item) {
  const latest = owned(item) && reread(item.id);
  if (latest) await sendTimerRecord(latest.uid, latest.data, latest.save);
}
export function discardTimerSave(item) { if (owned(item)) finish(item.id, item.uid, item.data); }

// 켜 둔 타이머를 기기에 남기고 켜져 있던 시각을 이어 적는다. 돌려받은 함수는 타이머 화면이 사라지거나 정지할 때 부른다.
// 정지하지 않은 채 화면이 사라졌으면 어떻게 할지 묻는다.
export function startTimerRun(uid, data) {
  const id = timerId(uid, data), op = Symbol('run');
  enter(id, uid, { status: 'running', data, kept: keepTimer(uid, data), op });
  const mine = () => items.get(id)?.op === op;
  const touch = () => { if (mine()) keepTimer(uid, data); };
  const beat = setInterval(touch, 60000);
  document.addEventListener('visibilitychange', touch);
  return () => {
    clearInterval(beat);
    document.removeEventListener('visibilitychange', touch);
    touch();
    if (mine()) update(id, { status: 'asking', data: { ...data, seenTs: Date.now() } });
  };
}

// 정지한 타이머 화면이 사라지면 그 화면이 알리던 저장 실패를 TimerSaveAlert가 이어서 알린다.
export function alertTimerSaves(uid, control) {
  for (const item of snapshot) if (item.uid === uid && item.data.control === control && ['saving', 'rejected'].includes(item.status)) update(item.id, { alert: true });
}

// 사용자가 기록을 지우면 그 조각만 뺀다. 나머지 조각은 서버가 받을 때까지 그대로 지켜본다.
export function forgetDeletedRecord(uid, blockId) {
  const record = parseRecordId(uid, blockId);
  if (!record) return;
  const id = timerId(uid, record), data = readKeptTimer(uid, record) ?? items.get(id)?.data;
  if (!data?.segments?.[record.index]) return;
  const next = { ...data, segments: data.segments.map((segment, index) => (index === record.index ? null : segment)) };
  if (!next.segments.some(Boolean)) { finish(id, uid, data); return; }
  const kept = keepTimer(uid, next);
  if (items.has(id)) update(id, { data: next, kept });
}

// 계정 화면이 붙어 있는 동안 그 계정이 이 기기에 남긴 타이머를 이어받아 지켜본다(다른 창이 쓰는 것은 그 창이 꺼진 뒤에).
// 돌려받은 함수를 부르면(계정 전환) 이전 계정의 기록이 앱 종료를 막지 않게 놓는다. 기기 사본은 지우지 않는다.
const closed = new Set();
export function openTimerSaves(uid) {
  closed.delete(uid);
  const save = (...args) => saveTimerRecord(uid, ...args);
  const refresh = () => listKeptTimers(uid).forEach(data => {
    const id = timerId(uid, data);
    if (items.has(id)) return;
    // 잠금을 기다리는 동안 이 창이 그 기록을 직접 쓰기 시작했으면(op) 확인하지 않는다.
    enter(id, uid, { status: 'checking', data, kept: true, save, lock: lockTimer(uid, data, () => { if (!items.get(id)?.op) void check(id); }) });
  });
  const recheck = () => snapshot.filter(item => item.uid === uid && item.status === 'unverified').forEach(recheckTimerSave);
  refresh();
  window.addEventListener('storage', refresh);
  window.addEventListener('online', recheck);
  return () => {
    window.removeEventListener('storage', refresh);
    window.removeEventListener('online', recheck);
    closed.add(uid);
    snapshot.filter(item => item.uid === uid).forEach(item => drop(item.id));
  };
}
