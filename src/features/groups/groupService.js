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
  friendPlanSlotUpdate,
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
  fineAdjustmentDoc,
  presenceDoc,
} from './groupWrites.mjs';
import { nudgeDoc, nudgeId } from './nudgeModel.mjs';
import {
  FUND_DOC_ID,
  fundCreateDoc,
  fundExpenseDoc,
  fundExpenseUpdate,
  fundFeeDoc,
  fundUpdate,
} from './groupFund.mjs';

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
    presence: sub('presence'),
    fineAdjustments: sub('fineAdjustments'),
  };
  const stops = Object.entries(sources).map(([name, ref]) =>
    onSnapshot(ref, (snap) => onData(name, docs(snap)), onError)
  );
  return () => stops.forEach((stop) => stop());
}

/**
 * 특정 그룹의 내 계획·인증·휴식만 가볍게 구독 (학습 기록 자동 인증과 하루 계획 고정이 같이 쓴다).
 * 하루 계획에서 달성한 목표(completed)도 완료로 보여야 해서 상태로 거르지 않는다. 종료한 계획은 화면에서 뺀다.
 */
export function subscribeMyGroupPlanData(groupId, uid, onData, onError) {
  const sub = (name) => collection(db, 'friendGroups', groupId, name);
  const sources = {
    plans: query(sub('plans'), where('ownerId', '==', uid)),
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

/** 하루 계획에 고정할 칸 바꾸기(''이면 고정 해제) */
export function setFriendPlanSlot(groupId, plan, slot) {
  return updateDoc(
    doc(db, 'friendGroups', groupId, 'plans', plan.id),
    friendPlanSlotUpdate(plan, slot, serverTimestamp())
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

/** 하루 계획에 고정한 그룹 계획 체크·해제 (groupDayPlanAction의 결과대로 그룹 탭과 같은 인증·인증 취소) */
export function toggleFriendDayPlan(item, action, uid, date) {
  return action.type === 'cancel'
    ? cancelFriendCheckIn(item.groupId, item.plan, action.checkInId)
    : checkInFriendPlan(item.groupId, item.plan, uid, date);
}

export function takeFriendRest(groupId, ownerId, date) {
  const { id, data } = friendRestDoc(ownerId, date, serverTimestamp());
  return setDoc(doc(db, 'friendGroups', groupId, 'offDays', id), data);
}

export function cancelFriendRest(groupId, offDayId) {
  return deleteDoc(doc(db, 'friendGroups', groupId, 'offDays', offDayId));
}

export function writeFriendPresence(groupId, payload) {
  return setDoc(
    doc(db, 'friendGroups', groupId, 'presence', payload.uid),
    presenceDoc({ ...payload, ts: serverTimestamp() })
  );
}

/** 벌금 한 건 금액 고치기(eventId = 벌금 내역 ID). 0이면 그 벌금을 지운다. 그룹 멤버 누구나 할 수 있다. */
export function setFriendFineAmount(groupId, eventId, amount) {
  return setDoc(doc(db, 'friendGroups', groupId, 'fineAdjustments', eventId), fineAdjustmentDoc(amount, serverTimestamp()));
}

// ── 깨우기(nudges): 보낸 사람·받는 사람 한 쌍에 문서 하나(friendGroups/{groupId}/nudges/{from_to}) ──
const nudgeDocs = (snap) => snap.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }));

/** 깨우기 보내기. 같은 상대에게 5분 안에 다시 보내면 규칙이 거절한다. */
export function sendFriendNudge(groupId, { fromUid, toUid, fromName, message, pet, sentDate }) {
  return setDoc(
    doc(db, 'friendGroups', groupId, 'nudges', nudgeId(fromUid, toUid)),
    nudgeDoc({ fromUid, toUid, fromName, message, pet, sentDate, ts: serverTimestamp() })
  );
}

/** 받는 사람: 알림을 띄웠다고 표시(보낸 사람 화면의 '전달됨') */
export function markFriendNudgeSeen(groupId, id) {
  return updateDoc(doc(db, 'friendGroups', groupId, 'nudges', id), { seenAt: serverTimestamp() });
}

/** 내가 보낸(field 'fromUid') 또는 받은(field 'toUid') 깨우기 구독 */
export function subscribeFriendNudges(groupId, field, uid, onDocs, onError) {
  return onSnapshot(
    query(collection(db, 'friendGroups', groupId, 'nudges'), where(field, '==', uid)),
    (snap) => onDocs(nudgeDocs(snap)),
    onError
  );
}

// ── 모임 통장: 설정(fund/main)·회비 이력(fundFees/{YYYY-MM})·지출(fundExpenses) ──
/** 모임 통장 문서 실시간 구독. onData(name, value): fund는 문서 또는 null, 나머지는 목록 */
export function subscribeGroupFund(groupId, onData, onError) {
  const ref = (name) => collection(db, 'friendGroups', groupId, name);
  const stops = [
    onSnapshot(doc(db, 'friendGroups', groupId, 'fund', FUND_DOC_ID),
      (snap) => onData('fund', snap.exists() ? { ...snap.data(), id: snap.id } : null), onError),
    onSnapshot(ref('fundFees'), (snap) => onData('fees', docs(snap)), onError),
    onSnapshot(ref('fundExpenses'), (snap) => onData('expenses', nudgeDocs(snap)), onError),
  ];
  return () => stops.forEach((stop) => stop());
}

/** 통장 설정 저장. 처음이면 만들고, 회비가 바뀌었거나 처음이면 이번 달 회비 문서를 쓴다. */
export function saveGroupFund(groupId, { uid, exists, startAmount, startDate, fee, feeChanged, today }) {
  const batch = writeBatch(db);
  const ts = serverTimestamp();
  const fundRef = doc(db, 'friendGroups', groupId, 'fund', FUND_DOC_ID);
  if (exists) batch.update(fundRef, fundUpdate({ startAmount, startDate, uid, ts }));
  else batch.set(fundRef, fundCreateDoc({ startAmount, startDate, createdDate: today, uid, ts }));
  if (!exists || feeChanged) {
    const { id, data } = fundFeeDoc({ amount: fee, today, uid, ts });
    batch.set(doc(db, 'friendGroups', groupId, 'fundFees', id), data);
  }
  return batch.commit();
}

export function addFundExpense(groupId, uid, input) {
  return addDoc(collection(db, 'friendGroups', groupId, 'fundExpenses'), fundExpenseDoc({ ...input, uid, ts: serverTimestamp() }));
}

export function updateFundExpense(groupId, expenseId, uid, input) {
  return updateDoc(doc(db, 'friendGroups', groupId, 'fundExpenses', expenseId), fundExpenseUpdate({ ...input, uid, ts: serverTimestamp() }));
}

export function deleteFundExpense(groupId, expenseId) {
  return deleteDoc(doc(db, 'friendGroups', groupId, 'fundExpenses', expenseId));
}
