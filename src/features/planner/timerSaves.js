import { useSyncExternalStore } from 'react';
import { publishTimerSaves } from './runningTimer';
import { excludeStudyTime } from './controlTime.mjs';
import { forgetTimer, keepTimer, listKeptTimers, lockTimer, parseRecordId, pendingOverlaps, readKeptTimer } from './timerKeeper';
import { findTimerRecord, pendingWritesSettled, previewTimerRecord, saveTimerRecord, watchOverlaps, watchTimerRecord } from './timerRecords';

// 기록·통제 타이머(휴식 포함) 하나하나의 상태와 처리권을 정하는 유일한 곳. 종료 보호·화면 안내·복구 창은 모두 이 목록만 읽는다.
//   running    켜짐
//   asking     켜 둔 채 꺼져 어떻게 할지 묻는 중(TimerRecovery)
//   saving     저장 중. 서버도 받지 않았고 기기에 남았는지도 아직 모른다
//   queued     기기 대기. 기기에는 저장했고 서버가 받을 때까지(잠정으로 뺀 시간이 있으면 겹친 기록이 정해질 때까지도) 지켜본다
//   checking   확인 중. 앱을 다시 켜서 찾은 기록이 서버에 있는지 알아보는 중
//   unverified 확인 실패. 서버에 있는지 모른다. 지우거나 다시 보내지 않고 다시 확인만 한다
//   rejected   거절됨. 서버에 없는 것이 확실하다
// 끝난 기록(서버가 받음, 사용자가 버리거나 지움)은 목록에서 빠지고, 기기 사본도 그때만 지운다.
// 잠금(lock)은 상태가 바뀌어도 그대로 두고 목록에서 뺄 때만 놓는다.
const SAVE_WAIT_MS = 4000;
const CHECK_WAIT_MS = 10000; // 서버·캐시 조회 하나를 기다리는 시간. 넘으면 확인 실패로 본다.
const items = new Map(); // id → { id, uid, status, data, kept, alert, save, lock, op, asked, unwatch }
//   data: { startTs, control, metadata, segments } + 겹쳐 뺀 시간 { source, cut, taken }(timerKeeper), kept: 기기 사본이 지금 값과 같은지, alert: 실패를 정지한 화면이 아니라 TimerSaveAlert가 알릴지
//   asked: 정지한 화면·복구 창이 마지막으로 저장해 달라고 한 구간. 다시 저장할 때 사용자가 끝난 시각을 바꿨는지 안다.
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
  // 다른 창이 쥐고 있던 기록은 그 창이 놓으면 이어받아 확인한다. 이 창이 직접 쓰기 시작했으면(op) 확인하지 않는다.
  const lock = lockTimer(uid, patch.data, () => { if (items.has(id) && !items.get(id).op) void check(id); });
  items.set(id, { id, uid, alert: false, ...patch, lock });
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
const hasSegments = data => data.segments.some(Boolean);

// 저장할 조각이 모두 처리됐다. 잠정으로 뺀 시간이 있으면 겹친 기록이 정해질 때까지 사본을 지우지 않고 지켜본다.
// 상대가 거절되면 뺐던 시간만 새 번호의 문서로 저장한다(서버가 받은 문서는 내용을 바꿔 다시 쓸 수 없다).
function settle(id) {
  const item = reread(id);
  if (!item) return;
  const { uid, data, save } = item, op = Symbol('overlap');
  if (!pendingOverlaps(data).length) { finish(id, uid, data); return; }
  const mine = () => items.get(id)?.op === op;
  update(id, { status: 'queued', data, op });
  const unwatch = watchOverlaps(uid, data, async lost => {
    const latest = mine() && reread(id);
    if (!latest) return;
    // 그사이 사용자가 지운 상대 기록은 사라졌어도 되돌리지 않는다.
    const back = lost.filter(gone => pendingOverlaps(latest.data).some(taken => taken.id === gone.id))
      .reduce((list, { date, startMin, endMin }) => [...list, ...excludeStudyTime([{ date, startMin, endMin }], list)], []);
    if (!back.length) { finish(id, uid, data); return; }
    const segments = [...latest.data.segments.map(() => null), ...back];
    try { await send(uid, { ...latest.data, segments, source: segments, taken: [] }, save); }
    catch { if (items.get(id)?.status === 'rejected') update(id, { alert: true }); }
  }, () => { if (mine()) update(id, { status: 'unverified', alert: true }); });
  if (mine()) update(id, { unwatch });
  else unwatch();
}

