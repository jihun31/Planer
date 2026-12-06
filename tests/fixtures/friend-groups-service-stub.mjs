// 친구 그룹 DOM 테스트용 인메모리 Firestore 스텁 (앨리스·밥 두 계정이 같은 그룹 상태를 실시간 공유)
import {
  friendCheckInDoc,
  friendGoalCompleteUpdate,
  friendGoalUndoUpdate,
  friendPlanDeleteUpdate,
  friendPlanDoc,
  friendPlanRenameUpdate,
  friendPlanSlotUpdate,
  fineAdjustmentDoc,
  friendRestDoc,
  groupDoc,
  memberDoc,
  memberLeaveUpdate,
  memberProfileUpdate,
  memberRejoinUpdate,
  normalizeInviteCode,
  presenceDoc,
} from '../../src/features/groups/groupWrites.mjs';
import { NUDGE_COOLDOWN_MS, nudgeDoc, nudgeId } from '../../src/features/groups/nudgeModel.mjs';
import { fundCreateDoc, fundExpenseDoc, fundExpenseUpdate, fundFeeDoc, fundUpdate } from '../../src/features/groups/groupFund.mjs';

const nowTs = () => {
  const ms = Date.now();
  return { toMillis: () => ms, seconds: Math.floor(ms / 1000) };
};

let seq = 1;
const nextId = (prefix) => `${prefix}-${seq++}`;

const store = {
  groups: new Map(),      // groupId -> doc
  invites: new Map(),     // code -> groupId
  sub: new Map(),         // groupId -> { members, plans, checkIns, offDays, presence } (each Map)
  groupListeners: new Set(),
  subListeners: new Map(), // groupId -> Set<fn>
};

function ensureSub(groupId) {
  if (!store.sub.has(groupId)) {
    store.sub.set(groupId, {
      members: new Map(),
      plans: new Map(),
      checkIns: new Map(),
      offDays: new Map(),
      presence: new Map(),
      fineAdjustments: new Map(),
    });
  }
  return store.sub.get(groupId);
}

function emitGroups() {
  for (const listener of store.groupListeners) listener();
}

function emitSub(groupId, name) {
  const listeners = store.subListeners.get(groupId);
  if (!listeners) return;
  const sub = ensureSub(groupId);
  const docs = [...sub[name].values()];
  for (const fn of listeners) fn(name, docs);
}

export function __seedGroupFixture({ groupId, name, ownerUid, inviteCode, createdDate, members = [], plans = [], checkIns = [], offDays = [], presence = [] }) {
  const ts = nowTs();
  const memberUids = members.filter((m) => m.status !== 'left').map((m) => m.uid);
  store.groups.set(groupId, { ...groupDoc({ name, ownerUid, inviteCode, createdDate, ts }), id: groupId, memberUids });
  store.invites.set(inviteCode, groupId);
  const sub = ensureSub(groupId);
  for (const m of members) sub.members.set(m.uid, { ...m, id: m.uid });
  for (const p of plans) sub.plans.set(p.id, { ...p });
  for (const c of checkIns) sub.checkIns.set(c.id, { ...c });
  for (const o of offDays) sub.offDays.set(o.id, { ...o });
  for (const pr of presence) sub.presence.set(pr.uid, { ...pr, id: pr.uid });
  emitGroups();
  for (const k of Object.keys(sub)) emitSub(groupId, k);
}

export function __getStoreSnapshot() {
  return store;
}

export function subscribeMyGroups(uid, onGroups) {
  const push = () => {
    const list = [...store.groups.values()]
      .filter((g) => g.memberUids.includes(uid))
      .sort((a, b) => (a.createdDate || '').localeCompare(b.createdDate || ''));
    onGroups(list);
  };
  store.groupListeners.add(push);
  push();
  return () => store.groupListeners.delete(push);
}

