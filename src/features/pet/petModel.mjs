import { arrivalsByDate, plannerClock } from '../habits/arrivalCore.mjs';
import { duration } from '../learning/learningStats.mjs';

// 설정 창의 펫 선택은 이 분류 순서로 나눠 보여 준다.
export const PET_GROUPS = Object.freeze([
  { id: 'animal', label: '동물' },
  { id: 'character', label: '캐릭터' },
  { id: 'yorushika', label: '요루시카' },
]);

export const PET_TYPES = Object.freeze([
  { id: 'cat', group: 'animal', label: '삼색 고양이', emoji: '🐱', accent: '#f59e0b', names: ['실타래 옆잠', '기지개', '실타래 쫓기', '실타래 놀이', '분홍 실 뜨개질', '창가의 휴식'] },
  { id: 'owl', group: 'animal', label: '부엉이', emoji: '🦉', accent: '#7a4f9e', names: ['가지에 엎드려 꿀잠', '팔레트를 든 화가', '첫 붓질', '별 그리기', '초승달 그리기', '별밤 완성'] },
  { id: 'shiba', group: 'animal', label: '시바견', emoji: '🐕', accent: '#ea580c', names: ['방석 낮잠', '주먹밥 앞에서', '도시락 열기', '보따리 물기', '소풍 길', '꽃밭 도시락'] },
  { id: 'dragon', group: 'animal', label: '아기 용', emoji: '🐉', accent: '#10b981', names: ['밀가루 포대 낮잠', '체로 밀가루 치기', '반죽 치대기', '고양이빵 빚기', '화덕 불꽃', '황금 고양이빵'] },
  { id: 'redpanda', group: 'animal', label: '레서판다', emoji: '🎋', accent: '#d9552b', names: ['가지 위 낮잠', '코끝의 댓잎', '대나무 당기기', '엉덩방아', '댓잎 간식', '배부른 휴식'] },
  { id: 'pigs', group: 'animal', label: '아기 돼지 삼형제', emoji: '🐷', accent: '#e58fa0', names: ['잔디밭 낮잠', '짚으로 집 짓기', '통나무집', '벽돌 쌓기', '벽돌집 올리기', '벽돌집 완성'] },
  { id: 'bremen', group: 'animal', label: '브레멘 음악대', emoji: '🎺', accent: '#8a6a4f', names: ['잠든 당나귀', '개와의 만남', '고양이와 함께', '수탉의 합류', '창가의 동물 탑', '집 안 잔치'] },
  { id: 'hedgehog', group: 'animal', label: '고슴도치', emoji: '🍁', accent: '#b4572b', names: ['잎 위의 낮잠', '단풍잎 구경', '잎 끌어오기', '가지 골조', '절반 지은 단풍집', '단풍집 완성'] },
  { id: 'octopus', group: 'animal', label: '문어', emoji: '🎶', accent: '#e0607a', names: ['바위 곁 낮잠', '소라 듣기', '조개 박자', '북 연습', '바닥 연주', '물결 위 합주'] },
  { id: 'morten', group: 'animal', label: '모르텐', emoji: '🦢', accent: '#d9a441', names: ['깃털 속 낮잠', '거위 등에 올라타기', '날아오르기', '호숫가에서 거위 돕기', '물고기 선물', '기러기 무리 합류'] },
  { id: 'bookfox', group: 'animal', label: '책 먹는 여우', emoji: '📚', accent: '#c4511f', names: ['책 베개 낮잠', '책장에서 고르기', '책 펼쳐 읽기', '소금 후추 뿌리기', '책 먹으며 독서', '작가가 된 여우'] },
  { id: 'deer', group: 'animal', label: '사슴', emoji: '🦌', accent: '#c98842', names: ['억새 곁 낮잠', '바람의 인사', '물떼새와 뛰기', '엉덩방아', '바람을 타고', '낮달 아래 도약'] },
  { id: 'raccoon', group: 'animal', label: '라쿤', emoji: '🦝', accent: '#7a8c99', names: ['꼬리 베개 낮잠', '분홍 솜사탕 담그기', '빈 앞발 갸웃', '노란 솜사탕 담그기', '물속 뒤지기', '바위 위 솜사탕 한입'] },
  { id: 'maomao', group: 'character', label: '마오마오', emoji: '🌿', accent: '#2f7d5b', names: ['출근 전', '약방 출근', '약재 손질', '몰래 건 경고', '독 맛보기', '연회 단장'] },
  { id: 'frieren', group: 'character', label: '프리렌', emoji: '📖', accent: '#5b8fb9', names: ['늦잠', '마도서 수집', '미믹 소동', '투키스', '마력 해방', '푸른 꽃밭'] },
  { id: 'esther', group: 'character', label: '에스더', emoji: '🥛', accent: '#c06c84', names: ['방전', '출근 완료', '노트북으로 작업', '초코우유 짠', '멘탈 붕괴', '화이팅~!'] },
  { id: 'chidori', group: 'yorushika', label: '물떼새', emoji: '🐦', accent: '#3d7ea6', names: ['객석의 사슴', '무대의 스이', '기타의 나부나', '부두의 소년', '춤추는 사슴', '모래의 바다'] },
  { id: 'corgi', group: 'yorushika', label: '웰시코기', emoji: '🐶', accent: '#d08a3c', names: ['카푸치노 낮잠', '카세트 재생', '밀짚모자 여정', '여름 바다', '종이비행기', '봄도둑'] },
  { id: 'amy', group: 'yorushika', label: '에이미', emoji: '✉️', accent: '#7a8fa6', names: ['식은 커피', '첫 편지', '떠나는 길', '사진 한 장', '달밤 자전거', '엘마에게'] },
  { id: 'elma', group: 'yorushika', label: '엘마', emoji: '🖋️', accent: '#4f7c8a', names: ['차창의 잠', '도착한 상자', '뒤따르는 길', '비와 카푸치노', '바다의 만년필', '노틸러스'] },
  { id: 'gento', group: 'yorushika', label: '환등', emoji: '🏮', accent: '#b5651d', names: ['배 위 낮잠', '보석 문 제비', '브레멘', '바람의 꼭대기', '달밤의 도약', '꽃 모자와 환등'] },
  { id: 'gento2', group: 'yorushika', label: '환등 2', emoji: '🌕', accent: '#8a6fb0', names: ['노인과 바다', '좌우맹', '치노카테', '브레멘', '달에 짖다', '마타사부로'] },
  { id: 'nininsho', group: 'yorushika', label: '이인칭', emoji: '🐙', accent: '#b8434a', names: ['꽃 그늘 낮잠', '손 든 아이', '열차의 소년', '춤추는 화성인', '날개 비행사', '노 젓는 소년'] },
  { id: 'yorumembers', group: 'yorushika', label: '멤버', emoji: '🎸', accent: '#8b1e2b', names: ['n-buna', '平畑徹也', 'Masack', 'キタニタツヤ', '下鶴光康', 'suis'] },
]);

