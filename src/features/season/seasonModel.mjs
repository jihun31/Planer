// 시즌제 목표 · 스탯 · 마비노기식 스킬 도감 · 협동 레이드 공용 순수 모델
import { isStudyBlock } from '../planner/blockKind.mjs';
import { dateShift } from '../learning/learningStats.mjs';

export const STAT_PALETTE = Object.freeze([
  '#6366f1', '#3b82f6', '#0ea5e9', '#14b8a6', '#10b981', '#84cc16',
  '#f59e0b', '#f97316', '#ef4444', '#ec4899', '#8b5cf6', '#64748b',
]);

export const STAT_EMOJI_GROUPS = Object.freeze([
  ['투자·공부', ['📈', '💰', '📚', '📖', '✍️', '📝', '💻', '🤖', '🧠', '🎯']],
  ['운동·건강', ['🏃', '🏋️', '🧘', '🚴', '🏊', '💪', '😴', '🥗', '💧']],
  ['취미·창작', ['🎸', '🎹', '🎨', '📷', '🎬', '🎮', '🧩', '🪴']],
  ['언어·생활', ['🌍', '🗣️', '📓', '🌱', '🙏', '☕', '⏰', '✨']],
]);

export const BOSS_EMOJIS = Object.freeze([
  '🐉', '👾', '👹', '🦖', '🦈', '👻', '🤖', '🔥', '🌋', '🏰', '⛰️', '🎯', '🏆', '💣',
]);

export const STARTER_STATS = Object.freeze([
  { id: 'stat-study', emoji: '📚', name: '공부/지식', color: '#6366f1', kind: 'multi', xp: 0, seasonXp: 0, archived: false },
  { id: 'stat-dev', emoji: '💻', name: '개발/작업', color: '#10b981', kind: 'multi', xp: 0, seasonXp: 0, archived: false },
  { id: 'stat-hobby', emoji: '🎨', name: '취미/창작', color: '#f59e0b', kind: 'multi', xp: 0, seasonXp: 0, archived: false },
  { id: 'stat-health', emoji: '🏃', name: '운동/건강', color: '#ec4899', kind: 'single', xp: 0, seasonXp: 0, archived: false },
]);

// 스탯 없는 퀘스트의 중립 색·아이콘
export const NEUTRAL_QUEST_COLOR = '#64748b';
export const MAX_FOCUS_STATS = 2;
// 시즌 나침반: 시즌마다 적는 세 줄. 본인만 보고 친구에게 공유하지 않는다.
export const COMPASS_MAX_LENGTH = 80;
export const COMPASS_FIELDS = Object.freeze([
  { key: 'toward', label: '지향하는 모습', hint: '예: 배운 것을 직접 만들어 보는 사람' },
  { key: 'avoid', label: '거부하는 모습', hint: '예: 강의만 쌓아 두고 아무것도 만들지 않는 것' },
  { key: 'keep', label: '포기하지 않을 것', hint: '예: 7시간 수면, 주말 저녁' },
]);
export const SUBQUEST_XP = 5;
const SKILL_HOUR_XP = 15;
const MILESTONE_XP = 15;
const RANK_UP_XP = 60;
const MAX_PROMOTIONS = 100;

const isPlainObject = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const nonNegative = v => Math.max(0, Number(v) || 0);

// 보드 데이터가 같은 내용인지. Firestore가 돌려주는 필드 순서는 저장한 순서와 다를 수 있다.
export function sameData(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameData(a[key], b[key]));
}

const round1 = v => Math.round(v * 10) / 10;

// ===== 마비노기식 역순 랭크 · 수련치(pt) =====
const RANKS = ['연습', 'F', 'E', 'D', 'C', 'B', 'A', '9', '8', '7', '6', '5', '4', '3', '2', '1'];
// 랭크별 승급 필요 수련치: 초반은 빠르게, 9랭크 이후 가파르게
const RANK_REQ_PTS = [30, 50, 70, 100, 140, 180, 220, 280, 340, 420, 500, 600, 750, 900, 1100, 1400];
const MAX_RANK = RANKS.length - 1;
const PTS_PER_HOUR = 10;
const PTS_PER_DIFFICULTY = 40;
const RANK_TITLES = [[15, '마스터'], [12, '전문가'], [7, '숙련가'], [3, '수련생'], [0, '입문']];

const clampRank = r => Math.max(0, Math.min(MAX_RANK, Math.round(Number(r) || 0)));

export function rankLabel(rankIdx) {
  const idx = clampRank(rankIdx);
  if (idx === 0) return RANKS[0];
  return idx === MAX_RANK ? '1랭크 ★' : `${RANKS[idx]}랭크`;
}

export function rankReqPts(rankIdx) {
  return RANK_REQ_PTS[clampRank(rankIdx)];
}

// 시각 진화: 연습~A 브론즈 → 9~5 실버 → 4~2 골드 → 1랭크 프리즘
export function rankTier(rankIdx) {
  const idx = clampRank(rankIdx);
  if (idx === MAX_RANK) return 'prism';
  if (idx >= 12) return 'gold';
  if (idx >= 7) return 'silver';
  return 'bronze';
}

export function rankTitle(rankIdx) {
  const idx = clampRank(rankIdx);
  return RANK_TITLES.find(([from]) => idx >= from)[1];
}

