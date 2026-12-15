// 시즌제 목표 · 스탯 · 별자리 스킬 맵 · 협동 레이드 공용 순수 모델
import { isStudyBlock } from '../planner/blockKind.mjs';
import { dateShift } from '../learning/learningStats.mjs';

export const NODE_W = 186;
export const NODE_H = 84;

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
  { id: 'stat-study', emoji: '📚', name: '공부/지식', color: '#6366f1', xp: 0, seasonXp: 0, archived: false },
  { id: 'stat-dev', emoji: '💻', name: '개발/작업', color: '#10b981', xp: 0, seasonXp: 0, archived: false },
  { id: 'stat-hobby', emoji: '🎨', name: '취미/창작', color: '#f59e0b', xp: 0, seasonXp: 0, archived: false },
  { id: 'stat-health', emoji: '🏃', name: '운동/건강', color: '#ec4899', xp: 0, seasonXp: 0, archived: false },
]);

const EMPTY_SEASON_BOARD = Object.freeze({
  season: null,
  stats: [],
  skillTrees: {},
  activeQuests: [],
  completedQuests: [],
  vault: [],
  sharedQuestIds: [],
});

export function normalizeSeasonBoard(raw) {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_SEASON_BOARD, stats: [], skillTrees: {}, activeQuests: [], completedQuests: [], vault: [], sharedQuestIds: [] };
  return {
    season: raw.season && typeof raw.season === 'object' ? { ...raw.season } : null,
    stats: Array.isArray(raw.stats) ? raw.stats : [],
    skillTrees: raw.skillTrees && typeof raw.skillTrees === 'object' && !Array.isArray(raw.skillTrees) ? raw.skillTrees : {},
    activeQuests: Array.isArray(raw.activeQuests) ? raw.activeQuests : [],
    completedQuests: Array.isArray(raw.completedQuests) ? raw.completedQuests : [],
    vault: Array.isArray(raw.vault) ? raw.vault : [],
    sharedQuestIds: Array.isArray(raw.sharedQuestIds) ? raw.sharedQuestIds : [],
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

export function applyStatXp(stats, statId, delta) {
  let leveledUp = null;
  const next = (stats || []).map(st => {
    if (st.id !== statId || !delta) return st;
    const beforeLv = statInfo(st).lv;
    const xp = Math.max(0, (st.xp || 0) + delta);
    const seasonXp = Math.max(0, (st.seasonXp || 0) + delta);
    const afterLv = Math.floor(xp / 100) + 1;
    if (afterLv > beforeLv) leveledUp = { stat: { ...st, xp, seasonXp }, lv: afterLv };
    return { ...st, xp, seasonXp };
  });
  return { stats: next, leveledUp };
}

// 퀘스트의 세부 단계 하나를 완료·해제한 보드. 완료하면 퀘스트의 능력치에 15 XP를 준다. 퀘스트가 없으면 그대로다.
export function setSubquestDone(board, questId, subId, nextDone) {
  const quest = board.activeQuests.find(q => q.id === questId);
  if (!quest) return board;
  const { stats } = nextDone ? applyStatXp(board.stats, quest.statId, 15) : { stats: board.stats };
  return {
    ...board,
    stats,
    activeQuests: board.activeQuests.map(q => (q.id === questId ? {
      ...q,
      subquests: (q.subquests || []).map(s => (s.id === subId ? { ...s, done: nextDone } : s)),
    } : q)),
  };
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
    return { totalDays: 0, elapsedDays: 0, daysLeft: 0, timePct: 0 };
  }
  const totalDays = Math.max(1, daysBetween(season.startDate, season.endDate) + 1);
  const rawElapsed = daysBetween(season.startDate, today) + 1;
  const elapsedDays = Math.max(0, Math.min(totalDays, rawElapsed));
  const daysLeft = Math.max(0, daysBetween(today, season.endDate));
  const timePct = Math.min(100, Math.round((elapsedDays / totalDays) * 100));
  return { totalDays, elapsedDays, daysLeft, timePct };
}

export function questDaysLeft(quest, season, today) {
  const end = quest?.dueDate || season?.endDate;
  if (!end) return null;
  return daysBetween(today, end);
}

/**
 * 퀘스트 진행도 계산 (기록 시간 연동 · 여가 매체 연동 · 체크리스트 혼합)
 */