export function subscribeGroupData(groupId, onData) {
  if (!store.subListeners.has(groupId)) store.subListeners.set(groupId, new Set());
  store.subListeners.get(groupId).add(onData);
  const sub = ensureSub(groupId);
  for (const name of Object.keys(sub)) onData(name, [...sub[name].values()]);
  return () => store.subListeners.get(groupId)?.delete(onData);
}

export function subscribeMyGroupPlanData(groupId, uid, onData) {
  const wrapper = (name, docs) => {
    if (!['plans', 'checkIns', 'offDays'].includes(name)) return;
    const filtered = docs.filter((d) => d.ownerId === uid);
    onData(name, filtered);
  };
  return subscribeGroupData(groupId, wrapper);
}

export async function createFriendGroup({ uid, groupName, displayName, photoURL = null, today }) {
  const groupId = nextId('grp');
  const inviteCode = 'TEST2345';
  const ts = nowTs();
  store.groups.set(groupId, { ...groupDoc({ name: groupName, ownerUid: uid, inviteCode, createdDate: today, ts }), id: groupId });
  store.invites.set(inviteCode, groupId);
  const sub = ensureSub(groupId);
  sub.members.set(uid, { ...memberDoc({ uid, displayName, photoURL, role: 'owner', joinedDate: today, inviteCode, ts }), id: uid });
  emitGroups();
  emitSub(groupId, 'members');
  return { groupId, inviteCode };
}

export async function joinFriendGroup({ uid, rawInviteCode, displayName, photoURL = null, today }) {
  const code = normalizeInviteCode(rawInviteCode);
  const groupId = store.invites.get(code);
  if (!groupId) throw new Error('유효하지 않거나 만료된 초대 코드예요.');
  const group = store.groups.get(groupId);
  const sub = ensureSub(groupId);
  const ts = nowTs();
  const existing = sub.members.get(uid);
  if (existing && existing.status === 'active') return { groupId, alreadyMember: true };
  if (existing) {
    sub.members.set(uid, { ...existing, ...memberRejoinUpdate({ inviteCode: code, displayName, photoURL, ts }) });
  } else {
    sub.members.set(uid, { ...memberDoc({ uid, displayName, photoURL, role: 'member', joinedDate: today, inviteCode: code, ts }), id: uid });
  }
  if (!group.memberUids.includes(uid)) group.memberUids = [...group.memberUids, uid];
  emitGroups();
  emitSub(groupId, 'members');
  return { groupId, alreadyMember: false };
}

export async function leaveFriendGroup({ groupId, uid }) {
  const group = store.groups.get(groupId);
  group.memberUids = group.memberUids.filter((id) => id !== uid);
  const sub = ensureSub(groupId);
  sub.members.set(uid, { ...sub.members.get(uid), ...memberLeaveUpdate(nowTs()) });
  emitGroups();
  emitSub(groupId, 'members');
}

export async function rotateInviteCode({ groupId, oldCode }) {
  const newCode = 'NEWC6789';
  store.invites.delete(oldCode);
  store.invites.set(newCode, groupId);
  store.groups.get(groupId).inviteCode = newCode;
  emitGroups();
  return newCode;
}

export async function updateMyMemberProfile(groupId, uid, changes) {
  const sub = ensureSub(groupId);
  sub.members.set(uid, { ...sub.members.get(uid), ...memberProfileUpdate({ ...changes, ts: nowTs() }) });
  emitSub(groupId, 'members');
}

export async function addFriendPlan(groupId, ownerId, input, startDate) {
  const id = nextId('plan');
  const sub = ensureSub(groupId);
  sub.plans.set(id, { ...friendPlanDoc(ownerId, input, startDate, nowTs()), id });
  emitSub(groupId, 'plans');
}

export async function renameFriendPlan(groupId, planId, content) {
  const sub = ensureSub(groupId);
  sub.plans.set(planId, { ...sub.plans.get(planId), ...friendPlanRenameUpdate(content, nowTs()) });
  emitSub(groupId, 'plans');
}

