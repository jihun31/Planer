// 실시간 공부 현황(열품타 방식) 계산 및 포맷 (순수 함수).
import { PET_IDS, petTypeById } from '../pet/petModel.mjs';

export const HEARTBEAT_INTERVAL_MS = 3 * 60 * 1000; // 3분마다 heartbeat (시간당 20회 쓰기)
export const STALE_PRESENCE_MS = 6 * 60 * 1000;     // 6분 이상 갱신 없으면 연결 끊김으로 간주

/** 날짜 D의 새벽 5시(KST)의 UTC epoch ms */
export function kstDayStartMs(date) {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 5 - 9, 0, 0);
}

function toMillis(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value.toMillis === 'function') return value.toMillis();
  if (value && typeof value.seconds === 'number') return value.seconds * 1000;
  return 0;
}

/**
 * 멤버 1명의 현재 실시간 공부 상태를 계산한다.
 * - heartbeat가 끊겼거나 날짜가 어제이면 유령 공부로 표시하지 않는다.
 * - 공부 중이면 sessionStartedAt부터 경과 초를 로컬에서 더해 초 단위 쓰기 없이 실시간 표시한다.
 */
export function effectiveMemberPresence(presence, today, nowMs = Date.now()) {
  if (!presence || presence.baseDate !== today) {
    return {
      studying: false,
      stale: false,
      activityName: '',
      activityColor: '',
      baseMinutes: 0,
      sessionSeconds: 0,
      totalSeconds: 0,
    };
  }

  const baseMinutes = Math.max(0, Math.min(1440, Number(presence.todayBaseMinutes) || 0));
  const heartbeatMs = toMillis(presence.heartbeatAt);
  const fresh = heartbeatMs > 0 && nowMs - heartbeatMs <= STALE_PRESENCE_MS;

  if (presence.studying && typeof presence.sessionStartedAt === 'number' && presence.sessionStartedAt > 0) {
    if (!fresh) {
      return {
        studying: false,
        stale: true,
        activityName: '',
        activityColor: '',
        baseMinutes,
        sessionSeconds: 0,
        totalSeconds: baseMinutes * 60,
      };
    }
    const effectiveStart = Math.max(presence.sessionStartedAt, kstDayStartMs(today));
    const sessionSeconds = Math.max(0, Math.floor((nowMs - effectiveStart) / 1000));
    return {
      studying: true,
      stale: false,
      activityName: presence.activityName || '공부 중',
      activityColor: presence.activityColor || '#6366f1',
      baseMinutes,
      sessionSeconds,
      totalSeconds: Math.min(86400, baseMinutes * 60 + sessionSeconds),
    };
  }

  return {
    studying: false,
    stale: false,
    activityName: '',
    activityColor: '',
    baseMinutes,
    sessionSeconds: 0,
    totalSeconds: baseMinutes * 60,
  };
}

/** 초를 HH:MM:SS 형식으로 포맷 */
export function formatStudyClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/** 분을 'N시간 M분' 형식으로 포맷 */
export function formatStudyMinutes(minutes) {
  const m = Math.max(0, Math.floor(minutes || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}분`;
  return rem === 0 ? `${h}시간` : `${h}시간 ${rem}분`;
}

/** 열품타 보드 정렬: 공부 중인 사람 우선 → 오늘 공부 시간 많은 순 → 이름순 */
export function sortPresenceBoard(entries) {
  return [...entries].sort(
    (a, b) =>
      Number(b.presence.studying) - Number(a.presence.studying) ||
      b.presence.totalSeconds - a.presence.totalSeconds ||
      (a.member.displayName || '').localeCompare(b.member.displayName || '', 'ko')
  );
}

/**
 * 친구가 공유한 펫(종류·단계)을 화면에 보일 값으로 바꾼다.
 * - 펫을 껐거나 펫 정보가 없는(이전 버전) 친구는 null → 프로필 사진이나 이름 첫 글자로 표시.
 * - 다른 날짜(어제 등)에 저장된 값이면 0단계(시작 전)로 본다.
 */
export function sharedPetOf(presence, today) {
  if (!presence || !PET_IDS.includes(presence.petType)) return null;
  const raw = Math.floor(Number(presence.petStage));
  const stage = presence.baseDate === today && Number.isFinite(raw) ? Math.max(0, Math.min(5, raw)) : 0;
  const type = petTypeById(presence.petType);
  return { pet: type.id, type, stage, stageName: type.names[stage] };
}
