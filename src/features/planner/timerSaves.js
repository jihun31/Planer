import { useSyncExternalStore } from 'react';
import { holdUnsavedTimer, holdUnsyncedTimer } from './runningTimer';
import { forgetTimer, holdTimer, keepTimer } from './timerKeeper';

// 타이머·휴식 기록 저장을 기다리는 곳. 서버 응답이 늦으면 기기에 보관된 것만 확인하고 다음 동작을 풀어 준다.
// 그 뒤의 결과는 여기서 지켜본다: 서버가 받으면 목록에서 빼고, 거절하면 rejected로 바꿔 TimerSaveAlert가 알린다.
// 서버가 받을 때까지는 이 기기에도 남겨(timerKeeper) 앱을 껐다 켜도 결과를 확인한다(useTimerRecovery).
const SAVE_WAIT_MS = 4000;
let saves = []; // { id, uid, status: 'queued' | 'rejected', data, save, release }
const listeners = new Set();
const subscribe = listener => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const saveId = (uid, data) => `${uid}:${data.control ? 'control' : 'planner'}:${data.startTs}`;

// 같은 타이머의 이전 상태를 새 상태로 바꾼다(next가 null이면 뺀다).
function replaceSave(id, next) {
  const previous = saves.find(item => item.id === id);
  saves = [...saves.filter(item => item !== previous), ...(next ? [next] : [])];
  previous?.release();
  listeners.forEach(listener => listener());
}

const finishSave = (id, uid, data) => { forgetTimer(uid, data); replaceSave(id, null); };
// 두 가지를 함께 놓는다.
const both = (first, second) => () => { first(); second(); };

// data: { startTs, control, segments, metadata }, save(data, { onQueued }): 서버가 받으면 끝나는 저장.
// 'saved'(서버가 받음) 또는 'queued'(기기에만 저장됨, 연결되면 Firestore가 보냄)로 끝나고, 그 전에 실패하면 예외를 던진다.
export async function sendTimerRecord(uid, data, save) {
  const id = saveId(uid, data);
  let markQueued, waiting;
  const onDevice = new Promise(resolve => { markQueued = resolve; });
  const waited = new Promise(resolve => { waiting = setTimeout(resolve, globalThis.navigator?.onLine === false ? 0 : SAVE_WAIT_MS); });
  const sent = (async () => { await save(data, { onQueued: markQueued }); })();
  try {
    const result = await Promise.race([sent.then(() => 'saved'), Promise.all([onDevice, waited]).then(() => 'queued')]);
    if (result === 'saved') { finishSave(id, uid, data); return result; }
  } finally { clearTimeout(waiting); }
  keepTimer(uid, data);
  // 기다리는 사이 계정이 바뀌었으면 기기에 남긴 값으로 다음에 확인한다.
  if (closed.has(uid)) { sent.then(() => forgetTimer(uid, data), () => {}); return 'queued'; }
  const lock = holdTimer(uid, data);
  const queued = { id, uid, status: 'queued', data, save, release: both(holdUnsyncedTimer(), lock) };
  replaceSave(id, queued);
  sent.then(() => finishSave(id, uid, data), () => {
    // 계정이 바뀌어 목록에서 빠졌으면 그 계정으로 다시 들어올 때 useTimerRecovery가 확인한다.
    if (saves.includes(queued)) replaceSave(id, { ...queued, status: 'rejected', release: both(holdUnsavedTimer(), holdTimer(uid, data)) });
  });
  return 'queued';
}

// 앱을 다시 켰을 때 남아 있던 기록을 목록에 넣는다. save(uid, data, options)
export function adoptTimerSave(uid, data, status, save, release) {
  const item = { id: saveId(uid, data), uid, status, data, save: (...args) => save(uid, ...args), release };
  replaceSave(item.id, item);
  return item;
}

export const discardTimerSave = item => finishSave(item.id, item.uid, item.data);

// 계정 화면이 붙어 있는 동안만 그 계정의 기록을 지켜본다. 돌려받은 함수를 부르면(계정 전환) 이전 계정의 기록이 앱 종료를 막지 않게 놓는다.
// 이 기기에 남긴 값은 지우지 않는다.
const closed = new Set();
export function openTimerSaves(uid) {
  closed.delete(uid);
  return () => {
    closed.add(uid);
    saves.filter(item => item.uid === uid).forEach(item => replaceSave(item.id, null));
  };
}

export const useTimerSaves = () => useSyncExternalStore(subscribe, () => saves, () => saves);