export const isMaxRank = skill => clampRank(skill?.rankIdx) === MAX_RANK;

function clampDifficulty(d) {
  return Math.max(1, Math.min(5, Math.round(Number(d) || 1)));
}

// 난이도 ★1~★5 → 이정표 수련치 40~200 pt, 퀘스트 보상 40~200 XP.
const difficultyPts = d => clampDifficulty(d) * PTS_PER_DIFFICULTY;
export const questDifficultyXp = difficultyPts;
export const difficultyOfXp = xp => clampDifficulty(Math.round((Number(xp) || 80) / PTS_PER_DIFFICULTY));

export function milestonePts(item) {
  return difficultyPts(item?.difficulty);
}

// 랭크는 분야(스탯)에만 있다. 하위 스킬은 이정표 묶음이고 랭크가 없다.
// 수련치 = 이월 pt + 이번 랭크 기록 시간 × 10 + 이번 랭크에서 달성한 분야 안 모든 이정표 pt (지난 랭크 달성분은 이력으로만 남는다)
export function domainRawPts(stat, skills) {
  if (!stat) return 0;
  const milestones = (skills || []).flatMap(sk => sk.items || [])
    .filter(it => it.completed && it.completedAtRank === stat.rankIdx)
    .reduce((acc, it) => acc + milestonePts(it), 0);
  return nonNegative(stat.carryPts) + Math.round(nonNegative(stat.rankHours) * PTS_PER_HOUR) + milestones;
}

export function domainPct(stat, skills) {
  if (!stat) return 0;
  return Math.min(100, Math.round((domainRawPts(stat, skills) / rankReqPts(stat.rankIdx)) * 100));
}

export function canRankUp(stat, skills) {
  return Boolean(stat) && !isMaxRank(stat) && domainRawPts(stat, skills) >= rankReqPts(stat.rankIdx);
}

export const completedCount = skill => (skill?.items || []).filter(it => it.completed).length;

// 단일 분야(하위 스킬 1개 이하)는 1단 보드로 보인다
export const isSingleDomain = (stat, skills) => stat?.kind === 'single' && (skills?.length || 0) <= 1;

// ===== 스킬 도감 데이터 =====
function createSkill(icon, name, seed) {
  return {
    id: `sk-${seed}`,
    icon: icon || '✨',
    name,
    items: [],
  };
}

// 단일 분야가 쓰는 스킬 하나(분야 이름 그대로). 2단 분야는 하위 스킬 없이 시작한다.
function singleSkillFor(stat) {
  return createSkill(stat.emoji, stat.name, `${stat.id}-1`);
}

function normalizeItem(it, rankIdx) {
  const completed = Boolean(it.completed);
  return {
    id: String(it.id || ''),
    title: String(it.title || ''),
    difficulty: clampDifficulty(it.difficulty),
    completed,
    ...(completed ? { completedAtRank: Number.isInteger(it.completedAtRank) ? it.completedAtRank : rankIdx } : {}),
    ...(it.questId ? { questId: String(it.questId) } : {}),
  };
}

// rankIdx는 분야 랭크. resetDone이면 달성한 이정표를 지난 랭크 이력으로 돌린다(하위 스킬 랭크를 버리고 분야 랭크를 새로 시작할 때).
function normalizeSkill(sk, rankIdx, resetDone) {
  return {
    id: String(sk.id || ''),
    icon: String(sk.icon || ''),
    name: String(sk.name || ''),
    items: (Array.isArray(sk.items) ? sk.items : []).filter(isPlainObject)
      .map(it => normalizeItem(resetDone && it.completed ? { ...it, completedAtRank: 0 } : it, rankIdx)),
  };
}

// 옛 별자리 스킬트리 노드 → 분야 기본 스킬의 이정표. 달성한 노드는 시작 랭크보다 낮은 랭크 이력으로 남겨 수련치를 부풀리지 않는다.
function skillFromTree(stat, nodes) {
  const skill = singleSkillFor(stat);
  skill.items = nodes.filter(isPlainObject).map((n, idx) => normalizeItem({
    id: n.id || `mi-${stat.id}-tree-${idx}`,
    title: n.title || `${stat.name} 이정표`,
    difficulty: Math.round((Number(n.rewardXp) || 40) / 40),
    completed: n.status === 'done',
    completedAtRank: 0,
    questId: n.questId,
  }, 0));
  return skill;
}

function normalizeSkillBook(raw, stats, freshMulti) {
  const book = isPlainObject(raw.skillBook) ? raw.skillBook : null;
  const trees = isPlainObject(raw.skillTrees) ? raw.skillTrees : {};
  return Object.fromEntries(stats.map(st => {
    const list = book?.[st.id];
    if (Array.isArray(list) && (list.length || st.kind === 'multi')) {
      return [st.id, list.filter(isPlainObject).map(sk => normalizeSkill(sk, st.rankIdx, freshMulti.has(st.id)))];
    }
    if (!book && Array.isArray(trees[st.id]) && trees[st.id].length) return [st.id, [skillFromTree(st, trees[st.id])]];
    return [st.id, st.kind === 'single' ? [singleSkillFor(st)] : []];
  }));
}