export async function setFriendPlanSlot(groupId, plan, slot) {
  const sub = ensureSub(groupId);
  sub.plans.set(plan.id, { ...sub.plans.get(plan.id), ...friendPlanSlotUpdate(plan, slot, nowTs()) });
  emitSub(groupId, 'plans');
}

export async function deleteFriendPlan(groupId, planId, deletedDate) {
  const sub = ensureSub(groupId);
  sub.plans.set(planId, { ...sub.plans.get(planId), ...friendPlanDeleteUpdate(deletedDate, nowTs()) });
  emitSub(groupId, 'plans');
}

export async function checkInFriendPlan(groupId, plan, ownerId, date, options = {}) {
  const sub = ensureSub(groupId);
  const { id, data } = friendCheckInDoc(plan, ownerId, date, nowTs(), options);
  const docId = id || nextId('chk');
  sub.checkIns.set(docId, { ...data, id: docId });
  if (plan.category === 'OneTime') {
    sub.plans.set(plan.id, { ...sub.plans.get(plan.id), ...friendGoalCompleteUpdate(date, nowTs()) });
    emitSub(groupId, 'plans');
  }
  emitSub(groupId, 'checkIns');
}

export async function cancelFriendCheckIn(groupId, plan, checkInId) {
  const sub = ensureSub(groupId);
  sub.checkIns.delete(checkInId);
  if (plan.completed) {
    const updated = { ...sub.plans.get(plan.id), ...friendGoalUndoUpdate(nowTs(), undefined) };
    delete updated.completedAt;
    sub.plans.set(plan.id, updated);
    emitSub(groupId, 'plans');
  }
  emitSub(groupId, 'checkIns');
}

export function toggleFriendDayPlan(item, action, uid, date) {
  return action.type === 'cancel'
    ? cancelFriendCheckIn(item.groupId, item.plan, action.checkInId)
    : checkInFriendPlan(item.groupId, item.plan, uid, date);
}

export async function takeFriendRest(groupId, ownerId, date) {
  const sub = ensureSub(groupId);
  const { id, data } = friendRestDoc(ownerId, date, nowTs());
  sub.offDays.set(id, { ...data, id });
  emitSub(groupId, 'offDays');
}

export async function cancelFriendRest(groupId, offDayId) {
  const sub = ensureSub(groupId);
  sub.offDays.delete(offDayId);
  emitSub(groupId, 'offDays');
}

export async function writeFriendPresence(groupId, payload) {
  const sub = ensureSub(groupId);
  sub.presence.set(payload.uid, { ...presenceDoc({ ...payload, ts: nowTs() }), id: payload.uid });
  emitSub(groupId, 'presence');
}

// ── 깨우기(nudges): 규칙과 같게 같은 쌍은 5분 안에 다시 보낼 수 없다 ──
const nudgeStore = new Map(); // groupId -> Map(id -> doc)
const nudgeListeners = new Set(); // { groupId, field, uid, fn }
const nudgesOf = (groupId) => {
  if (!nudgeStore.has(groupId)) nudgeStore.set(groupId, new Map());
  return nudgeStore.get(groupId);
};
function emitNudges(groupId) {
  const all = [...nudgesOf(groupId).values()];
  for (const l of nudgeListeners) {
    if (l.groupId === groupId) l.fn(all.filter((d) => d[l.field] === l.uid).map((d) => ({ ...d })));
  }
}

export function __putNudge(groupId, nudge) {
  nudgesOf(groupId).set(nudge.id, nudge);
  emitNudges(groupId);
}

export function subscribeFriendNudges(groupId, field, uid, onDocs) {
  const listener = { groupId, field, uid, fn: onDocs };
  nudgeListeners.add(listener);
  onDocs([...nudgesOf(groupId).values()].filter((d) => d[field] === uid).map((d) => ({ ...d })));
  return () => nudgeListeners.delete(listener);
}

