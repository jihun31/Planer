import { useSyncExternalStore } from 'react';
import { holdUnsavedTimer, holdUnsyncedTimer } from './runningTimer';

// 타이머·휴식 기록 저장을 기다리는 곳. 서버 응답이 늦으면 기기에 보관된 것만 확인하고 다음 동작을 풀어 준다.
// 그 뒤의 결과는 여기서 지켜본다: 서버가 받으면 목록에서 빼고, 거절하면 rejected로 바꿔 TimerSaveAlert가 알린다.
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
    if (result === 'saved') { replaceSave(id, null); return result; }
  } finally { clearTimeout(waiting); }
  const queued = { id, uid, status: 'queued', data, save, release: holdUnsyncedTimer() };
  replaceSave(id, queued);
  sent.then(() => replaceSave(id, null), () => {
    // 계정이 바뀌어 목록에서 빠졌으면 이 화면에서는 알릴 곳이 없다.
    if (saves.includes(queued)) replaceSave(id, { ...queued, status: 'rejected', release: holdUnsavedTimer() });
  });
  return 'queued';
}

export const discardTimerSave = item => replaceSave(item.id, null);

// 계정이 바뀌면 이전 계정의 기록이 앱 종료를 막지 않게 놓는다. 보내지 못한 기록은 Firestore가 그 계정 몫으로 보관한다.
export const releaseTimerSaves = uid => saves.filter(item => item.uid === uid).forEach(discardTimerSave);

export const useTimerSaves = () => useSyncExternalStore(subscribe, () => saves, () => saves);