function normalizeFocus(ids, stats) {
  const valid = new Set(activeStatsOf(stats).map(s => s.id));
  return [...new Set(Array.isArray(ids) ? ids : [])].filter(id => valid.has(id)).slice(0, MAX_FOCUS_STATS);
}

// 1.2.403은 하위 스킬에 활동을 연결했다. 분야에 연결이 없으면 첫 스킬 연결을 분야로 옮긴다.
function skillLinkOf(src, st) {
  if (st.activityId) return {};
  const list = isPlainObject(src.skillBook) ? src.skillBook[st.id] : null;
  const sk = Array.isArray(list) ? list.find(item => item?.activityId) : null;
  return sk ? { activityId: String(sk.activityId), linkedFrom: String(sk.linkedFrom || ''), syncedHours: nonNegative(sk.syncedHours) } : {};
}

const NEW_RANK = Object.freeze({ rankIdx: 1, hours: 0, rankHours: 0, carryPts: 0 });

// 분야 랭크. 하위 스킬에 랭크를 두던 보드(분야에 rankIdx 없음)는 단일 분야면 그 스킬 랭크·시간을 가져오고,
// 2단 분야는 새로 시작한다(옛 스킬 연결로 들어온 기록 시간만 남긴다).
function statRank(src, st, link) {
  const from = Number.isInteger(st.rankIdx) ? st
    : st.kind === 'single' && isPlainObject(src.skillBook?.[st.id]?.[0]) ? src.skillBook[st.id][0]
      : { ...NEW_RANK, hours: link.syncedHours, rankHours: link.syncedHours };
  return { rankIdx: clampRank(from.rankIdx ?? 1), hours: nonNegative(from.hours), rankHours: nonNegative(from.rankHours), carryPts: nonNegative(from.carryPts) };
}

function normalizeCompass(raw) {
  return Object.fromEntries(COMPASS_FIELDS.map(({ key }) => [key, typeof raw?.[key] === 'string' ? raw[key].trim().slice(0, COMPASS_MAX_LENGTH) : '']));
}

export function normalizeSeasonBoard(raw) {
  const src = isPlainObject(raw) ? raw : {};
  const freshMulti = new Set();
  const stats = (Array.isArray(src.stats) ? src.stats : [])
    .filter(isPlainObject)
    .map(st => {
      const kind = st.kind === 'single' ? 'single' : 'multi';
      if (kind === 'multi' && !Number.isInteger(st.rankIdx)) freshMulti.add(st.id);
      const link = skillLinkOf(src, st);
      return { ...st, kind, ...link, ...statRank(src, { ...st, kind }, link) };
    });
  const season = isPlainObject(src.season) ? { ...src.season, focusStatIds: normalizeFocus(src.season.focusStatIds, stats), compass: normalizeCompass(src.season.compass) } : null;
  return {
    season,
    stats,
    skillBook: normalizeSkillBook(src, stats, freshMulti),
    seasonPromotions: (Array.isArray(src.seasonPromotions) ? src.seasonPromotions : []).filter(isPlainObject).slice(-MAX_PROMOTIONS),
    activeQuests: Array.isArray(src.activeQuests) ? src.activeQuests : [],
    completedQuests: Array.isArray(src.completedQuests) ? src.completedQuests : [],
    vault: Array.isArray(src.vault) ? src.vault : [],
    sharedQuestIds: Array.isArray(src.sharedQuestIds) ? src.sharedQuestIds : [],
  };
}

export function activeStatsOf(stats) {
  return (stats || []).filter(s => !s.archived);
}

export function statInfo(st) {
  const xp = Math.max(0, Number(st?.xp) || 0);
  const lv = Math.floor(xp / 100) + 1;
  const inLv = xp % 100;
  return { lv, inLv, pct: inLv };
}

// 스탯을 연결하지 않은 퀘스트(statId '')는 XP 없이 그대로 둔다.
export function applyStatXp(stats, statId, delta) {
  if (!statId || !delta) return { stats: stats || [], leveledUp: null };
  let leveledUp = null;
  const next = (stats || []).map(st => {
    if (st.id !== statId) return st;
    const beforeLv = statInfo(st).lv;
    const xp = Math.max(0, (st.xp || 0) + delta);
    const seasonXp = Math.max(0, (st.seasonXp || 0) + delta);
    const afterLv = Math.floor(xp / 100) + 1;
    if (afterLv > beforeLv) leveledUp = { stat: { ...st, xp, seasonXp }, lv: afterLv };
    return { ...st, xp, seasonXp };
  });
  return { stats: next, leveledUp };
}

// 퀘스트의 세부 단계 하나를 완료·해제한 보드. 완료하면 퀘스트의 능력치에 5 XP를 준다. 퀘스트가 없으면 그대로다.
export function setSubquestDone(board, questId, subId, nextDone) {
  const quest = board.activeQuests.find(q => q.id === questId);
  const sub = quest?.subquests?.find(s => s.id === subId);
  if (!sub || Boolean(sub.done) === nextDone) return board; // 다른 기기가 먼저 완료했으면 XP를 또 주지 않는다
  const { stats } = nextDone ? applyStatXp(board.stats, quest.statId, SUBQUEST_XP) : { stats: board.stats };
  return {
    ...board,
    stats,
    activeQuests: board.activeQuests.map(q => (q.id === questId ? {
      ...q,
      subquests: (q.subquests || []).map(s => (s.id === subId ? { ...s, done: nextDone } : s)),
    } : q)),
  };
}