export function computeQuestProgress(quest, { blocks = [], mediaItems = [], season = null } = {}) {
  if (!quest) return { pct: 0, label: '0%', cleared: false, current: 0, target: 0 };

  if (quest.mode === 'record') {
    const start = quest.startDate || season?.startDate || '';
    const end = quest.dueDate || season?.endDate || '';
    let linkedMin = 0;
    for (const b of blocks) {
      if (!isStudyBlock(b)) continue;
      if (start && b.date && b.date < start) continue;
      if (end && b.date && b.date > end) continue;
      if (quest.activityId && b.activityId !== quest.activityId) continue;
      const dur = Math.max(0, (Number(b.endMin) || 0) - (Number(b.startMin) || 0));
      linkedMin += dur;
    }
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

// ===== 스킬 트리 DAG 유틸 =====

export function effectiveNodeStatus(node, nodes) {
  if (node.status === 'done' || node.status === 'active') return node.status;
  if (!node.parents || node.parents.length === 0) return 'ready';
  const allDone = node.parents.every(pid => {
    const p = nodes.find(n => n.id === pid);
    return p && p.status === 'done';
  });
  return allDone ? 'ready' : 'locked';
}

function computeNodeDepths(nodes) {
  const map = new Map(nodes.map(n => [n.id, n]));
  const depth = {};
  const visiting = new Set();
  function dfs(id) {
    if (depth[id] !== undefined) return depth[id];
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const n = map.get(id);
    if (!n || !n.parents || n.parents.length === 0) depth[id] = 0;
    else depth[id] = Math.max(...n.parents.map(pid => (map.has(pid) ? dfs(pid) + 1 : 0)));
    visiting.delete(id);
    return depth[id];
  }
  nodes.forEach(n => dfs(n.id));
  return depth;
}

export function wouldCreateCycle(nodes, fromId, toId) {
  if (fromId === toId) return true;
  const map = new Map(nodes.map(n => [n.id, n]));
  const visited = new Set();
  const stack = [fromId];
  while (stack.length) {
    const cur = stack.pop();
    if (cur === toId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const node = map.get(cur);
    if (node?.parents) node.parents.forEach(pid => stack.push(pid));
  }
  return false;
}

export function autoLayoutTree(nodes) {
  const depth = computeNodeDepths(nodes);
  const byDepth = new Map();
  nodes.forEach(n => {
    const d = depth[n.id] || 0;
    if (!byDepth.has(d)) byDepth.set(d, []);
    byDepth.get(d).push(n);
  });
  const colGap = 248;
  const rowGap = 114;
  const maxColCount = Math.max(1, ...[...byDepth.values()].map(g => g.length));
  const totalH = Math.max(260, maxColCount * rowGap);
  const next = nodes.map(n => ({ ...n }));
  const byId = new Map(next.map(n => [n.id, n]));

  byDepth.forEach((group, d) => {
    const startY = Math.round((totalH - group.length * rowGap) / 2) + 24;
    group.forEach((orig, idx) => {
      const target = byId.get(orig.id);
      target.x = 36 + d * colGap;
      target.y = startY + idx * rowGap;
    });
  });
  return next;
}

export function computeTreeBounds(nodes) {
  if (!nodes.length) return { minX: 0, minY: 0, maxX: 480, maxY: 320 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  nodes.forEach(n => {
    const x = Number(n.x) || 0;
    const y = Number(n.y) || 0;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + NODE_W);
    maxY = Math.max(maxY, y + NODE_H);
  });
  return { minX: minX - 30, minY: minY - 30, maxX: maxX + 30, maxY: maxY + 30 };
}

export function computeConstellationLayout(stats, skillTrees, activeQuests, progressCtx) {
  const statsList = activeStatsOf(stats);
  const N = Math.max(1, statsList.length);
  const cols = N <= 2 ? N : N <= 4 ? 2 : 3;
  const cellW = 290;
  const cellH = 215;

  const items = [];
  const edges = [];
  const constellations = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  statsList.forEach((st, sIdx) => {
    const row = Math.floor(sIdx / cols);
    const col = sIdx % cols;
    const rowCount = Math.min(cols, N - row * cols);
    const rowOffset = ((cols - rowCount) * cellW) / 2;
    const baseX = col * cellW + rowOffset;
    const baseY = row * cellH;

    const nodes = skillTrees?.[st.id] || [];
    const depths = computeNodeDepths(nodes);
    const byDepth = new Map();
    nodes.forEach(n => {
      const d = depths[n.id] ?? 0;
      if (!byDepth.has(d)) byDepth.set(d, []);
      byDepth.get(d).push(n);
    });

    const posById = {};
    const stepX = 68;
    const localPts = [];

    byDepth.forEach((group, d) => {
      group.forEach((node, i) => {
        const zig = ((d + sIdx) % 2 === 0 ? -1 : 1) * 16;
        const spreadY = group.length === 1 ? zig : (i - (group.length - 1) / 2) * 58 + zig * 0.4;
        const x = Math.round(baseX + d * stepX + ((i % 2) * 10));
        const y = Math.round(baseY + 88 + spreadY);
        posById[node.id] = { x, y };
        localPts.push({ x, y });
        minX = Math.min(minX, x - 40);
        minY = Math.min(minY, y - 55);
        maxX = Math.max(maxX, x + 55);
        maxY = Math.max(maxY, y + 40);

        const status = effectiveNodeStatus(node, nodes);
        const linked = node.questId && (activeQuests || []).find(q => q.id === node.questId);
        items.push({ stat: st, node, x, y, status, prog: linked ? computeQuestProgress(linked, progressCtx) : null });
      });
    });

    const cx = localPts.length ? Math.round(localPts.reduce((s, p) => s + p.x, 0) / localPts.length) : baseX + 60;
    const topY = localPts.length ? Math.min(...localPts.map(p => p.y)) - 34 : baseY + 32;
    constellations.push({ stat: st, lx: cx, ly: topY });
    minY = Math.min(minY, topY - 22);

    nodes.forEach(node => {
      const status = effectiveNodeStatus(node, nodes);
      (node.parents || []).forEach(pid => {
        const p = posById[pid];
        const c = posById[node.id];
        if (!p || !c) return;
        edges.push({ stat: st, x1: p.x, y1: p.y, x2: c.x, y2: c.y, status });
      });
    });
  });

  if (!Number.isFinite(minX)) { minX = -100; minY = -100; maxX = 400; maxY = 300; }
  return {
    minX: minX - 24, minY: minY - 16, maxX: maxX + 24, maxY: maxY + 24,
    items, edges, constellations,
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
