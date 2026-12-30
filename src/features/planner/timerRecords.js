import { collection, getDocsFromCache, getDocsFromServer, onSnapshot, query, waitForPendingWrites, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { readStudyBlocks, readStudyBlocksSoon, saveControlTimer } from './controlService';
import { excludeStudyTime } from './controlTime.mjs';
import { saveTimer } from './plannerService';
import { blockMinutes, timerSegments } from './scheduleTime.mjs';
import { pendingOverlaps, recordPrefix } from './timerKeeper';

// 기록·통제 타이머의 저장과, 저장한 기록이 남아 있는지 확인하기. 화면(usePlanner·useControl)과 앱을 다시 켠 뒤의 복구가 같이 쓴다.
const datesOf = segments => segments.filter(Boolean).map(segment => segment.date);

// 이미 기록한 공부 시간을 뺀, 실제로 저장할 조각(segments)과 뺀 까닭(timerKeeper의 source·taken).
// 조각 번호가 문서 번호라 자리를 지킨다: 남는 시간이 없으면 null, 둘로 나뉘면 뒤쪽은 끝에 붙인다.
function planRecord(uid, data, studyBlocks) {
  // 저장을 재시도할 때 같은 타이머가 이미 저장한 문서는 겹침이 아니다.
  const others = studyBlocks.filter(block => !block.id.startsWith(recordPrefix(uid, data)));
  const source = data.source ?? data.segments;
  const wanted = source.map(segment => (segment ? excludeStudyTime([segment], data.cut ?? []) : []));
  const parts = wanted.map(pieces => excludeStudyTime(pieces, others));
  const taken = wanted.flat().flatMap(piece => others.filter(block => block.date === piece.date).flatMap(block => {
    const { startMin, endMin } = blockMinutes(block), start = Math.max(startMin, piece.startMin), end = Math.min(endMin, piece.endMin);
    return end > start ? [{ id: block.id, pending: block.pending, date: piece.date, startMin: start, endMin: end }] : [];
  }));
  return { source, taken, segments: [...parts.map(([first = null]) => first), ...parts.flatMap(([, ...rest]) => rest)] };
}
// 확인하지 못해도 저장은 한다.
const cachedStudyBlocks = (uid, data) => readStudyBlocks(uid, datesOf(data.source ?? data.segments), { cached: true }).catch(() => []);

/** 저장하면 남을 조각과 뺄 시간을 이 기기에 있는 기록으로 미리 계산한다. */
export const previewTimerRecord = async (uid, data) => planRecord(uid, data, await cachedStudyBlocks(uid, data));

// onPlan({ segments, source, taken }): 저장 직전에 실제로 저장하는 조각과 뺀 시간을 알린다.
export async function saveTimerRecord(uid, data, options) {
  const plan = planRecord(uid, data, data.control ? await readStudyBlocksSoon(uid, datesOf(data.source ?? data.segments)) : await cachedStudyBlocks(uid, data));
  options?.onPlan?.(plan);
  return (data.control ? saveControlTimer : saveTimer)(uid, { ...data, segments: plan.segments }, options);
}

const blocksQuery = (uid, segments) => query(collection(db, 'scheduleBlocks'), where('uid', '==', uid), where('date', 'in', [...new Set(datesOf(segments))].slice(0, 30)));
const recordQuery = (uid, timer) => blocksQuery(uid, timer.segments ?? timerSegments(timer.startTs, Date.now() + 60000));

// 이 타이머의 기록이 있는지: 'synced'(서버가 받음) | 'queued'(보내는 중) | null(없음).
function recordState(uid, timer, snap) {
  const prefix = recordPrefix(uid, timer);
  // null 조각의 문서는 이 저장의 결과가 아니다(서버가 먼저 받은 조각일 수 있다).
  const own = snap.docs.filter(({ id }) => id.startsWith(prefix) && (!timer.segments || timer.segments[id.slice(prefix.length)]));
  if (!own.length) return null;
  return own.some(item => item.metadata.hasPendingWrites) ? 'queued' : 'synced';
}
// 이 기기의 캐시에서 찾는다. server면 서버에 물어보고, 닿지 못하면 예외를 던진다.
export const findTimerRecord = async (uid, timer, { server = false } = {}) =>
  recordState(uid, timer, await (server ? getDocsFromServer : getDocsFromCache)(recordQuery(uid, timer)));

// 보내는 중인 기록이 서버에 닿았는지(synced) 거절돼 되돌아갔는지(null) 지켜본다. 지켜볼 수 없게 되면 onError를 부른다.
export const watchTimerRecord = (uid, timer, onState, onError) => onSnapshot(recordQuery(uid, timer), { includeMetadataChanges: true },
  snap => onState(recordState(uid, timer, snap)), onError);

// 지금 이 기기에서 보내는 중인 쓰기가 모두 받아들여지거나 거절되면 끝난다.
export const pendingWritesSettled = () => waitForPendingWrites(db);

// 잠정으로 뺀 시간의 상대 기록들이 모두 정해지면 onSettled(거절돼 사라진 것들)을 부른다. 지켜볼 수 없게 되면 onError를 부른다.
// 이 기기의 캐시에 없는 것만으로는 거절로 보지 않고, 서버와 맞춘 목록(fromCache가 아님)에도 없어야 사라진 것으로 본다.
export function watchOverlaps(uid, timer, onSettled, onError) {
  const waiting = pendingOverlaps(timer);
  return onSnapshot(blocksQuery(uid, waiting), { includeMetadataChanges: true }, snap => {
    const found = new Map(snap.docs.map(item => [item.id, item.metadata.hasPendingWrites]));
    if (waiting.every(({ id }) => found.get(id) === false || (!found.has(id) && !snap.metadata.fromCache))) onSettled(waiting.filter(({ id }) => !found.has(id)));
  }, onError);
}
