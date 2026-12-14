// 친구 그룹 Firestore 문서 생성·수정 빌더 및 입력 검증 (보안 규칙 friendGroups와 1:1 일치).
// tests/friend-groups.rules.test.mjs도 이 함수들로 만든 문서가 실제 규칙을 통과하는지 검증합니다.
import { formatLinkCode, generateLinkCode, isLinkCode } from '../discord/linkCode.mjs';
import { FINE_AMOUNT, WEEKDAY_NAMES } from '../tonkatsu/tonkatsuCore.mjs';
import { PET_IDS } from '../pet/petModel.mjs';
import { PLAN_SLOTS } from '../habits/habitCore.mjs';
import { RECENT_DAYS, clampDayMinutes } from './presenceModel.mjs';
import { MAX_FINE_ADJUST } from './groupSettlement.mjs';

const EXTRA_KEYS = {
  Daily: [],
  Weekly: ['count'],
  Monthly: ['count'],
  Routine: ['days'],
  Interval: ['interval'],
  OneTime: ['deadline'],
  Limit: ['period', 'limit'],
};

export { formatLinkCode, generateLinkCode, isLinkCode };

export function normalizeInviteCode(raw) {
  return String(raw || '').toUpperCase().replace(/[\s-]+/g, '');
}

export function groupNameError(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return '그룹 이름을 입력해 주세요.';
  if (trimmed.length > 40) return '그룹 이름은 40자까지 쓸 수 있어요.';
  return null;
}

export function displayNameError(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return '표시 이름을 입력해 주세요.';
  if (trimmed.length > 30) return '표시 이름은 30자까지 쓸 수 있어요.';
  return null;
}

export function inviteCodeError(raw) {
  const code = normalizeInviteCode(raw);
  return isLinkCode(code) ? null : '8자리 초대 코드를 정확히 입력해 주세요.';
}

/** 하루 계획에 고정할 수 있는 계획인지: 버튼 인증(manual) 계획만, 제한 계획은 제외 */
export const canPinFriendPlan = (plan) =>
  Boolean(plan) && plan.category !== 'Limit' && (plan.verifyMode || 'manual') === 'manual';

/** 저장할 하루 계획 칸. 고정할 수 없는 계획이거나 칸이 아니면 ''(고정 안 함) */
export const friendPlanSlot = (plan, slot) => (canPinFriendPlan(plan) && PLAN_SLOTS.includes(slot) ? slot : '');

export function friendPlanInputError(input) {
  const content = String(input.content || '').trim();
  if (!content) return '계획 내용을 입력해 주세요.';
  if (content.length > 80) return '계획 내용은 80자까지 쓸 수 있어요.';
  const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

  const verifyMode = input.category === 'Limit' ? 'manual' : (input.verifyMode || 'manual');
  if (!['manual', 'study'].includes(verifyMode)) return '인증 방식을 골라 주세요.';
  if (verifyMode === 'study') {
    if (!intIn(input.targetMinutes, 1, 1440)) return '목표 공부 시간은 1~1440분 사이로 정해 주세요.';
    if (input.activityId != null && !/^[A-Za-z0-9_-]{1,128}$/.test(String(input.activityId))) {
      return '연동할 활동을 확인해 주세요.';
    }
    if (String(input.activityName || '').trim().length > 80) return '활동 이름이 너무 길어요.';
  }
  if (input.planSlot && !PLAN_SLOTS.includes(input.planSlot)) return '하루 계획 칸을 골라 주세요.';

  switch (input.category) {
    case 'Daily': return null;
    case 'Weekly': return intIn(input.count, 1, 7) ? null : '주간 목표는 1~7회로 정해 주세요.';
    case 'Monthly': return intIn(input.count, 1, 31) ? null : '월간 목표는 1~31회로 정해 주세요.';
    case 'Routine': return input.days?.length ? null : '요일을 하나 이상 골라 주세요.';
    case 'Interval': return intIn(input.interval, 1, 365) ? null : '간격은 1~365일로 정해 주세요.';
    case 'OneTime': return /^\d{4}-\d{2}-\d{2}$/.test(input.deadline || '') ? null : '마감일을 골라 주세요.';
    case 'Limit':
      if (!['day', 'week', 'month'].includes(input.period)) return '제한 기간을 골라 주세요.';
      return intIn(input.limit, 0, 50) ? null : '제한 횟수는 0~50회로 정해 주세요.';
    default: return '계획 종류를 골라 주세요.';
  }
}