export const PET_IDS = Object.freeze(PET_TYPES.map(item => item.id));
const STAGE_THRESHOLDS = Object.freeze([0, 0, 25, 50, 75, 100]);
export const STAGE_LABELS = Object.freeze(['시작 전', '일과 시작', '목표 25%', '목표 50%', '목표 75%', '목표 100%']);
export const DEFAULT_STAGE_ART = Object.freeze([0, 1, 2, 3, 4, 5]);

export const DEFAULT_PET_PREFERENCES = Object.freeze({
  pet: 'cat',
  enabled: true,
  stageArtByPet: Object.freeze({}),
  // 활동 id → 펫 id. 그 활동 타이머가 도는 동안 기본 펫(pet) 대신 보인다.
  petByActivity: Object.freeze({}),
  // 활동 id → { 펫 id → 구간 그림 }. 활동이 펫을 바꿨다가 돌아와도 그 펫의 그림을 기억한다.
  // 없으면 그 펫의 stageArtByPet(없으면 기본 0~5)을 따른다.
  stageArtByActivity: Object.freeze({}),
  // 설정 창 목록에서 숨긴 펫 id. 지정(pet·petByActivity)과 타이머 표시에는 영향이 없다.
  hiddenPets: Object.freeze([]),
});

export function petTypeById(id) {
  return PET_TYPES.find(item => item.id === id) || PET_TYPES[0];
}

export function isDefaultStageArt(stageArt) {
  return Array.isArray(stageArt) && stageArt.length === 6 && stageArt.every((art, stage) => art === stage);
}

function isStageArt(raw) {
  return Array.isArray(raw) && raw.length === 6 && raw.every(n => Number.isInteger(n) && n >= 0 && n <= 5);
}

export function normalizeStageArt(raw) {
  return isStageArt(raw) ? [...raw] : [...DEFAULT_STAGE_ART];
}

const isPlainObject = raw => Boolean(raw) && typeof raw === 'object' && !Array.isArray(raw);

function readStageArtByPet(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result = {};
  for (const [petId, value] of Object.entries(raw)) {
    if (!PET_IDS.includes(petId)) continue;
    const normalized = normalizeStageArt(value);
    if (!isDefaultStageArt(normalized)) result[petId] = normalized;
  }
  return result;
}