// ===== 스킬 도감 보드 갱신 (모두 새 보드를 돌려주고, 바뀐 게 없으면 같은 보드를 돌려준다) =====
function mapSkill(board, statId, skillId, fn) {
  const list = board.skillBook?.[statId];
  if (!list?.some(sk => sk.id === skillId)) return board;
  return { ...board, skillBook: { ...board.skillBook, [statId]: list.map(sk => (sk.id === skillId ? fn(sk) : sk)) } };
}

const mapStat = (board, statId, fn) => ({ ...board, stats: board.stats.map(s => (s.id === statId ? fn(s) : s)) });

const withXp = (board, statId, delta) => ({ ...board, stats: applyStatXp(board.stats, statId, delta).stats });

// 저장할 때 같은 변경을 최신 보드에 다시 적용하므로(useSeasonBoard), 새 항목의 id는 부르는 쪽이 한 번 정한 now로 만든다.
export function addStat(board, { name, emoji, color, kind }, now = Date.now()) {
  const stat = {
    id: `stat-${now}`,
    emoji: (emoji || '').trim() || '✨',
    name: name.trim(),
    color: color || STAT_PALETTE[board.stats.length % STAT_PALETTE.length],
    kind: kind === 'single' ? 'single' : 'multi',
    xp: 0,
    seasonXp: 0,
    archived: false,
    ...NEW_RANK,
  };
  return {
    stat,
    board: { ...board, stats: [...board.stats, stat], skillBook: { ...board.skillBook, [stat.id]: stat.kind === 'single' ? [singleSkillFor(stat)] : [] } },
  };
}

// 하위 스킬이 1개 이하인 2단 분야를 단일 분야로 되돌린다. 분야 랭크와 남은 스킬의 이정표는 그대로 쓴다.
export function convertStatToSingle(board, statId) {
  const stat = board.stats.find(s => s.id === statId);
  const skills = board.skillBook?.[statId] || [];
  if (stat?.kind !== 'multi' || skills.length > 1) return board;
  return {
    ...board,
    stats: board.stats.map(s => (s.id === statId ? { ...s, kind: 'single' } : s)),
    skillBook: { ...board.skillBook, [statId]: skills.length ? skills : [singleSkillFor(stat)] },
  };
}

// 보관하지 않은 분야끼리 자리를 바꾼다. 보관한 분야는 제자리에 둔다.
export function moveStatOrder(board, statId, delta) {
  const order = activeStatsOf(board.stats);
  const from = order.findIndex(s => s.id === statId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= order.length) return board;
  [order[from], order[to]] = [order[to], order[from]];
  let i = 0;
  return { ...board, stats: board.stats.map(s => (s.archived ? s : order[i++])) };
}

export function addSkill(board, statId, icon, name, now = Date.now()) {
  const skill = createSkill(icon, name, now);
  return { skill, board: { ...board, skillBook: { ...board.skillBook, [statId]: [...(board.skillBook?.[statId] || []), skill] } } };
}

// 하위 스킬의 이름·이모지만 바꾼다. 빈 값은 그대로 두고, 이정표는 건드리지 않는다.
export function updateSubSkill(board, statId, skillId, { name, icon }) {
  const nextName = (name || '').trim();
  const nextIcon = (icon || '').trim();
  const statEmoji = board.stats.find(s => s.id === statId)?.emoji || '';
  return mapSkill(board, statId, skillId, sk => ({ ...sk, name: nextName || sk.name, icon: nextIcon || sk.icon || statEmoji }));
}

// 2단 분야의 하위 스킬을 지운다. 단일 분야의 스킬은 분야 설정에서 분야째 지운다.
// 지운 스킬의 이정표와 연동된 퀘스트는 그대로 남고, 완료해도 completeLinkedMilestone이 찾을 이정표가 없어 보드를 그대로 돌려준다.
export function deleteSubSkill(board, statId, skillId) {
  const stat = board.stats.find(s => s.id === statId);
  const list = board.skillBook?.[statId];
  if (!stat || stat.kind === 'single' || !list?.some(sk => sk.id === skillId)) return board;
  return { ...board, skillBook: { ...board.skillBook, [statId]: list.filter(sk => sk.id !== skillId) } };
}

// 분야에 기록·통제 활동을 연결한다. 연결한 날(today)부터의 기록만 세고, 이미 쌓인 시간·XP는 그대로 둔다. 빈 activityId는 연결을 끊는다.
export function setStatActivity(board, statId, activityId, today) {
  const stat = board.stats.find(s => s.id === statId);
  if (!stat || (stat.activityId || '') === activityId) return board;
  const { activityId: _a, linkedFrom: _f, syncedHours: _h, ...rest } = stat;
  return mapStat(board, statId, () => (activityId ? { ...rest, activityId, linkedFrom: today, syncedHours: 0 } : rest));
}