export function groupDoc({ name, ownerUid, inviteCode, createdDate, ts }) {
  return {
    name: name.trim(),
    ownerUid,
    memberUids: [ownerUid],
    inviteCode,
    fineAmount: FINE_AMOUNT,
    createdDate,
    createdAt: ts,
    updatedAt: ts,
  };
}

export function inviteDoc({ groupId, createdBy, ts }) {
  return { groupId, createdBy, createdAt: ts };
}

export function memberDoc({ uid, displayName, photoURL = null, role, joinedDate, inviteCode, ts }) {
  return {
    uid,
    displayName: displayName.trim(),
    photoURL: photoURL ? String(photoURL).slice(0, 500) : null,
    role,
    status: 'active',
    joinedDate,
    inviteCode,
    joinedAt: ts,
    updatedAt: ts,
  };
}

export function memberProfileUpdate({ displayName, photoURL, ts }) {
  const update = { updatedAt: ts };
  if (displayName !== undefined) update.displayName = displayName.trim();
  if (photoURL !== undefined) update.photoURL = photoURL ? String(photoURL).slice(0, 500) : null;
  return update;
}

export function memberLeaveUpdate(ts) {
  return { status: 'left', leftAt: ts, updatedAt: ts };
}

export function memberRejoinUpdate({ inviteCode, displayName, photoURL = null, ts }) {
  return {
    status: 'active',
    inviteCode,
    displayName: displayName.trim(),
    photoURL: photoURL ? String(photoURL).slice(0, 500) : null,
    updatedAt: ts,
  };
}

export function friendPlanDoc(ownerId, input, startDate, ts) {
  const verifyMode = input.category === 'Limit' ? 'manual' : (input.verifyMode || 'manual');
  const data = {
    ownerId,
    category: input.category,
    content: input.content.trim(),
    verifyMode,
    startDate,
    status: 'active',
    createdAt: ts,
    updatedAt: ts,
  };
  if (verifyMode === 'study') {
    data.targetMinutes = Number(input.targetMinutes);
    data.activityId = input.activityId || null;
    data.activityName = String(input.activityName || (data.activityId ? '' : '전체 학습')).trim().slice(0, 80);
  }
  if (canPinFriendPlan(data)) data.planSlot = friendPlanSlot(data, input.planSlot);
  for (const key of EXTRA_KEYS[input.category]) data[key] = input[key];
  if (input.category === 'Routine') {
    data.days = WEEKDAY_NAMES.filter((d) => input.days.includes(d));
  }
  return data;
}

export const friendPlanRenameUpdate = (content, ts) => ({ content: content.trim(), updatedAt: ts });
/** 하루 계획 칸 바꾸기(''이면 고정 해제). 조건 필드가 아니라 정산과 무관하다. */
export const friendPlanSlotUpdate = (plan, slot, ts) => ({ planSlot: friendPlanSlot(plan, slot), updatedAt: ts });
export const friendPlanDeleteUpdate = (deletedDate, ts) => ({ status: 'deleted', deletedDate, updatedAt: ts });
export const friendGoalCompleteUpdate = (date, ts) => ({ status: 'completed', completedAt: date, updatedAt: ts });
export const friendGoalUndoUpdate = (ts, del) => ({ status: 'active', completedAt: del, updatedAt: ts });