// 서버에 없는 것이 확실한 기록. 정지한 적이 없으면(끝난 시각을 모르면) 묻는다.
function reject(id, alert) {
  const item = reread(id);
  if (!item) return;
  const { uid, data, op } = item;
  if (data.segments && !hasSegments(data)) { settle(id); return; }
  // 묻는 동안의 실패는 묻는 창(TimerRecovery)이 알리므로 배너를 겹쳐 띄우지 않는다.
  update(id, { status: data.segments ? 'rejected' : 'asking', data, alert: Boolean(data.segments) && alert });
  // 겹쳐 뺐던 기록도 거절됐을 수 있다. 다시 저장하면 남을 분량으로 안내한다.
  if (data.taken?.length) void previewTimerRecord(uid, data).then(plan => {
    if (items.get(id)?.op === op && items.get(id).status === 'rejected') amend(id, plan);
  });
}
// 기록의 내용을 바꾸고 기기 사본도 맞춘다.
function amend(id, patch) {
  const { uid, data } = items.get(id), next = { ...data, ...patch };
  update(id, { data: next, kept: keepTimer(uid, next) });
}

// data: { startTs, control, segments, metadata }, save(data, { onPlan({ segments, source, taken }), onQueued }): 서버가 받으면 끝나는 저장.
// 'saved'(서버가 받음) 또는 'queued'(기기에 저장됨, 연결되면 Firestore가 보냄)로 끝나고, 그 전에 실패하면 예외를 던진다.
// 서버 응답이 늦어도, 기기 사본까지 확인한 뒤에만 'queued'로 다음 동작을 풀어 준다.
// 'elsewhere': 다른 창이 이미 처리하고 있어 이 창은 보내지 않았다(두 탭에서 같은 휴식을 마침). 그 창이 꺼지면 이어받는다.
export async function sendTimerRecord(uid, data, save) {
  const before = items.get(timerId(uid, data));
  if (['checking', 'saving', 'queued', 'unverified'].includes(before?.status)) {
    await before.lock.tried;
    return before.lock.owned ? 'queued' : 'elsewhere';
  }
  if (before?.status !== 'rejected') return send(uid, data, save, data.segments);
  // 거절된 기록을 다시 저장할 때는 그사이 지운 조각과 뺀 시간이 반영된 최신 내용을 보낸다. 모두 지웠으면 보낼 것이 없다.
  // 복구 창에서 끝난 시각을 바꿨으면 바꾼 구간에서 다시 계산하고, 사용자가 지운 시간(cut)만 이어받는다.
  const latest = reread(before.id);
  if (!latest) return 'saved';
  const { segments, source, cut, taken } = latest.data;
  const changed = before.asked && JSON.stringify(before.asked) !== JSON.stringify(data.segments);
  return send(uid, changed ? { ...data, cut } : { ...data, segments, source, cut, taken }, save, data.segments);
}
async function send(uid, data, save, asked = items.get(timerId(uid, data))?.asked) {
  const id = timerId(uid, data), op = Symbol('send');
  // 다른 창이 정지한 기록일 수 있으면 잠금을 쥔 것을 안 뒤에 사본을 쓴다.
  const shared = !items.has(id) && Boolean(readKeptTimer(uid, data)?.segments);
  let kept = shared || keepTimer(uid, data), settled = false;
  // 계정이 바뀐 뒤의 저장은 목록에 넣지 않는다(새 계정의 앱 종료를 막지 않게). 다시 들어오면 기기 사본으로 확인한다.
  if (!closed.has(uid)) enter(id, uid, { status: 'saving', data, kept, save, op, asked });
  const mine = () => items.get(id)?.op === op;
  const lock = items.get(id)?.lock;
  if (lock && !lock.owned && !await lock.tried) {
    if (mine()) update(id, { status: 'checking', op: undefined, kept: true });
    return 'elsewhere';
  }
  const store = patch => {
    if (mine()) { amend(id, patch); kept = items.get(id).kept; }
    else if (!items.has(id)) keepTimer(uid, { ...data, ...patch });
  };
  if (shared) store({});
  let markQueued, waiting;
  const onDevice = new Promise(resolve => { markQueued = resolve; }).then(async () => {
    while (!kept && !settled && mine()) { await new Promise(resolve => setTimeout(resolve, SAVE_WAIT_MS)); if (!settled) store({}); }
  });
  const waited = new Promise(resolve => { waiting = setTimeout(resolve, globalThis.navigator?.onLine === false ? 0 : SAVE_WAIT_MS); });
  const sent = (async () => { await save(data, { onPlan: store, onQueued: markQueued }); })().finally(() => { settled = true; });
  let result;
  try {
    result = await Promise.race([sent.then(() => 'saved'), Promise.all([onDevice, waited]).then(() => 'queued')]);
  } catch (error) {
    if (mine()) reject(id, items.get(id).alert);
    // 저장하는 동안 사용자가 모두 지운 기록이면 다시 저장할 것이 없다.
    if (!items.has(id) && !closed.has(uid)) return 'saved';
    throw error;
  } finally { clearTimeout(waiting); }
  // 계정이 바뀌어 목록에 없으면, 다시 들어왔을 때 확인할 것이 남은 사본만 둔다.
  const accept = () => {
    if (mine()) settle(id);
    else if (!items.has(id) && !pendingOverlaps(readKeptTimer(uid, data) ?? data).length) forgetTimer(uid, data);
  };
  if (result === 'saved') { accept(); return items.has(id) ? 'queued' : 'saved'; }
  if (mine()) update(id, { status: 'queued' });
  sent.then(accept, () => { if (mine()) reject(id, true); });
  return result;
}

