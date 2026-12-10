// 같이 집중 세션 Firestore 읽기·쓰기 (focusSessionModel.mjs의 문서 모양을 쓴다)
// 쓰는 것: 세션 문서(friendGroups/{id}/focusSessions/current)와 내 참가자 문서(focusParticipants/{uid})뿐.
// 집중 여부·펫 그림은 이미 올라가는 presence를 읽는다.
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../firebase/config';
import {
  focusJoinDoc,
  focusSessionDoc,
  millisOf,
  normalizeFocusNote,
  rolloverSessionDoc,
} from './focusSessionModel.mjs';

const SESSION_DOC = 'current';
const sessionRef = (groupId) => doc(db, 'friendGroups', groupId, 'focusSessions', SESSION_DOC);
const participantRef = (groupId, uid) => doc(db, 'friendGroups', groupId, 'focusParticipants', uid);
const newSessionId = () => doc(collection(db, 'friendGroups')).id;
// 방금 쓴 서버 시각을 기기 시계로 미리 보여 준다(확정되면 서버 값으로 바뀐다).
const dataOf = (snap) => ({ ...snap.data({ serverTimestamps: 'estimate' }), id: snap.id });

/** 그룹의 지금 세션 문서(없으면 null)와 참가자 문서들을 구독한다. onData(name, value) */
export function subscribeFocusSession(groupId, onData, onError) {
  const stops = [
    onSnapshot(sessionRef(groupId), (snap) => onData('session', snap.exists() ? dataOf(snap) : null), onError),
    onSnapshot(collection(db, 'friendGroups', groupId, 'focusParticipants'), (snap) => onData('participants', snap.docs.map(dataOf)), onError),
  ];
  return () => stops.forEach((stop) => stop());
}

/** 쓰기 요청 앞뒤의 기기 시각과 서버가 찍은 시각으로 기기 시계가 얼마나 어긋났는지(ms) 잰다. */
async function serverOffsetAfter(write, ref, field) {
  const sentMs = Date.now();
  await write();
  const ackMs = Date.now();
  const serverMs = millisOf((await getDoc(ref)).data()?.[field]);
  return serverMs == null ? null : serverMs - (sentMs + ackMs) / 2;
}

/** 방장: 세션 열기. 세션 문서와 방장 참가자 문서를 함께 쓴다. 기기 시계 차이(ms)를 돌려준다. */
export function openFocusSession(groupId, { uid, hostName, title, durationMin, startOffsetSec, showSubject, pet }) {
  const sessionId = newSessionId();
  return serverOffsetAfter(() => {
    const batch = writeBatch(db);
    const ts = serverTimestamp();
    batch.set(sessionRef(groupId), focusSessionDoc({ sessionId, title, hostUid: uid, hostName, durationMin, startOffsetSec, pet, ts }));
    batch.set(participantRef(groupId, uid), focusJoinDoc({ uid, sessionId, showSubject, ts }));
    return batch.commit();
  }, sessionRef(groupId), 'createdAt');
}

/** 방장: 시작 전 세션 취소 */
export function cancelFocusSession(groupId) {
  return deleteDoc(sessionRef(groupId));
}

/** 참가(늦은 합류 포함). 기기 시계 차이(ms)를 돌려준다. */
export function joinFocusSession(groupId, { uid, sessionId, showSubject }) {
  const ref = participantRef(groupId, uid);
  return serverOffsetAfter(() => setDoc(ref, focusJoinDoc({ uid, sessionId, showSubject, ts: serverTimestamp() })), ref, 'joinedAt');
}

/**
 * 참가 취소(시작 전)·세션 나가기(진행 중). 내가 마지막 참가자면 세션 문서도 같이 지워 세션을 닫는다.
 * 둘이 동시에 나가면 둘 다 상대가 남았다고 보고 세션이 빈 채로 남을 수 있다(끝 시각이 되면 저절로 끝난다).
 * 세션을 닫았으면 true.
 */
export async function leaveFocusSession(groupId, uid, sessionId) {
  const others = await getDocs(collection(db, 'friendGroups', groupId, 'focusParticipants'));
  const someoneLeft = others.docs.some((d) => d.id !== uid && d.data().sessionId === sessionId);
  if (someoneLeft) {
    await deleteDoc(participantRef(groupId, uid));
    return false;
  }
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(sessionRef(groupId));
    tx.delete(participantRef(groupId, uid));
    if (!snap.exists() || snap.data().sessionId !== sessionId) return false;
    tx.delete(sessionRef(groupId));
    return true;
  });
}

/**
 * 내 참가자 문서 고치기: { showSubject } | { focusSec, countedRunStart } | { emoji } | { note } | { vote }.
 * 이모지는 던진 시각(emojiAt)을 서버 시각으로 같이 쓴다(친구 화면에서 한 번씩 떠오르게).
 */
export function updateMyFocus(groupId, uid, change) {
  const ts = serverTimestamp();
  const patch = { ...change, updatedAt: ts };
  if ('emoji' in change) patch.emojiAt = ts;
  if ('note' in change) patch.note = normalizeFocusNote(change.note);
  return updateDoc(participantRef(groupId, uid), patch);
}

/**
 * 쉬는 시간이 끝났을 때 '한 번 더'가 과반이면 같은 이름으로 새 세션을 연다.
 * 여러 사람이 동시에 시도해도 세션이 아직 이전 것일 때만 쓰므로 한 번만 열린다. 연 세션 ID 또는 null.
 */
export function rolloverFocusSession(groupId, prevSessionId) {
  const ref = sessionRef(groupId);
  const sessionId = newSessionId();
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists() || snap.data().sessionId !== prevSessionId) return null;
    tx.set(ref, rolloverSessionDoc(snap.data(), sessionId, serverTimestamp()));
    return sessionId;
  });
}
