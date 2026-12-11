import { addDoc, collection, deleteDoc, deleteField, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { subscribeDateGroups } from '../planner/blockSubscriptions.mjs';
import { addDays, daysBetween, weekBounds } from './tonkatsuCore.mjs';
import { checkInDoc,goalCompleteUpdate, goalUndoUpdate, planDeleteUpdate, planDoc, planEditUpdate, restDoc } from './tonkatsuWrites.mjs';

const docs = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));

// 진행 상황·알림·취소가 보는 인증 날짜: 어제가 속한 달 1일과 어제가 속한 주 월요일 중 이른 날부터 오늘까지.
function recentCheckInDates(today) {
  const yesterday = addDays(today, -1);
  const [monthStart, weekStart] = [`${yesterday.slice(0, 7)}-01`, weekBounds(yesterday)[0]];
  const since = monthStart < weekStart ? monthStart : weekStart;
  return Array.from({ length: daysBetween(today, since) + 1 }, (_, i) => addDays(since, i));
}

/**
 * 내 데이터만 실시간 구독. onData(name, docs), onError(error). 해제 함수를 돌려줌.
 * 인증 기록은 계속 쌓이므로 최근 날짜만 읽는다. N일 반복 계획은 마지막 인증일이 필요해서,
 * 최근 기록이 없는 계획만 그 계획의 기록을 따로 구독한다.
 */
export function subscribeTonkatsu(myDiscordId, today, onData, onError) {
  const owned = (name, ...filters) => query(collection(db, name), where('ownerId', '==', myDiscordId), ...filters);
  let plans;
  let recent;
  const older = new Map(); // planId → { docs, stop }
  const emitCheckIns = () => {
    if (!plans || !recent) return;
    for (const plan of plans) {
      if (plan.category !== 'Interval' || (plan.status || 'active') !== 'active'
        || older.has(plan.id) || recent.some((c) => c.planId === plan.id)) continue;
      const entry = {};
      older.set(plan.id, entry);
      entry.stop = onSnapshot(owned('checkIns', where('planId', '==', plan.id)),
        (snap) => { entry.docs = docs(snap); emitCheckIns(); }, onError);
    }
    const entries = [...older.values()];
    if (entries.some((entry) => !entry.docs)) return;
    const all = [...recent, ...entries.flatMap((entry) => entry.docs)];
    onData('checkIns', [...new Map(all.map((c) => [c.id, c])).values()]);
  };
  const stops = [
    onSnapshot(owned('plans'), (snap) => { plans = docs(snap); onData('plans', plans); emitCheckIns(); }, onError),
    subscribeDateGroups(recentCheckInDates(today),
      (dates, receive, fail) => onSnapshot(owned('checkIns', where('date', 'in', dates)), (snap) => receive(docs(snap)), fail),
      (rows) => { recent = rows; emitCheckIns(); }, onError),
    onSnapshot(owned('offDays'), (snap) => onData('offDays', docs(snap)), onError),
    onSnapshot(query(collection(db, 'fineEvents'), where('discordId', '==', myDiscordId)),
      (snap) => onData('myFines', docs(snap)), onError),
    onSnapshot(doc(db, 'members', myDiscordId),
      (snap) => onData('members', snap.exists() ? [{ ...snap.data(), id: snap.id }] : []), onError),
  ];
  return () => {
    stops.forEach((stop) => stop());
    older.forEach((entry) => entry.stop());
  };
}

export function addPlan(ownerId, input, startDate) {
  return addDoc(collection(db, 'plans'), planDoc(ownerId, input, startDate, serverTimestamp()));
}

export function editPlan(plan, changes) {
  return updateDoc(doc(db, 'plans', plan.id), planEditUpdate(plan, changes, serverTimestamp()));
}

export function deletePlan(planId) {
  return updateDoc(doc(db, 'plans', planId), planDeleteUpdate(serverTimestamp()));
}

/** 인증. 목표 계획은 같은 요청에서 달성 처리 */
export async function checkIn(plan, ownerId, date) {
  const { id, data } = checkInDoc(plan, ownerId, date, serverTimestamp());
  if (!id) return addDoc(collection(db, 'checkIns'), data);
  if (plan.category !== 'OneTime') return setDoc(doc(db, 'checkIns', id), data);
  const batch = writeBatch(db);
  batch.set(doc(db, 'checkIns', id), data);
  batch.update(doc(db, 'plans', plan.id), goalCompleteUpdate(date, serverTimestamp()));
  return batch.commit();
}

/** 인증 한 번 취소 (checkInId: 지울 기록). 그날 달성한 목표면 다시 진행 중으로 */
export function cancelCheckIn(plan, checkInId) {
  if (!plan.completed) return deleteDoc(doc(db, 'checkIns', checkInId));
  const batch = writeBatch(db);
  batch.delete(doc(db, 'checkIns', checkInId));
  batch.update(doc(db, 'plans', plan.id), goalUndoUpdate(serverTimestamp(), deleteField()));
  return batch.commit();
}

export function takeRest(ownerId, date) {
  const { id, data } = restDoc(ownerId, date, serverTimestamp());
  return setDoc(doc(db, 'offDays', id), data);
}
export function cancelRest(offDayId) {
  return deleteDoc(doc(db, 'offDays', offDayId));
}

export function setAlertHour(discordId, hour) {
  return updateDoc(doc(db, 'members', discordId), { alertHour: hour });
}
