// 앱 전용 친구 그룹 Firestore 읽기·쓰기 서비스 (docs/friend-groups-design.md)
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../firebase/config';
import {
  friendCheckInDoc,
  friendGoalCompleteUpdate,
  friendGoalUndoUpdate,
  friendPlanDeleteUpdate,
  friendPlanDoc,
  friendPlanRenameUpdate,
  friendRestDoc,
  generateLinkCode,
  groupDoc,
  inviteDoc,
  isLinkCode,
  memberDoc,
  memberLeaveUpdate,
  memberProfileUpdate,
  memberRejoinUpdate,
  normalizeInviteCode,
  paymentCreateDoc,
  paymentReviewUpdate,
  presenceDoc,
} from './groupWrites.mjs';

const docs = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));

/** 내가 속한 친구 그룹 목록 구독 */
export function subscribeMyGroups(uid, onGroups, onError) {
  return onSnapshot(
    query(collection(db, 'friendGroups'), where('memberUids', 'array-contains', uid)),
    (snap) => {
      const list = docs(snap).sort((a, b) => (a.createdDate || '').localeCompare(b.createdDate || '') || a.id.localeCompare(b.id));
      onGroups(list);
    },
    onError
  );
}

/** 선택한 그룹의 모든 공용 데이터 실시간 구독 */
export function subscribeGroupData(groupId, onData, onError) {
  const sub = (name) => collection(db, 'friendGroups', groupId, name);
  const sources = {
    members: sub('members'),
    plans: sub('plans'),
    checkIns: sub('checkIns'),
    offDays: sub('offDays'),
    payments: sub('payments'),
    presence: sub('presence'),
  };
  const stops = Object.entries(sources).map(([name, ref]) =>
    onSnapshot(ref, (snap) => onData(name, docs(snap)), onError)
  );
  return () => stops.forEach((stop) => stop());
}

/** 백그라운드 자동 인증용: 특정 그룹의 내 활성 자동 인증 계획·최근 인증·휴식만 가볍게 구독 */
export function subscribeMyAutoCheckInData(groupId, uid, onData, onError) {
  const sub = (name) => collection(db, 'friendGroups', groupId, name);
  const sources = {
    plans: query(sub('plans'), where('ownerId', '==', uid), where('status', '==', 'active')),
    checkIns: query(sub('checkIns'), where('ownerId', '==', uid)),
    offDays: query(sub('offDays'), where('ownerId', '==', uid)),
  };
  const stops = Object.entries(sources).map(([name, ref]) =>
    onSnapshot(ref, (snap) => onData(name, docs(snap)), onError)
  );
  return () => stops.forEach((stop) => stop());
}