function readPetByActivity(raw) {
  if (!isPlainObject(raw)) return {};
  const result = {};
  for (const [activityId, petId] of Object.entries(raw)) {
    if (activityId && PET_IDS.includes(petId)) result[activityId] = petId;
  }
  return result;
}

function readHiddenPets(raw) {
  if (!Array.isArray(raw)) return [];
  return PET_IDS.filter(id => raw.includes(id));
}

/** 펫 숨기기/보이기 바꾸기: 숨김 목록을 펫 목록 순서로 돌려준다. */
export function withHiddenPet(hiddenPets, petId, hidden) {
  const next = new Set(readHiddenPets(hiddenPets));
  if (hidden) next.add(petId);
  else next.delete(petId);
  return readHiddenPets([...next]);
}

/** 지금 보일 펫: 켜 둔 타이머의 활동에 펫을 정해 뒀으면 그 펫, 아니면(타이머 꺼짐·직접 입력·미지정) 기본 펫. */
export function visiblePetId(prefs, activityId = null) {
  const own = activityId ? prefs?.petByActivity?.[activityId] : null;
  if (PET_IDS.includes(own)) return own;
  return PET_IDS.includes(prefs?.pet) ? prefs.pet : DEFAULT_PET_PREFERENCES.pet;
}

/** 활동 펫 바꾸기: petId가 없거나(기본 펫) 모르는 펫이면 그 활동 항목을 지운다. */
export function withActivityPet(petByActivity, activityId, petId) {
  const next = readPetByActivity(petByActivity);
  if (!activityId) return next;
  if (PET_IDS.includes(petId)) next[activityId] = petId;
  else delete next[activityId];
  return next;
}

export function stageArtForPet(prefs, petId) {
  return normalizeStageArt(prefs?.stageArtByPet?.[petId]);
}

function readStageArtByActivity(raw) {
  if (!isPlainObject(raw)) return {};
  const result = {};
  for (const [activityId, byPet] of Object.entries(raw)) {
    if (!activityId || !isPlainObject(byPet)) continue;
    const pets = {};
    for (const [petId, value] of Object.entries(byPet)) {
      if (PET_IDS.includes(petId) && isStageArt(value)) pets[petId] = [...value];
    }
    if (Object.keys(pets).length) result[activityId] = pets;
  }
  return result;
}

/** 활동에 이 펫의 구간 그림을 따로 정해 뒀는지 */
export function hasActivityStageArt(prefs, activityId, petId) {
  return Boolean(activityId) && isStageArt(prefs?.stageArtByActivity?.[activityId]?.[petId]);
}

/** 보일 구간 그림: 활동에 그 펫 그림을 따로 정해 뒀으면 그것, 아니면 그 펫의 그림(stageArtByPet, 없으면 기본 0~5). */
export function stageArtFor(prefs, petId, activityId = null) {
  return hasActivityStageArt(prefs, activityId, petId)
    ? [...prefs.stageArtByActivity[activityId][petId]]
    : stageArtForPet(prefs, petId);
}

/** 활동의 구간 그림 바꾸기: stageArt가 null이면(기본값으로) 그 활동·펫 항목을 지운다. */
export function withActivityStageArt(stageArtByActivity, activityId, petId, stageArt) {
  const next = readStageArtByActivity(stageArtByActivity);
  if (!activityId || !PET_IDS.includes(petId)) return next;
  const pets = { ...next[activityId] };
  if (isStageArt(stageArt)) pets[petId] = [...stageArt];
  else delete pets[petId];
  if (Object.keys(pets).length) next[activityId] = pets;
  else delete next[activityId];
  return next;
}

export function withStageArt(stageArt, stage, art) {
  const next = normalizeStageArt(stageArt);
  if (Number.isInteger(stage) && stage >= 0 && stage <= 5 && Number.isInteger(art) && art >= 0 && art <= 5) {
    next[stage] = art;
  }
  return next;
}

export function stopStageArtAt(stageArt, stage, art) {
  const next = normalizeStageArt(stageArt);
  if (!Number.isInteger(stage) || stage < 0 || stage > 5) return next;
  const fill = Number.isInteger(art) && art >= 0 && art <= 5 ? art : next[stage];
  for (let i = stage; i <= 5; i++) next[i] = fill;
  return next;
}