export async function sendFriendNudge(groupId, { fromUid, toUid, fromName, message, pet, sentDate }) {
  const id = nudgeId(fromUid, toUid);
  const prev = nudgesOf(groupId).get(id);
  if (fromUid === toUid) throw new Error('permission-denied');
  if (prev && prev.sentAt.toMillis() + NUDGE_COOLDOWN_MS > Date.now()) throw new Error('permission-denied');
  __putNudge(groupId, { ...nudgeDoc({ fromUid, toUid, fromName, message, pet, sentDate, ts: nowTs() }), id });
}

export async function markFriendNudgeSeen(groupId, id) {
  const prev = nudgesOf(groupId).get(id);
  if (!prev || prev.seenAt != null) throw new Error('permission-denied');
  __putNudge(groupId, { ...prev, seenAt: nowTs() });
}

// ── 모임 통장: 규칙과 같은 빌더로 fund/main·fundFees/{YYYY-MM}·fundExpenses를 메모리에 둔다 ──
const fundStores = new Map(); // groupId -> { fund, fees: Map, expenses: Map }
const fundListeners = new Map(); // groupId -> Set<fn>
const fundOf = (groupId) => {
  if (!fundStores.has(groupId)) fundStores.set(groupId, { fund: null, fees: new Map(), expenses: new Map() });
  return fundStores.get(groupId);
};
function emitFund(groupId) {
  const f = fundOf(groupId);
  for (const fn of fundListeners.get(groupId) || []) {
    fn('fund', f.fund ? { ...f.fund } : null);
    fn('fees', [...f.fees.values()].map((d) => ({ ...d })));
    fn('expenses', [...f.expenses.values()].map((d) => ({ ...d })));
  }
}

export function subscribeGroupFund(groupId, onData) {
  if (!fundListeners.has(groupId)) fundListeners.set(groupId, new Set());
  fundListeners.get(groupId).add(onData);
  const f = fundOf(groupId);
  onData('fund', f.fund ? { ...f.fund } : null);
  onData('fees', [...f.fees.values()].map((d) => ({ ...d })));
  onData('expenses', [...f.expenses.values()].map((d) => ({ ...d })));
  return () => fundListeners.get(groupId)?.delete(onData);
}

export async function saveGroupFund(groupId, { uid, exists, startAmount, startDate, fee, feeChanged, today }) {
  const f = fundOf(groupId);
  const ts = nowTs();
  if (exists) f.fund = { ...f.fund, ...fundUpdate({ startAmount, startDate, uid, ts }) };
  else f.fund = { ...fundCreateDoc({ startAmount, startDate, createdDate: today, uid, ts }), id: 'main' };
  if (!exists || feeChanged) {
    const { id, data } = fundFeeDoc({ amount: fee, today, uid, ts });
    f.fees.set(id, { ...data, id });
  }
  emitFund(groupId);
}

export async function addFundExpense(groupId, uid, input) {
  const id = nextId('expense');
  fundOf(groupId).expenses.set(id, { ...fundExpenseDoc({ ...input, uid, ts: nowTs() }), id });
  emitFund(groupId);
}

export async function updateFundExpense(groupId, expenseId, uid, input) {
  const f = fundOf(groupId);
  f.expenses.set(expenseId, { ...f.expenses.get(expenseId), ...fundExpenseUpdate({ ...input, uid, ts: nowTs() }) });
  emitFund(groupId);
}

export async function deleteFundExpense(groupId, expenseId) {
  fundOf(groupId).expenses.delete(expenseId);
  emitFund(groupId);
}

export async function setFriendFineAmount(groupId, eventId, amount) {
  ensureSub(groupId).fineAdjustments.set(eventId, { ...fineAdjustmentDoc(amount, nowTs()), id: eventId });
  emitSub(groupId, 'fineAdjustments');
}
