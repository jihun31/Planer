import { collection, getDocsFromCache, getDocsFromServer, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { readStudyBlocks, readStudyBlocksSoon, saveControlTimer } from './controlService';
import { excludeStudyTime } from './controlTime.mjs';
import { saveTimer } from './plannerService';
import { timerSegments } from './scheduleTime.mjs';
import { recordPrefix } from './timerKeeper';

// 기록·통제 타이머의 저장과, 저장한 기록이 남아 있는지 확인하기. 화면(usePlanner·useControl)과 앱을 다시 켠 뒤의 복구가 같이 쓴다.
const datesOf = segments => segments.filter(Boolean).map(segment => segment.date);

// 이미 기록한 공부 시간을 뺀, 실제로 저장할 조각. 조각 번호가 문서 번호라 자리를 지킨다: 남는 시간이 없으면 null, 둘로 나뉘면 뒤쪽은 끝에 붙인다.
function planSegments(uid, data, studyBlocks) {
  // 저장을 재시도할 때 같은 타이머가 이미 저장한 문서는 겹침이 아니다.
  const others = studyBlocks.filter(block => !block.id.startsWith(recordPrefix(uid, data)));
  const parts = data.segments.map(segment => (segment ? excludeStudyTime([segment], others) : []));
  return [...parts.map(([first = null]) => first), ...parts.flatMap(([, ...rest]) => rest)];
}
// 확인하지 못해도 저장은 한다.
const cachedStudyBlocks = (uid, data) => readStudyBlocks(uid, datesOf(data.segments), { cached: true }).catch(() => []);

/** 저장하면 남을 조각을 이 기기에 있는 기록으로 미리 계산한다. */
export const previewTimerRecord = async (uid, data) => planSegments(uid, data, await cachedStudyBlocks(uid, data));

// onPlan(조각): 저장 직전에 실제로 저장하는 조각을 알린다.
export async function saveTimerRecord(uid, data, options) {
  const segments = planSegments(uid, data, data.control ? await readStudyBlocksSoon(uid, datesOf(data.segments)) : await cachedStudyBlocks(uid, data));
  options?.onPlan?.(segments);
  return (data.control ? saveControlTimer : saveTimer)(uid, { ...data, segments }, options);
}

const recordQuery = (uid, timer) => query(collection(db, 'scheduleBlocks'), where('uid', '==', uid),
  where('date', 'in', [...new Set(datesOf(timer.segments ?? timerSegments(timer.startTs, Date.now() + 60000)))].slice(0, 30)));

// 이 타이머의 기록이 있는지: 'synced'(서버가 받음) | 'queued'(보내는 중) | null(없음).
function recordState(uid, timer, snap) {
  const own = snap.docs.filter(item => item.id.startsWith(recordPrefix(uid, timer)));
  if (!own.length) return null;
  return own.some(item => item.metadata.hasPendingWrites) ? 'queued' : 'synced';
}
// 이 기기의 캐시에서 찾는다. server면 서버에 물어보고, 닿지 못하면 예외를 던진다.
export const findTimerRecord = async (uid, timer, { server = false } = {}) =>
  recordState(uid, timer, await (server ? getDocsFromServer : getDocsFromCache)(recordQuery(uid, timer)));

// 보내는 중인 기록이 서버에 닿았는지(synced) 거절돼 되돌아갔는지(null) 지켜본다. 지켜볼 수 없게 되면 onError를 부른다.
export const watchTimerRecord = (uid, timer, onState, onError) => onSnapshot(recordQuery(uid, timer), { includeMetadataChanges: true },
  snap => onState(recordState(uid, timer, snap)), onError);