export function readPetPreferences(raw) {
  let parsed = raw;
  if (typeof raw === 'string') {
    try { parsed = JSON.parse(raw); } catch { parsed = null; }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ...DEFAULT_PET_PREFERENCES, stageArtByPet: {}, petByActivity: {}, stageArtByActivity: {}, hiddenPets: [] };
  }
  return {
    pet: PET_IDS.includes(parsed.pet) ? parsed.pet : DEFAULT_PET_PREFERENCES.pet,
    enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_PET_PREFERENCES.enabled,
    stageArtByPet: readStageArtByPet(parsed.stageArtByPet),
    petByActivity: readPetByActivity(parsed.petByActivity),
    stageArtByActivity: readStageArtByActivity(parsed.stageArtByActivity),
    hiddenPets: readHiddenPets(parsed.hiddenPets),
  };
}

/** 오늘(새벽 5시 기준) 기록·통제 블록이 있거나 타이머가 돌고 있으면 하루 일과를 시작한 것으로 본다. */
export function isDayStarted(blocks, runningStartTs, today) {
  if (!today) return false;
  if (arrivalsByDate(blocks).has(today)) return true;
  if (Number.isFinite(runningStartTs) && plannerClock(runningStartTs).date === today) return true;
  return false;
}

/**
 * 오늘 펫 단계 계산:
 * - 0단계: 하루 일과 시작 전
 * - 1단계: 하루 일과를 시작하면 바로 진입 (0% ~ 25% 미만)
 * - 2~5단계: 목표 학습 시간의 25% / 50% / 75% / 100% 이상
 */
export function petProgress({
  pet = DEFAULT_PET_PREFERENCES.pet,
  todayMinutes = 0,
  goalMinutes = 0,
  started = false,
  studying = false,
  stageArt = null,
} = {}) {
  const type = petTypeById(pet);
  const minutes = Math.max(0, Number.isFinite(todayMinutes) ? todayMinutes : 0);
  const goal = Number.isFinite(goalMinutes) && goalMinutes > 0 ? goalMinutes : 0;
  const active = Boolean(started) || minutes > 0;
  const ratio = goal > 0 ? (minutes / goal) * 100 : 0;
  const pct = goal > 0 ? Math.round(ratio) : 0;

  let stage = 0;
  if (active) {
    if (!goal) stage = 1;
    else if (ratio >= 100) stage = 5;
    else if (ratio >= 75) stage = 4;
    else if (ratio >= 50) stage = 3;
    else if (ratio >= 25) stage = 2;
    else stage = 1;
  }

  let nextText = '일과를 시작하면 1단계';
  let nextMinutes = null;
  if (stage === 5) {
    nextText = '목표 100% 달성!';
    nextMinutes = 0;
  } else if (stage >= 1) {
    if (!goal) {
      nextText = '목표 설정 시 2~5단계 진행';
    } else {
      const targetThreshold = STAGE_THRESHOLDS[stage + 1];
      const targetMinutes = Math.ceil((goal * targetThreshold) / 100);
      nextMinutes = Math.max(1, targetMinutes - minutes);
      nextText = `다음 단계까지 ${duration(nextMinutes)}`;
    }
  }

  const artMap = normalizeStageArt(stageArt);
  // 공부 중이 아니면 시작 전(0단계) 구간 그림을 보인다.
  const idleArtStage = artMap[0];
  const artStage = studying ? artMap[stage] : idleArtStage;

  return {
    pet: type.id,
    type,
    stage,
    artStage,
    idleArtStage,
    stageName: type.names[artStage],
    pct,
    hasGoal: goal > 0,
    todayMinutes: minutes,
    goalMinutes: goal,
    nextMinutes,
    nextText,
  };
}

/**
 * 지금 보일 펫의 진행: 켜 둔 타이머의 활동 펫(없으면 기본 펫)과 그 활동의 구간 그림을 같은 하루 목표 달성률로 계산한다.
 * idle은 타이머가 꺼졌을 때 보일 기본 펫(친구에게 앱을 닫을 때 보낼 그림). 펫을 껐으면 둘 다 null.
 * inputs: petProgress의 todayMinutes·goalMinutes·started·studying.
 */
export function visiblePetProgress(prefs, activityId, inputs = {}) {
  if (!prefs?.enabled) return { current: null, idle: null };
  const pet = visiblePetId(prefs, activityId);
  const current = petProgress({ ...inputs, pet, stageArt: stageArtFor(prefs, pet, activityId) });
  const same = pet === prefs.pet && !hasActivityStageArt(prefs, activityId, pet);
  const idle = same ? current
    : petProgress({ ...inputs, studying: false, pet: prefs.pet, stageArt: stageArtForPet(prefs, prefs.pet) });
  return { current, idle };
}