// 연결된 활동의 기록 시간을 분야 시간·수련치·XP에 반영한다. 기록을 지우거나 줄이면 그만큼 되돌린다. blocks는 전체 기록이어야 한다(일부만 넘기면 시간이 줄어든다).
export function syncStatRecords(board, blocks) {
  let next = board;
  for (const st of board.stats) {
    if (!st.activityId) continue;
    const synced = nonNegative(st.syncedHours);
    const total = round1(recordedMinutes(blocks, { activityId: st.activityId, start: st.linkedFrom }) / 60);
    const delta = round1(total - synced);
    if (!delta) continue;
    next = mapStat(next, st.id, s => ({
      ...s,
      syncedHours: total,
      hours: Math.max(0, round1(nonNegative(s.hours) + delta)),
      rankHours: Math.max(0, round1(nonNegative(s.rankHours) + delta)),
    }));
    next = withXp(next, st.id, Math.round(total * SKILL_HOUR_XP) - Math.round(synced * SKILL_HOUR_XP));
  }
  return next;
}

export function addMilestone(board, statId, skillId, title, difficulty, now = Date.now()) {
  const item = { id: `mi-${now}`, title, difficulty: clampDifficulty(difficulty), completed: false };
  return mapSkill(board, statId, skillId, sk => ({ ...sk, items: [...sk.items, item] }));
}

export function editMilestone(board, statId, skillId, itemId, title, difficulty) {
  return mapSkill(board, statId, skillId, sk => ({
    ...sk,
    items: sk.items.map(it => (it.id === itemId ? { ...it, title, difficulty: clampDifficulty(difficulty) } : it)),
  }));
}

export function deleteMilestone(board, statId, skillId, itemId) {
  return mapSkill(board, statId, skillId, sk => ({ ...sk, items: sk.items.filter(it => it.id !== itemId) }));
}

function markItem(it, done, rankIdx) {
  if (done) return { ...it, completed: true, completedAtRank: rankIdx };
  const { completedAtRank: _drop, ...rest } = it;
  return { ...rest, completed: false };
}

// 이정표 완료 체크는 분야에 15 XP, 복구하면 그만큼 되돌려 체크·복구를 반복해도 XP가 늘지 않는다.
export function setMilestoneDone(board, statId, skillId, itemId, done) {
  const item = board.skillBook?.[statId]?.find(sk => sk.id === skillId)?.items.find(it => it.id === itemId);
  if (!item || item.completed === done) return board;
  const rankIdx = board.stats.find(s => s.id === statId)?.rankIdx;
  const next = mapSkill(board, statId, skillId, sk => ({
    ...sk,
    items: sk.items.map(it => (it.id === itemId ? markItem(it, done, rankIdx) : it)),
  }));
  return withXp(next, statId, done ? MILESTONE_XP : -MILESTONE_XP);
}

// 승급: 필요 수련치를 넘은 만큼은 다음 랭크로 이월한다(최고 랭크는 0). 이월분만으로 다음 랭크를 채우면 바로 또 승급할 수 있다.
export function rankUpStat(board, statId, date) {
  const stat = board.stats.find(s => s.id === statId);
  const skills = board.skillBook?.[statId] || [];
  if (!canRankUp(stat, skills)) return board;
  const toRank = stat.rankIdx + 1;
  const overflow = Math.max(0, domainRawPts(stat, skills) - rankReqPts(stat.rankIdx));
  const next = mapStat(board, statId, s => ({
    ...s,
    rankIdx: toRank,
    rankHours: 0,
    carryPts: toRank === MAX_RANK ? 0 : overflow,
  }));
  const promotion = { statId, skillName: stat.name, fromRank: stat.rankIdx, toRank, date };
  return { ...withXp(next, statId, RANK_UP_XP), seasonPromotions: [...(board.seasonPromotions || []), promotion].slice(-MAX_PROMOTIONS) };
}

export function isItemLinkedActive(item, activeQuests) {
  return Boolean(item?.questId && (activeQuests || []).some(q => q.id === item.questId));
}

// 이정표를 이번 시즌 메인/사이드 퀘스트로 올린다.
export function launchMilestoneQuest(board, { statId, skillId, itemId, tier, today, now = Date.now() }) {
  const stat = board.stats.find(s => s.id === statId);
  const skill = board.skillBook?.[statId]?.find(sk => sk.id === skillId);
  const item = skill?.items.find(it => it.id === itemId);
  if (!stat || !item || isItemLinkedActive(item, board.activeQuests)) return board;
  const id = `q-skill-${now}`;
  const quest = {
    id,
    tier,
    statId,
    emoji: skill.icon || stat.emoji || '🎯',
    color: stat.color || NEUTRAL_QUEST_COLOR,
    title: item.title,
    mode: 'check',
    activityId: '',
    mediaId: '',
    current: 0,
    target: 10,
    unit: '시간',
    rewardXp: questDifficultyXp(item.difficulty),
    startDate: today,
    dueDate: board.season?.endDate || '',
    subquests: [
      { id: `sq-${id}-1`, title: `${item.title} 시작하기`, done: false },
      { id: `sq-${id}-2`, title: '핵심 결과물 정리 및 마무리', done: false },
    ],
  };
  const next = mapSkill(board, statId, skillId, sk => ({
    ...sk,
    items: sk.items.map(it => (it.id === itemId ? { ...it, questId: id } : it)),
  }));
  return { ...next, activeQuests: [...next.activeQuests, quest] };
}