function lookUp(...args) {
  let timer;
  const late = new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new Error('timer-check-timeout')), CHECK_WAIT_MS); });
  return Promise.race([findTimerRecord(...args), late]).finally(() => clearTimeout(timer));
}
// 앱을 다시 켜서 찾은 기록이 어떻게 됐는지 알아본다. 이 기기 캐시에 없는 것만으로는 거절로 보지 않고 서버에 묻는다.
async function check(id) {
  const item = reread(id);
  if (!item) return;
  const { uid, data } = item, op = Symbol('check');
  if (data.segments && !hasSegments(data)) { settle(id); return; }
  update(id, { status: 'checking', data, op });
  let state = await lookUp(uid, data).catch(() => null);
  if (!state && data.segments) state = await lookUp(uid, data, { server: true }).catch(() => 'unknown');
  const mine = () => items.get(id)?.op === op;
  const answer = next => {
    if (!mine() || next === 'queued') return;
    if (next === 'synced') settle(id);
    else if (next === 'unknown') update(id, { status: 'unverified', alert: true });
    else reject(id, true);
  };
  if (state !== 'queued') { answer(state); return; }
  if (!mine()) return;
  update(id, { status: 'queued' });
  const unwatch = watchTimerRecord(uid, data, answer, () => answer('unknown'));
  if (mine()) update(id, { unwatch });
  else unwatch();
}

// 다른 창이 처리하는 기록은 건드리지 않는다. 다시 저장·버리기·다시 확인 직전에 잠금과 기기 사본을 확인한다.
const owned = ({ id }) => Boolean(items.get(id)?.lock.owned);
export function recheckTimerSave(item) { if (owned(item)) void check(item.id); }
export async function retryTimerSave(item) {
  const latest = owned(item) && items.get(item.id).status === 'rejected' && reread(item.id);
  if (latest) await send(item.uid, latest.data, item.save);
}
// 확인 실패한 기록은 쓰기가 아직 보내는 중일 수 있다. 버려도 그 전송은 취소되지 않으므로, 결과가 나올 때까지 조용히 지켜보며 설치 종료를 막는다.
export async function discardTimerSave(item) {
  if (!owned(item)) return;
  const { id, uid, data } = item, { status, op } = items.get(id);
  if (status === 'unverified' && await lookUp(uid, data).catch(() => null) === 'queued') {
    if (items.get(id)?.op !== op) return;
    const watching = Symbol('discard');
    update(id, { status: 'queued', op: watching, alert: false });
    await pendingWritesSettled().catch(() => {});
    if (items.get(id)?.op === watching) finish(id, uid, data);
    return;
  }
  if (items.get(id)?.op === op) finish(id, uid, data);
}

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

// 사용자가 기록을 지우면 그 조각만 빼고(cut), 나머지 조각은 서버가 받을 때까지 그대로 지켜본다.
// 지운 기록과 겹쳐 시간을 뺐던 다른 타이머도 그 시간을 되살리지 않게 한다.
export function forgetDeletedRecord(uid, blockId) {
  const record = parseRecordId(uid, blockId);
  const remove = (timer, change) => {
    const id = timerId(uid, timer), data = readKeptTimer(uid, timer) ?? items.get(id)?.data, patch = data?.segments && change(data);
    if (!patch) return;
    const next = { ...data, ...patch, cut: [...(data.cut ?? []), ...patch.cut] };
    if (!hasSegments(next) && !pendingOverlaps(next).length) { finish(id, uid, data); return; }
    const kept = keepTimer(uid, next);
    if (items.has(id)) update(id, { data: next, kept });
  };
  if (record) remove(record, ({ segments }) => segments[record.index]
    && { segments: segments.map((segment, index) => (index === record.index ? null : segment)), cut: [segments[record.index]] });
  for (const item of snapshot) if (item.uid === uid) remove(item.data, ({ taken = [] }) => taken.some(({ id }) => id === blockId)
    && { taken: taken.filter(({ id }) => id !== blockId), cut: taken.filter(({ id }) => id === blockId).map(({ date, startMin, endMin }) => ({ date, startMin, endMin })) });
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
    enter(id, uid, { status: 'checking', data, kept: true, save });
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
