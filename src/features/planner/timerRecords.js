import { collection, getDocsFromCache, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { readStudyBlocks, readStudyBlocksSoon, saveControlTimer } from './controlService';
import { excludeStudyTime } from './controlTime.mjs';
import { saveTimer } from './plannerService';
import { timerSegments } from './scheduleTime.mjs';
import { forgetTimer } from './timerKeeper';

// 기록·통제 타이머의 저장과, 저장한 기록이 남아 있는지 확인하기. 화면(usePlanner·useControl)과 앱을 다시 켠 뒤의 복구가 같이 쓴다.
const idPrefix = (uid, { control, startTs }) => `${control ? 'control_' : ''}${uid}_timer_${startTs}_`;

export async function saveTimerRecord(uid, data, options) {
  const dates = data.segments.map(segment => segment.date);
  if (data.control) return saveControlTimer(uid, { ...data, segments: excludeStudyTime(data.segments, await readStudyBlocksSoon(uid, dates)) }, options);
  // 타이머가 도는 동안 손으로 넣은 공부 기록과 겹친 시간은 뺀다. 확인하지 못해도 저장은 한다.
  const recorded = await readStudyBlocks(uid, dates, { cached: true }).catch(() => []);
  // 저장을 재시도할 때 같은 타이머가 이미 저장한 문서는 겹침이 아니다.
  const others = recorded.filter(block => !block.id.startsWith(idPrefix(uid, data)));
  return saveTimer(uid, { ...data, segments: excludeStudyTime(data.segments, others) }, options);
}

const recordQuery = (uid, timer) => query(collection(db, 'scheduleBlocks'), where('uid', '==', uid),
  where('date', 'in', [...new Set((timer.segments ?? timerSegments(timer.startTs, Date.now() + 60000)).map(segment => segment.date))].slice(0, 30)));

// 이 타이머의 기록이 이 기기에 있는지: 'synced'(서버가 받음) | 'queued'(보내는 중) | null(없음).
function recordState(uid, timer, snap) {
  const own = snap.docs.filter(item => item.id.startsWith(idPrefix(uid, timer)));
  if (!own.length) return null;
  return own.some(item => item.metadata.hasPendingWrites) ? 'queued' : 'synced';
}
export const findTimerRecord = async (uid, timer) => recordState(uid, timer, await getDocsFromCache(recordQuery(uid, timer)));

// 보내는 중인 기록이 서버에 닿았는지(synced) 거절돼 되돌아갔는지(null) 지켜본다.
export const watchTimerRecord = (uid, timer, onState) => onSnapshot(recordQuery(uid, timer), { includeMetadataChanges: true },
  snap => onState(recordState(uid, timer, snap)), () => {});

// 사용자가 기록을 지우면 그 타이머를 더 지켜보지 않는다(보내지 못한 기록으로 알리지 않게).
export function forgetDeletedRecord(uid, blockId) {
  for (const control of [false, true]) {
    const prefix = idPrefix(uid, { control, startTs: '' }).slice(0, -1);
    const startTs = blockId.startsWith(prefix) ? Number(blockId.slice(prefix.length).split('_')[0]) : NaN;
    if (Number.isFinite(startTs)) forgetTimer(uid, { control, startTs });
  }
}