const withoutQuestId = ({ questId: _drop, ...item }) => item;

export function linkedSkillOf(board, questId) {
  for (const [statId, skills] of Object.entries(board.skillBook || {})) {
    for (const sk of skills) {
      const item = sk.items.find(it => it.questId === questId);
      if (item) return { statId, skillId: sk.id, item };
    }
  }
  return null;
}

// 퀘스트를 하위 스킬에 연결한다: 연결된 이정표를 그 스킬로 옮기거나, 없으면 퀘스트 이름으로 새 이정표를 만든다. skillId가 비면 연결만 끊고 이정표는 남긴다.
export function linkQuestToSkill(board, { questId, title, statId, skillId, difficulty, now = Date.now() }) {
  const cur = linkedSkillOf(board, questId);
  if (cur && cur.statId === statId && cur.skillId === skillId) return board;
  let next = board;
  if (cur) {
    next = mapSkill(next, cur.statId, cur.skillId, sk => ({
      ...sk,
      items: skillId ? sk.items.filter(it => it.id !== cur.item.id) : sk.items.map(it => (it.id === cur.item.id ? withoutQuestId(it) : it)),
    }));
  }
  if (!skillId) return next;
  const item = cur?.item || { id: `mi-${now}`, title, difficulty: clampDifficulty(difficulty), completed: false, questId };
  const moved = mapSkill(next, statId, skillId, sk => ({ ...sk, items: [...sk.items, item] }));
  return moved === next ? board : moved;
}

// 퀘스트를 시즌 완료로 기록하면 연결된 이정표도 현재 랭크에서 달성한 것으로 표시한다(XP는 퀘스트 보상으로 이미 받는다).
/** @public 테스트가 직접 불러 쓴다 */
export function completeLinkedMilestone(board, questId) {
  const cur = linkedSkillOf(board, questId);
  if (!cur || cur.item.completed) return board;
  return mapSkill(board, cur.statId, cur.skillId, s => ({
    ...s,
    items: s.items.map(it => (it.id === cur.item.id ? markItem(it, true, board.stats.find(st => st.id === cur.statId)?.rankIdx) : it)),
  }));
}

