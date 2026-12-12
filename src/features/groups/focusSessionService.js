// 같이 집중 세션 Firestore 읽기·쓰기 (focusSessionModel.mjs의 문서 모양을 쓴다)
// 쓰는 것: 세션 문서(friendGroups/{id}/focusSessions/current), 내 참가자 문서(focusParticipants/{uid}), 끝난 뒤 채팅(focusChat/{자동 ID}).
// 집중 여부·펫 그림은 이미 올라가는 presence를 읽는다.
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  increment,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../firebase/config';
import {
  focusChatDoc,
  focusChatLog,
  focusJoinDoc,
  focusSessionDoc,
  millisOf,
} from './focusSessionModel.mjs';

const SESSION_DOC = 'current';
const sessionRef = (groupId) => doc(db, 'friendGroups', groupId, 'focusSessions', SESSION_DOC);
const participantRef = (groupId, uid) => doc(db, 'friendGroups', groupId, 'focusParticipants', uid);
const chatCol = (groupId) => collection(db, 'friendGroups', groupId, 'focusChat');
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

/**
 * 쓰기 요청 앞뒤의 기기 시각과 서버가 찍은 시각으로 기기 시계가 얼마나 어긋났는지(ms) 잰다.
 * 서버에서 바로 읽고(getDocFromServer), 방금 쓴 세션(sessionId)의 문서일 때만 잰다. 구독 중인 문서는 getDoc이
 * 아직 안 바뀐 캐시(지난 세션의 createdAt)를 돌려줄 수 있어, 그 값으로 재면 화면 시계가 지난 세션만큼 뒤로 밀린다.
 * 못 재면 null(앞서 잰 값을 그대로 쓴다).
 */
async function serverOffsetAfter(write, ref, field, sessionId) {
  const sentMs = Date.now();
  await write();
  const ackMs = Date.now();
  const data = await getDocFromServer(ref).then((snap) => snap.data(), () => null);
  const serverMs = data?.sessionId === sessionId ? millisOf(data[field]) : null;
  return serverMs == null ? null : serverMs - (sentMs + ackMs) / 2;
}

/**
 * 방장: 세션 열기. 세션 문서와 방장 참가자 문서를 한 트랜잭션으로 쓴다. 기기 시계 차이(ms)를 돌려준다.
 * replaceSessionId = 화면에서 보던 세션(없으면 null). 그사이 다른 친구가 먼저 새 세션을 열었으면 덮어쓰지 않고
 * code가 'focus-open-taken'인 오류를 낸다. again이면 '한 번 더'로 여는 세션(prevSessionId = 보던 세션).
 */
export async function openFocusSession(groupId, { uid, hostName, title, theme, durationMin, startOffsetSec, notify, showSubject, pet, replaceSessionId = null, again = false }) {
  const sessionId = newSessionId();
  const ref = sessionRef(groupId);
  const offset = await serverOffsetAfter(() => runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if ((snap.exists() ? snap.data().sessionId : null) !== replaceSessionId) {
      throw Object.assign(new Error('방금 다른 친구가 새 세션을 열었어요.'), { code: 'focus-open-taken' });
    }
    const ts = serverTimestamp();
    const prevSessionId = again ? replaceSessionId : null;
    tx.set(ref, focusSessionDoc({ sessionId, title, theme, hostUid: uid, hostName, durationMin, startOffsetSec, notify, pet, prevSessionId, ts }));
    tx.set(participantRef(groupId, uid), focusJoinDoc({ uid, sessionId, showSubject, ts }));
  }), ref, 'createdAt', sessionId);
  clearOldFocusChat(groupId, sessionId).catch(() => {});
  return offset;
}

/** 지난 세션들의 채팅을 지운다(새 세션을 연 사람이 한 번, 실패해도 다음에 다시 지운다). */
async function clearOldFocusChat(groupId, sessionId) {
  const stale = (await getDocs(chatCol(groupId))).docs.filter((d) => d.data().sessionId !== sessionId).slice(0, 450);
  if (!stale.length) return;
  const batch = writeBatch(db);
  stale.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

/** 세션의 채팅(서로 한마디)을 보낸 순서대로 구독한다. */
export function subscribeFocusChat(groupId, sessionId, onData, onError) {
  return onSnapshot(query(chatCol(groupId), where('sessionId', '==', sessionId)),
    (snap) => onData(focusChatLog(snap.docs.map(dataOf), sessionId)), onError);
}

/** 채팅 한 줄 보내기(끝난 세션의 참가자만) */
export function sendFocusChat(groupId, { uid, sessionId, text }) {
  return addDoc(chatCol(groupId), focusChatDoc({ uid, sessionId, text, ts: serverTimestamp() }));
}

/** 이모지 던지기: 연타한 수(count)만큼 emojiCount를 늘린다. 친구 화면은 늘어난 수만큼 띄운다. */
export function throwFocusEmoji(groupId, uid, emoji, count) {
  const ts = serverTimestamp();
  return updateDoc(participantRef(groupId, uid), { emoji, emojiAt: ts, emojiCount: increment(count), updatedAt: ts });
}

/**
 * 시작 전 세션을 바로 시작한다(참가자 누구나). 시작 시각(startedAt)을 지금 서버 시각으로 찍는다.
 * 그사이 세션이 바뀌었으면 쓰지 않는다. 기기 시계 차이(ms)를 돌려준다.
 */
export function startFocusNow(groupId, sessionId) {
  const ref = sessionRef(groupId);
  return serverOffsetAfter(() => runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists() || snap.data().sessionId !== sessionId) {
      throw Object.assign(new Error('세션이 바뀌었어요. 다시 확인해 주세요.'), { code: 'focus-session-changed' });
    }
    if (snap.data().startedAt) return;
    tx.update(ref, { startedAt: serverTimestamp() });
  }), ref, 'startedAt', sessionId);
}

/** 방장: 시작 전 세션 취소 */
export function cancelFocusSession(groupId) {
  return deleteDoc(sessionRef(groupId));
}

/** 참가(늦은 합류 포함). 기기 시계 차이(ms)를 돌려준다. */
export function joinFocusSession(groupId, { uid, sessionId, showSubject }) {
  const ref = participantRef(groupId, uid);
  return serverOffsetAfter(() => setDoc(ref, focusJoinDoc({ uid, sessionId, showSubject, ts: serverTimestamp() })), ref, 'joinedAt', sessionId);
}

/**
 * 참가 취소(시작 전)·세션 나가기(진행 중·끝난 뒤). 내가 마지막 참가자면 세션 문서도 같이 지워 세션을 닫는다.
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
 * 내 참가자 문서 고치기: { showSubject } | { focusSec, countedRunStart } | { vote: 'again' | '' }.
 * '한 번 더'는 누른 시각(againAt)을 서버 시각으로 남긴다 — 가장 먼저 누른 사람이 다음 세션을 정한다.
 */
export function updateMyFocus(groupId, uid, change) {
  const ts = serverTimestamp();
  const patch = { ...change, updatedAt: ts };
  if ('vote' in change) patch.againAt = change.vote === 'again' ? ts : null;
  return updateDoc(participantRef(groupId, uid), patch);
}