/**
 * 타이머 팝업 펫 그림 일정: 타이머를 켠 시각부터 바뀔 그림 번호를 시각 순서로 돌려준다.
 * - 생활 타이머(fixedStage=0): 그 단계 그림 하나로 고정한다.
 * - 공부 타이머: 오늘 기록(todayMinutes)에 경과 시간이 더해져 25/50/75/100% 구간을 넘는 시각마다 다음 단계 그림.
 *   켜 둔 타이머는 일과를 시작한 것으로 보므로 1단계부터다. 학습 기록에 들어가지 않는 활동(live=false)은 지금 단계에 머문다.
 * 팝업·떠 있는 카드는 petArtAt으로 지금 그림을 고르기만 한다.
 */
export function petTimerSchedule({
  todayMinutes = 0,
  goalMinutes = 0,
  stageArt = null,
  startTs = 0,
  fixedStage = null,
  live = true,
} = {}) {
  const artMap = normalizeStageArt(stageArt);
  if (Number.isInteger(fixedStage) && fixedStage >= 0 && fixedStage <= 5) {
    return [{ at: startTs, stage: fixedStage, art: artMap[fixedStage] }];
  }
  const now = petProgress({ todayMinutes, goalMinutes, started: true });
  const schedule = [{ at: startTs, stage: now.stage, art: artMap[now.stage] }];
  if (!live || !now.hasGoal) return schedule;
  for (let stage = now.stage + 1; stage <= 5; stage++) {
    const need = Math.ceil((now.goalMinutes * STAGE_THRESHOLDS[stage]) / 100) - now.todayMinutes;
    schedule.push({ at: startTs + Math.max(0, need) * 60000, stage, art: artMap[stage] });
  }
  return schedule;
}

/**
 * 설정 창 배지 옆 작은 그림 번호: 타이머와 같은 일정(petTimerSchedule)으로 고른다.
 * 통제 활동(control)은 생활 타이머처럼 0단계 구간 그림, 기본 펫·기록 활동은 5단계(목표 100%) 구간 그림
 * (「여기서 멈추기」를 했으면 멈춘 단계 그림).
 */
export function badgeArtStage(prefs, petId, activityId = null, control = false) {
  const stageArt = stageArtFor(prefs, petId, activityId);
  return petTimerSchedule({ stageArt, fixedStage: control ? 0 : 5 })[0].art;
}

// 타이머 팝업의 그림 박스: 높이는 고정, 폭은 여백을 잘라 낸 그림 비율대로(너무 넓은 그림만 줄인다).
const PET_TIMER_ART_HEIGHT = 84;
const PET_TIMER_ART_MAX_WIDTH = 116;
export function petTimerArtWidth(ratio) {
  const safe = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  return Math.max(1, Math.min(PET_TIMER_ART_MAX_WIDTH, Math.round(PET_TIMER_ART_HEIGHT * safe)));
}

/** 일정에서 지금(nowTs) 보여 줄 항목. 아직 시작 전이면 첫 항목. */
export function petArtAt(schedule, nowTs) {
  if (!Array.isArray(schedule) || schedule.length === 0) return null;
  let current = schedule[0];
  for (const entry of schedule) if (entry.at <= nowTs) current = entry;
  return current;
}

/**
 * 펫 단계에 쓸 오늘 학습 분: 저장된 기록(todayMinutes)에 켜 둔 공부 타이머가 지난 분을 더한다.
 * 학습 기록에 들어가지 않는 활동(counts=false)이면 더하지 않는다. 팝업 일정(petTimerSchedule)과 같은 순간에 단계가 오른다.
 */
export function liveTodayMinutes({ todayMinutes = 0, elapsedMinutes = 0, counts = true } = {}) {
  const base = Number.isFinite(todayMinutes) ? Math.max(0, todayMinutes) : 0;
  const extra = counts && Number.isFinite(elapsedMinutes) ? Math.max(0, Math.floor(elapsedMinutes)) : 0;
  return base + extra;
}

/**
 * 친구 그룹 presence·깨우기에 공유할 펫 값(표시 중인 그림 번호). 펫이 꺼졌으면 null.
 * idleType·idleStage는 타이머가 꺼졌을 때(앱을 닫을 때) 보일 펫: 활동 펫이 보이는 중이면 기본 펫의 진행(idleProgress)을 넘긴다.
 */
export function sharedPetFromProgress(progress, idleProgress = progress) {
  if (!progress) return null;
  const idle = idleProgress || progress;
  return { type: progress.pet, stage: progress.artStage, idleType: idle.pet, idleStage: idle.idleArtStage };
}