export function daysBetween(fromDate, toDate) {
  if (!fromDate || !toDate) return 0;
  const a = new Date(`${fromDate}T00:00:00Z`).getTime();
  const b = new Date(`${toDate}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export function seasonTimeMetrics(season, today) {
  if (!season?.startDate || !season?.endDate) {
    return { totalDays: 0, elapsedDays: 0, daysLeft: 0, timePct: 0, ended: false };
  }
  const totalDays = Math.max(1, daysBetween(season.startDate, season.endDate) + 1);
  const rawElapsed = daysBetween(season.startDate, today) + 1;
  const elapsedDays = Math.max(0, Math.min(totalDays, rawElapsed));
  const daysLeft = Math.max(0, daysBetween(today, season.endDate));
  const timePct = Math.min(100, Math.round((elapsedDays / totalDays) * 100));
  return { totalDays, elapsedDays, daysLeft, timePct, ended: today > season.endDate };
}

export function questDaysLeft(quest, season, today) {
  const end = quest?.dueDate || season?.endDate;
  if (!end) return null;
  return daysBetween(today, end);
}

// start~end 사이 기록의 분.
function recordedMinutes(blocks, { activityId, start, end }) {
  let min = 0;
  for (const b of blocks) {
    // 활동을 고르면 그 활동(기록·통제)만, 안 고르면 공부 기록 전체를 센다.
    if (activityId ? b.activityId !== activityId : !isStudyBlock(b)) continue;
    if (start && b.date && b.date < start) continue;
    if (end && b.date && b.date > end) continue;
    min += Math.max(0, (Number(b.endMin) || 0) - (Number(b.startMin) || 0));
  }
  return min;
}

/**
 * 퀘스트 진행도 계산 (기록 시간 연동 · 여가 매체 연동 · 체크리스트 혼합)
 */
export function computeQuestProgress(quest, { blocks = [], mediaItems = [], season = null } = {}) {
  if (!quest) return { pct: 0, label: '0%', cleared: false, current: 0, target: 0 };

  if (quest.mode === 'record') {
    const linkedMin = recordedMinutes(blocks, {
      activityId: quest.activityId,
      start: quest.startDate || season?.startDate || '',
      end: quest.dueDate || season?.endDate || '',
    });
    const baseHours = Number(quest.current) || 0;
    const totalHours = Math.round(((linkedMin / 60) + baseHours) * 10) / 10;
    const target = Math.max(0.5, Number(quest.target) || 10);
    const pct = Math.min(100, Math.round((totalHours / target) * 100));
    const curStr = Number.isInteger(totalHours) ? String(totalHours) : totalHours.toFixed(1);
    return { pct, label: `${curStr} / ${target}${quest.unit || '시간'}`, cleared: pct >= 100, current: totalHours, target };
  }

  if (quest.mode === 'media') {
    const item = quest.mediaId ? mediaItems.find(m => m.id === quest.mediaId) : null;
    const current = item ? (Number(item.done) || 0) : (Number(quest.current) || 0);
    const target = item && Number(item.total) > 0 ? Number(item.total) : Math.max(1, Number(quest.target) || 10);
    const unit = (item?.unit || quest.unit || '강');
    const pct = Math.min(100, Math.round((current / target) * 100));
    return { pct, label: `${current} / ${target}${unit}`, cleared: pct >= 100, current, target };
  }

  const subs = Array.isArray(quest.subquests) ? quest.subquests : [];
  const total = subs.length;
  const done = subs.filter(s => s.done).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return { pct, label: total ? `${done} / ${total} 완료` : '세부 단계 없음', cleared: total > 0 && done === total, current: done, target: total };
}

// ===== 시즌 결산 · 마무리 =====

export const seasonNo = number => String(number || 1).padStart(2, '0');

// 결산 화면이 그리는 값. 지난 시즌 기록(seasonRecord)도 같은 모양이라 한 화면이 둘 다 그린다.
export function seasonReport(board, progressCtx) {
  const statById = new Map(board.stats.map(st => [st.id, st]));
  const questRow = completed => q => {
    const { pct, label, cleared } = computeQuestProgress(q, progressCtx);
    return { id: String(q.id), emoji: q.emoji || '🎯', title: String(q.title || ''), pct, label, cleared: completed || cleared };
  };
  return {
    compass: normalizeCompass(board.season?.compass),
    stats: activeStatsOf(board.stats).map(st => ({
      id: st.id, emoji: st.emoji || '✨', name: st.name || '', color: st.color || NEUTRAL_QUEST_COLOR, xp: st.xp || 0, seasonXp: st.seasonXp || 0,
    })),
    quests: [...board.activeQuests.map(questRow(false)), ...board.completedQuests.map(questRow(true))],
    promotions: board.seasonPromotions.map(p => ({
      emoji: statById.get(p.statId)?.emoji || '✨', skillName: p.skillName || '', fromRank: p.fromRank ?? 0, toRank: p.toRank ?? 0, date: p.date || '',
    })),
  };
}

// 시즌을 마무리할 때 따로 남기는 기록. 나중에 공부 기록이나 매체가 바뀌어도 결산이 그대로이도록 계산한 값을 저장한다.
export function seasonRecord(board, progressCtx, today) {
  const { number, title, startDate, endDate } = board.season;
  return {
    number: number || 1,
    title: title || '',
    startDate: startDate || '',
    endDate: endDate || '',
    closedOn: today,
    ...seasonReport(board, progressCtx),
  };
}

const questToVaultItem = (quest, id) => ({
  id, title: quest.title, statId: quest.statId || '', emoji: quest.emoji || '🎯', color: quest.color || NEUTRAL_QUEST_COLOR,
});

// 다음 시즌을 시작한다. 완료 기록·시즌 XP·승급 기록은 비우고, 분야 레벨과 스킬 도감은 그대로 둔다.
// 아래 네 함수는 대상이 이미 옮겨졌으면(다른 기기에서 먼저 했으면) 보드를 그대로 돌려줘, 퀘스트나 XP가 두 번 들어가지 않게 한다.
export function completeQuest(board, questId, progressCtx, today) {
  const quest = board.activeQuests.find(q => q.id === questId);
  if (!quest) return board;
  return {
    ...completeLinkedMilestone(board, questId),
    stats: applyStatXp(board.stats, quest.statId, quest.rewardXp ?? 80).stats,
    activeQuests: board.activeQuests.filter(q => q.id !== questId),
    completedQuests: [...board.completedQuests, { ...quest, completedAt: today, finalLabel: computeQuestProgress(quest, progressCtx).label }],
  };
}

export function restoreCompletedQuest(board, questId) {
  const quest = board.completedQuests.find(q => q.id === questId);
  if (!quest) return board;
  return {
    ...board,
    completedQuests: board.completedQuests.filter(q => q.id !== questId),
    activeQuests: [...board.activeQuests, quest],
  };
}

export function moveQuestToVault(board, questId, now) {
  const quest = board.activeQuests.find(q => q.id === questId);
  if (!quest) return board;
  return {
    ...board,
    activeQuests: board.activeQuests.filter(q => q.id !== questId),
    vault: [...board.vault, questToVaultItem(quest, `v-${now}`)],
  };
}

export function promoteVaultItem(board, itemId, { tier, today, now }) {
  const item = board.vault.find(v => v.id === itemId);
  if (!item) return board;
  const st = activeStatsOf(board.stats).find(s => s.id === item.statId);
  return {
    ...board,
    vault: board.vault.filter(v => v.id !== itemId),
    activeQuests: [...board.activeQuests, {
      id: `q-${now}`,
      tier,
      statId: st?.id || '',
      emoji: item.emoji || st?.emoji || '🎯',
      color: item.color || st?.color || NEUTRAL_QUEST_COLOR,
      title: item.title,
      mode: 'check',
      rewardXp: 80,
      startDate: today,
      dueDate: board.season?.endDate || '',
      subquests: [],
    }],
  };
}

export function startNextSeason(board, { title, startDate, endDate, focusStatIds, compass, vaultQuestIds, now = Date.now() }) {
  const old = board.season;
  const toVault = new Set(vaultQuestIds);
  const kept = board.activeQuests.filter(q => !toVault.has(q.id));
  const keptIds = new Set(kept.map(q => q.id));
  return {
    ...board,
    season: { number: (old.number || 1) + 1, title, startDate, endDate, focusStatIds, compass: normalizeCompass(compass) },
    stats: board.stats.map(st => ({ ...st, seasonXp: 0 })),
    seasonPromotions: [],
    completedQuests: [],
    activeQuests: kept.map(q => ({
      ...q,
      startDate: q.startDate || old.startDate,
      // 지난 시즌에 맞춘 마감일을 그대로 두면 새 시즌 기록이 진행도에 안 잡힌다.
      dueDate: q.dueDate && q.dueDate !== old.endDate && q.dueDate >= startDate ? q.dueDate : endDate,
    })),
    vault: [
      ...board.vault,
      ...board.activeQuests.filter(q => toVault.has(q.id)).map((q, idx) => questToVaultItem(q, `v-${now}-${idx}`)),
    ],
    sharedQuestIds: board.sharedQuestIds.filter(id => keptIds.has(id)),
  };
}

// ===== 친구 파티 공유 요약 & 레이드 포맷 =====

export function buildSharedPartySummary(board, progressCtx) {
  if (!board) return { sharedQuests: null, topStat: null };
  const ids = new Set(board.sharedQuestIds || []);
  const sharedQuests = (board.activeQuests || [])
    .filter(q => ids.has(q.id))
    .slice(0, 5)
    .map(q => ({
      title: String(q.title || '').slice(0, 60),
      pct: computeQuestProgress(q, progressCtx).pct,
    }));
  const top = [...activeStatsOf(board.stats)].sort((a, b) => (b.xp || 0) - (a.xp || 0))[0];
  const topStat = top ? `${top.emoji || ''} ${top.name} Lv.${statInfo(top).lv}`.trim().slice(0, 50) : null;
  return {
    sharedQuests: sharedQuests.length ? sharedQuests : null,
    topStat,
  };
}

export function fmtHours(h) {
  const v = Math.round((Number(h) || 0) * 10) / 10;
  return Number.isInteger(v) ? `${v}시간` : `${v.toFixed(1)}시간`;
}

export function fmtHp(v) {
  const n = Math.round((Number(v) || 0) * 10) / 10;
  return Number.isInteger(n) ? `${n} HP` : `${n.toFixed(1)} HP`;
}

function fmtMinText(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r}분`;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
}

export function raidPaceGuide(targetHours, days, memberCount) {
  const m = Math.max(1, Number(memberCount) || 1);
  const d = Math.max(1, Number(days) || 1);
  const perMemberTotal = (Number(targetHours) || 0) / m;
  const perMemberDayMin = Math.round((perMemberTotal / d) * 60);
  return `멤버 ${m}명 · ${d}일 기준 → 1인당 총 ${fmtHours(perMemberTotal)} (하루 평균 ${fmtMinText(perMemberDayMin)} 집중 수준)`;
}

/**
 * 레이드 기간 동안의 누적 공부 시간을 0.1 HP(6분) 단위 데미지로 환산한다.
 */
export function computeRaidStudyDamage({ days = {}, startDate, daysTotal = 14, today = '', extraMinutes = 0 }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || '')) return 0;
  const span = Math.max(1, Math.round(Number(daysTotal) || 14));
  const endDate = dateShift(startDate, span - 1);
  let totalMinutes = 0;
  if (days && typeof days === 'object') {
    for (const [date, info] of Object.entries(days)) {
      if (date < startDate || date > endDate) continue;
      totalMinutes += Math.max(0, Number(info?.minutes) || 0);
    }
  }
  if (today && today >= startDate && today <= endDate) {
    totalMinutes += Math.max(0, Math.floor(Number(extraMinutes) || 0));
  }
  return Number((Math.floor(totalMinutes / 6) / 10).toFixed(1));
}

