// 친구 그룹 깨우기(nudge) 순수 로직 (docs/friend-groups-design.md 2.9)
// 문서: friendGroups/{groupId}/nudges/{fromUid}_{toUid} — 보낸 사람·받는 사람 한 쌍에 문서 하나를 덮어쓴다.
import { PET_IDS } from '../pet/petModel.mjs';

export const NUDGE_COOLDOWN_MS = 5 * 60 * 1000;
export const NUDGE_MESSAGE_MAX = 30;

export const nudgeId = (fromUid, toUid) => `${fromUid}_${toUid}`;

/** 한마디: 줄바꿈·연속 공백을 한 칸으로, 앞뒤 공백을 지우고 30자까지 */
export function normalizeNudgeMessage(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, NUDGE_MESSAGE_MAX);
}

/** 보낼 문서. pet은 보낸 때의 { type, stage } 또는 null(펫 끔). seenAt은 받는 사람이 채운다. */
export function nudgeDoc({ fromUid, toUid, fromName, message = '', pet = null, sentDate, ts }) {
  const petType = PET_IDS.includes(pet?.type) ? pet.type : null;
  const stage = Math.floor(Number(pet?.stage));
  return {
    fromUid,
    toUid,
    fromName: String(fromName || '').trim().slice(0, 30),
    message: normalizeNudgeMessage(message),
    petType,
    petStage: petType ? (Number.isFinite(stage) ? Math.max(0, Math.min(5, stage)) : 0) : null,
    sentDate,
    sentAt: ts,
    seenAt: null,
  };
}

/** 알림 한 줄. 제목과 내용을 나누지 않는다. */
export function nudgeText({ fromName, message }) {
  const name = String(fromName || '친구');
  const text = normalizeNudgeMessage(message);
  return text ? `⏰ ${name}: ${text}` : `⏰ ${name}님이 깨웠어요`;
}

const millisOf = (ts) => {
  if (ts == null) return null;
  if (typeof ts === 'number') return ts;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  return null;
};

/**
 * 보낸 사람 화면의 상태. 오늘(새벽 5시 기준) 보낸 깨우기만 보여 준다.
 * 같은 상대에게는 마지막으로 보낸 뒤 5분이 지나야 다시 보낼 수 있다. 앱 화면에서만 막는다(규칙은 막지 않는다).
 * cooldown=false(숨은 개발자 모드)면 대기 없이 바로 다시 보낼 수 있다.
 */
export function sentNudgeStatus(nudge, today, nowMs, { cooldown = true } = {}) {
  const sentMs = millisOf(nudge?.sentAt);
  const waitMs = !cooldown ? 0
    : sentMs == null ? (nudge ? NUDGE_COOLDOWN_MS : 0) : Math.max(0, sentMs + NUDGE_COOLDOWN_MS - nowMs);
  if (!nudge || nudge.sentDate !== today) return { shown: false, waitMs, seen: false, sentMs };
  return { shown: true, waitMs, seen: nudge.seenAt != null, sentMs };
}

/** 'M:SS' — 다시 보낼 수 있을 때까지 남은 시간 */
export function formatNudgeWait(ms) {
  const sec = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** 받는 쪽이 띄울 깨우기: 나에게 온 것 중 아직 안 봤고 오늘(새벽 5시 기준) 보낸 것만, 보낸 순서대로 */
export function nudgesToShow(nudges, myUid, today) {
  return (nudges || [])
    .filter((n) => n.toUid === myUid && n.seenAt == null && n.sentDate === today)
    .sort((a, b) => (millisOf(a.sentAt) ?? 0) - (millisOf(b.sentAt) ?? 0));
}

/** 같은 깨우기를 한 번만 띄우기 위한 키(같은 쌍 문서를 다시 보내면 sentAt이 바뀐다) */
export const nudgeShowKey = (groupId, nudge) => `${groupId}/${nudge.id}/${millisOf(nudge.sentAt) ?? nudge.sentDate}`;