/** 인증 기록. id가 null이면 자동 ID (제한 계획) */
export function friendCheckInDoc(plan, ownerId, date, ts, { source, achievedMinutes } = {}) {
  const resolvedSource = source || (plan.verifyMode === 'study' ? 'auto' : 'manual');
  const data = {
    planId: plan.id,
    ownerId,
    date,
    source: resolvedSource,
    createdAt: ts,
  };
  if (resolvedSource === 'auto') {
    data.achievedMinutes = Math.min(1440, Math.max(0, Math.floor(Number(achievedMinutes) || 0)));
  }
  return {
    id: plan.category === 'Limit' ? null : `${plan.id}_${date}`,
    data,
  };
}

export function friendRestDoc(ownerId, date, ts) {
  return {
    id: `${ownerId}_rest_${date.slice(0, 7)}`,
    data: { ownerId, type: 'rest', date, createdAt: ts },
  };
}

export function presenceDoc({
  uid,
  baseDate,
  studying,
  sessionStartedAt = null,
  activityName = '',
  activityColor = '',
  todayBaseMinutes = 0,
  pet = null,
  recentMinutes = null,
  sharedQuests = undefined,
  topStat = undefined,
  ts,
}) {
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(activityColor || '') ? activityColor : '';
  const todayMinutes = clampDayMinutes(todayBaseMinutes);
  // 최근 7일 하루 총 공부 시간(분, 오래된 날 → baseDate). 마지막 칸은 todayBaseMinutes와 같게 맞춘다.
  // 학습 기록을 아직 못 읽었으면 null. 활동별 비율·시간대는 저장하지 않는다.
  let recent = null;
  if (Array.isArray(recentMinutes)) {
    recent = recentMinutes.slice(-RECENT_DAYS).map(clampDayMinutes);
    while (recent.length < RECENT_DAYS) recent.unshift(0);
    recent[RECENT_DAYS - 1] = todayMinutes;
  }
  // 펫은 종류와 단계(0~5)만 공유한다. 펫을 껐으면 둘 다 null. 목표 시간·달성률은 저장하지 않는다.
  const petType = PET_IDS.includes(pet?.type) ? pet.type : null;
  const stage = Math.floor(Number(pet?.stage));
  const petStage = petType ? (Number.isFinite(stage) ? Math.max(0, Math.min(5, stage)) : 0) : null;
  const doc = {
    uid,
    baseDate,
    studying: Boolean(studying),
    sessionStartedAt: studying ? Math.floor(Number(sessionStartedAt)) : null,
    activityName: studying ? String(activityName || '').trim().slice(0, 80) : '',
    activityColor: studying ? safeColor : '',
    todayBaseMinutes: todayMinutes,
    recentMinutes: recent,
    petType,
    petStage,
    heartbeatAt: ts,
  };
  if (sharedQuests !== undefined) {
    doc.sharedQuests = Array.isArray(sharedQuests) ? sharedQuests.slice(0, 5) : null;
  }
  if (topStat !== undefined) {
    doc.topStat = typeof topStat === 'string' && topStat.trim() ? topStat.trim().slice(0, 50) : null;
  }
  return doc;
}

/** 고칠 벌금 금액 입력 검사. 문제가 없으면 '' (지우기는 0을 따로 쓴다) */
export function fineAmountError(amount) {
  if (!Number.isInteger(amount)) return '금액을 숫자로 적어 주세요.';
  if (amount < 1) return '0원으로 만들려면 지우기를 눌러 주세요.';
  if (amount > MAX_FINE_ADJUST) return `${MAX_FINE_ADJUST.toLocaleString('ko-KR')}원까지 적을 수 있어요.`;
  return '';
}

/** 벌금 고치기 문서(friendGroups/{groupId}/fineAdjustments/{벌금 내역 ID}). amount 0은 지운 벌금 */
export function fineAdjustmentDoc(amount, ts) {
  return { amount, updatedAt: ts };
}