/**
 * 현재 레이드 문서와 내 누적 공부 데미지를 비교해 갱신할 패치를 만든다.
 * 내 기여도는 다른 멤버 값과 상관없이 내 공부 기록 그대로 저장한다(목표를 넘는 부분은 화면에서만 자른다).
 * 보스를 이미 잡았거나 변화가 없으면 null을 반환해 불필요한 Firestore 쓰기를 막는다.
 */
export function computeRaidSyncPatch({ raid, uid, memberName, rawDamage }) {
  if (!raid?.active || !uid) return null;
  const contribs = raid.contributions && typeof raid.contributions === 'object' ? raid.contributions : {};
  const total = Object.values(contribs).reduce((sum, v) => sum + (Number(v) || 0), 0);
  const target = Math.max(1, Number(raid.targetHours) || 120);
  if (total >= target) return null;
  const prevMine = Math.round((Number(contribs[uid]) || 0) * 10) / 10;
  const nextMine = Math.max(0, Math.round((Number(rawDamage) || 0) * 10) / 10);
  if (nextMine === prevMine) return null;
  const delta = Math.round((nextMine - prevMine) * 10) / 10;
  const logs = Array.isArray(raid.logs) ? raid.logs : [];
  const nextLogs = delta > 0
    ? [`${memberName || '멤버'}님이 집중으로 ${fmtHp(delta)} 데미지!`, ...logs].slice(0, 20)
    : logs.slice(0, 20);
  return { nextMine, delta, nextLogs };
}