/** 새 친구 그룹 생성 (그룹 문서 + 초대 코드 + 방장 멤버 문서를 배치로 원자적 생성) */
export async function createFriendGroup({ uid, groupName, displayName, photoURL = null, today, attempts = 3 }) {
  if (!uid) throw new Error('로그인이 필요해요.');
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    const inviteCode = generateLinkCode();
    const groupRef = doc(collection(db, 'friendGroups'));
    const batch = writeBatch(db);
    const ts = serverTimestamp();
    batch.set(groupRef, groupDoc({ name: groupName, ownerUid: uid, inviteCode, createdDate: today, ts }));
    batch.set(doc(db, 'friendGroupInvites', inviteCode), inviteDoc({ groupId: groupRef.id, createdBy: uid, ts }));
    batch.set(
      doc(db, 'friendGroups', groupRef.id, 'members', uid),
      memberDoc({ uid, displayName, photoURL, role: 'owner', joinedDate: today, inviteCode, ts })
    );
    try {
      await batch.commit();
      return { groupId: groupRef.id, inviteCode };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/** 초대 코드로 그룹 가입 (탈퇴 후 재가입이면 기존 이력 보존) */
export async function joinFriendGroup({ uid, rawInviteCode, displayName, photoURL = null, today }) {
  if (!uid) throw new Error('로그인이 필요해요.');
  const code = normalizeInviteCode(rawInviteCode);
  if (!isLinkCode(code)) throw new Error('8자리 초대 코드를 정확히 입력해 주세요.');

  const inviteSnap = await getDoc(doc(db, 'friendGroupInvites', code));
  if (!inviteSnap.exists()) throw new Error('유효하지 않거나 만료된 초대 코드예요.');
  const { groupId } = inviteSnap.data();

  const memberRef = doc(db, 'friendGroups', groupId, 'members', uid);
  const existing = await getDoc(memberRef);
  if (existing.exists() && existing.data().status === 'active') {
    return { groupId, alreadyMember: true };
  }

  const batch = writeBatch(db);
  const ts = serverTimestamp();
  if (existing.exists()) {
    batch.update(memberRef, memberRejoinUpdate({ inviteCode: code, displayName, photoURL, ts }));
  } else {
    batch.set(memberRef, memberDoc({ uid, displayName, photoURL, role: 'member', joinedDate: today, inviteCode: code, ts }));
  }
  batch.update(doc(db, 'friendGroups', groupId), { memberUids: arrayUnion(uid), updatedAt: ts });
  await batch.commit();
  return { groupId, alreadyMember: false };
}

/** 그룹 탈퇴 (과거 벌금·인증 이력은 보존) */
export function leaveFriendGroup({ groupId, uid }) {
  const batch = writeBatch(db);
  const ts = serverTimestamp();
  batch.update(doc(db, 'friendGroups', groupId), { memberUids: arrayRemove(uid), updatedAt: ts });
  batch.update(doc(db, 'friendGroups', groupId, 'members', uid), memberLeaveUpdate(ts));
  return batch.commit();
}

/** 방장: 초대 코드 재발급 */
export async function rotateInviteCode({ groupId, oldCode, uid, attempts = 3 }) {
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    const newCode = generateLinkCode();
    if (newCode === oldCode) continue;
    const batch = writeBatch(db);
    const ts = serverTimestamp();
    batch.set(doc(db, 'friendGroupInvites', newCode), inviteDoc({ groupId, createdBy: uid, ts }));
    batch.update(doc(db, 'friendGroups', groupId), { inviteCode: newCode, updatedAt: ts });
    if (oldCode) batch.delete(doc(db, 'friendGroupInvites', oldCode));
    try {
      await batch.commit();
      return newCode;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export function renameFriendGroup(groupId, name) {
  return updateDoc(doc(db, 'friendGroups', groupId), { name: name.trim(), updatedAt: serverTimestamp() });
}

export function updateMyMemberProfile(groupId, uid, { displayName, photoURL }) {
  return updateDoc(
    doc(db, 'friendGroups', groupId, 'members', uid),
    memberProfileUpdate({ displayName, photoURL, ts: serverTimestamp() })
  );
}

export function addFriendPlan(groupId, ownerId, input, startDate) {
  return addDoc(
    collection(db, 'friendGroups', groupId, 'plans'),
    friendPlanDoc(ownerId, input, startDate, serverTimestamp())
  );
}

export function renameFriendPlan(groupId, planId, content) {
  return updateDoc(
    doc(db, 'friendGroups', groupId, 'plans', planId),
    friendPlanRenameUpdate(content, serverTimestamp())
  );
}

export function deleteFriendPlan(groupId, planId, deletedDate) {
  return updateDoc(
    doc(db, 'friendGroups', groupId, 'plans', planId),
    friendPlanDeleteUpdate(deletedDate, serverTimestamp())
  );
}

/** 계획 인증 (양심 또는 자동). 목표(OneTime)는 같은 배치에서 달성 처리 */
export async function checkInFriendPlan(groupId, plan, ownerId, date, options = {}) {
  const { id, data } = friendCheckInDoc(plan, ownerId, date, serverTimestamp(), options);
  const checkInsCol = collection(db, 'friendGroups', groupId, 'checkIns');
  if (!id) return addDoc(checkInsCol, data);
  if (plan.category !== 'OneTime') return setDoc(doc(checkInsCol, id), data);
  const batch = writeBatch(db);
  batch.set(doc(checkInsCol, id), data);
  batch.update(doc(db, 'friendGroups', groupId, 'plans', plan.id), friendGoalCompleteUpdate(date, serverTimestamp()));
  return batch.commit();
}

export function cancelFriendCheckIn(groupId, plan, checkInId) {
  const checkRef = doc(db, 'friendGroups', groupId, 'checkIns', checkInId);
  if (!plan.completed) return deleteDoc(checkRef);
  const batch = writeBatch(db);
  batch.delete(checkRef);
  batch.update(doc(db, 'friendGroups', groupId, 'plans', plan.id), friendGoalUndoUpdate(serverTimestamp(), deleteField()));
  return batch.commit();
}

export function takeFriendRest(groupId, ownerId, date) {
  const { id, data } = friendRestDoc(ownerId, date, serverTimestamp());
  return setDoc(doc(db, 'friendGroups', groupId, 'offDays', id), data);
}

export function cancelFriendRest(groupId, offDayId) {
  return deleteDoc(doc(db, 'friendGroups', groupId, 'offDays', offDayId));
}

export function submitFriendPayment(groupId, { payerUid, amount, date, memo }) {
  return addDoc(
    collection(db, 'friendGroups', groupId, 'payments'),
    paymentCreateDoc({ payerUid, amount, date, memo, ts: serverTimestamp() })
  );
}

export function reviewFriendPayment(groupId, paymentId, { status, reviewerUid }) {
  return updateDoc(
    doc(db, 'friendGroups', groupId, 'payments', paymentId),
    paymentReviewUpdate({ status, reviewerUid, ts: serverTimestamp() })
  );
}

export function cancelFriendPayment(groupId, paymentId) {
  return deleteDoc(doc(db, 'friendGroups', groupId, 'payments', paymentId));
}

export function writeFriendPresence(groupId, payload) {
  return setDoc(
    doc(db, 'friendGroups', groupId, 'presence', payload.uid),
    presenceDoc({ ...payload, ts: serverTimestamp() })
  );
}
