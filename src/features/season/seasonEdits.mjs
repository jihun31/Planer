// 시즌 보드를 바꾸는 작업 목록. 작업은 이름과 값(JSON)이라 기기에 적어 둘 수 있고, 같은 작업을 두 번 적용해도 결과가 같다.
// 각 작업은 (보드, 값) → 새 보드. 이미 적용됐으면 받은 보드를 그대로, 대상이 없거나 예상과 다르면 null을 돌려준다.
// 새 항목의 id는 작업을 만든 시각(now)으로 정해서, 다시 적용할 때 이미 있는지 알아본다.
import {
  MAX_FOCUS_STATS,
  NEUTRAL_QUEST_COLOR,
  STARTER_STATS,
  activeStatsOf,
  addMilestone,
  addSkill,
  addStat,
  applyStatXp,
  completeLinkedMilestone,
  computeQuestProgress,
  convertStatToSingle,
  deleteMilestone,
  deleteSubSkill,
  editMilestone,
  launchMilestoneQuest,
  linkQuestToSkill,
  moveStatOrder,
  normalizeSeasonBoard,
  questDifficultyXp,
  questToVaultItem,
  rankUpStat,
  sameData,
  setMilestoneDone,
  setStatActivity,
  setSubquestDone,
  setSyncedHours,
  startNextSeason,
  updateSubSkill,
} from './seasonModel.mjs';

const has = (list, id) => list.some(item => item.id === id);
const without = (list, id) => list.filter(item => item.id !== id);
const patch = (list, id, fn) => list.map(item => (item.id === id ? fn(item) : item));
const findItem = (board, { statId, skillId, itemId }) => board.skillBook?.[statId]?.find(sk => sk.id === skillId)?.items.find(it => it.id === itemId);

// 대상이 있을 때만 적용한다.
const onQuest = fn => (board, args) => (has(board.activeQuests, args.questId) ? fn(board, args) : null);
const onStat = fn => (board, args) => (has(board.stats, args.statId) ? fn(board, args) : null);
const onSkill = fn => (board, args) => (has(board.skillBook?.[args.statId] || [], args.skillId) ? fn(board, args) : null);
const onItem = fn => (board, args) => (findItem(board, args) ? fn(board, args) : null);

const patchQuest = (board, questId, fn) => ({ ...board, activeQuests: patch(board.activeQuests, questId, fn) });
const patchStat = (board, statId, fn) => ({ ...board, stats: patch(board.stats, statId, fn) });
const dropFocus = (season, statId) => (season ? { ...season, focusStatIds: (season.focusStatIds || []).filter(id => id !== statId) } : season);

export const seasonNumber = season => (season ? season.number || 1 : 0);
// 보드의 시즌이 이 값들로 시작한 시즌인지. 보드와 같은 방식으로 다듬어 비교한다.
const isSeason = (board, number, { title, startDate, endDate, focusStatIds, compass }) => sameData(
  normalizeSeasonBoard({ ...board, season: { number, title, startDate, endDate, focusStatIds, compass } }).season, board.season,
);

// 퀘스트 폼(form)의 분야·스킬 연결을 보드에 반영하고, 퀘스트에 넣을 필드를 만든다.
function applyQuestForm(board, { questId, form, today, now }) {
  let base = board;
  let { statId } = form;
  if (statId === '__new__' && form.newStatName.trim()) {
    statId = `stat-${now}`;
    if (!has(base.stats, statId)) {
      base = addStat(base, { name: form.newStatName, emoji: form.newStatEmoji, color: form.newStatColor, kind: form.newStatKind }, now).board;
      base = setStatActivity(base, statId, form.newStatActivityId || '', today);
    }
  }
  // 연결 스탯을 '없음'으로 두면 statId ''로 저장하고 중립 색·아이콘을 쓴다.
  const st = base.stats.find(s => s.id === statId);
  const skill = st && base.skillBook?.[st.id]?.find(sk => sk.id === form.skillId);
  const title = form.title.trim();
  base = linkQuestToSkill(base, { questId, title, statId: st?.id || '', skillId: skill?.id || '', difficulty: form.difficulty, now });
  return {
    base,
    fields: {
      tier: form.tier,
      statId: st?.id || '',
      emoji: skill?.icon || st?.emoji || '🎯',
      color: st?.color || NEUTRAL_QUEST_COLOR,
      title,
      mode: form.mode,
      activityId: form.mode === 'record' ? form.activityId : '',
      mediaId: form.mode === 'media' ? form.mediaId : '',
      target: Number(form.target) || 10,
      unit: form.mode === 'record' ? '시간' : form.unit,
      rewardXp: questDifficultyXp(form.difficulty),
      dueDate: form.dueDate,
    },
  };
}

const EDITS = {
  // ===== 시즌 =====
  startFirstSeason(board, { title, startDate, endDate, focusStatIds, compass, starterStats }) {
    if (board.season) return isSeason(board, 1, { title, startDate, endDate, focusStatIds, compass }) ? board : null;
    // 기존 분야가 없을 때만 기본 분야를 넣고, 분야마다 첫 스킬은 normalizeSeasonBoard가 만든다.
    return normalizeSeasonBoard({
      ...board,
      season: { number: 1, title, startDate, endDate, focusStatIds, compass },
      stats: board.stats.length || !starterStats ? board.stats : STARTER_STATS,
    });
  },
  // number: 사용자가 마무리하려고 창을 연 시즌. 그 시즌이 아니면 다른 시즌을 끝내지 않는다.
  closeSeason(board, { number, next, now }) {
    if (!board.season) return null;
    if (seasonNumber(board.season) === number) return startNextSeason(board, { ...next, now });
    // 응답이 끊겨 다시 하는 것이면 내가 고른 대로 되어 있다. 다르면 다른 기기가 마무리한 것이다.
    const moved = !next.vaultQuestIds?.length || has(board.vault, `v-${now}-0`);
    return moved && isSeason(board, number + 1, next) ? board : null;
  },
  updateSeason(board, { number, title, startDate, endDate, focusStatIds, compass }) {
    if (!board.season || seasonNumber(board.season) !== number) return null;
    return { ...board, season: { ...board.season, title, startDate, endDate, focusStatIds: focusStatIds.slice(0, MAX_FOCUS_STATS), compass } };
  },

  // ===== 퀘스트 =====
  addQuest(board, { form, today, now }) {
    const questId = `q-${now}`;
    if (has(board.activeQuests, questId) || has(board.completedQuests, questId)) return board;
    const { base, fields } = applyQuestForm(board, { questId, form, today, now });
    const subquests = form.subText.split('\n').map(s => s.trim()).filter(Boolean)
      .map((title, idx) => ({ id: `sq-${now}-${idx}`, title, done: false }));
    const quest = { id: questId, ...fields, current: 0, startDate: today, dueDate: form.dueDate || board.season?.endDate || '', subquests };
    return { ...base, activeQuests: [...base.activeQuests, quest] };
  },
  editQuest: onQuest((board, args) => {
    const { base, fields } = applyQuestForm(board, args);
    return patchQuest(base, args.questId, q => ({ ...q, ...fields }));
  }),
  deleteQuest: (board, { questId }) => ({ ...board, activeQuests: without(board.activeQuests, questId) }),
  // finalLabel: 화면이 계산한 완료 문구. 기록 시간·매체는 보드에 없는 자료라 그대로 쓰고, 체크리스트는 화면과 달라졌을 수 있어 이 보드의 단계로 센다.
  completeQuest(board, { questId, finalLabel, today }) {
    const quest = board.activeQuests.find(q => q.id === questId);
    if (!quest) return has(board.completedQuests, questId) ? board : null;
    return {
      ...completeLinkedMilestone(board, questId),
      stats: applyStatXp(board.stats, quest.statId, quest.rewardXp ?? 80).stats,
      activeQuests: without(board.activeQuests, questId),
      completedQuests: [...board.completedQuests, { ...quest, completedAt: today, finalLabel: ['record', 'media'].includes(quest.mode) ? finalLabel : computeQuestProgress(quest).label }],
    };
  },
  restoreQuest(board, { questId }) {
    const quest = board.completedQuests.find(q => q.id === questId);
    if (!quest) return has(board.activeQuests, questId) ? board : null;
    return { ...board, completedQuests: without(board.completedQuests, questId), activeQuests: [...board.activeQuests, quest] };
  },
  shareQuest(board, { questId, shared }) {
    const ids = board.sharedQuestIds.filter(id => id !== questId);
    if (board.sharedQuestIds.includes(questId) === shared) return board;
    return { ...board, sharedQuestIds: shared ? [...ids, questId] : ids };
  },
  addSubquest: onQuest((board, { questId, title, now }) => patchQuest(board, questId, q => {
    const subquests = q.subquests || [];
    return has(subquests, `sq-${now}`) ? q : { ...q, subquests: [...subquests, { id: `sq-${now}`, title, done: false }] };
  })),
  deleteSubquest: onQuest((board, { questId, subId }) => patchQuest(board, questId, q => ({ ...q, subquests: without(q.subquests || [], subId) }))),
  setSubquestDone(board, { questId, subId, done }) {
    const quest = board.activeQuests.find(q => q.id === questId);
    return has(quest?.subquests || [], subId) ? setSubquestDone(board, questId, subId, done) : null;
  },

  // ===== 보관함 =====
  addVaultItem: (board, { item: { title, statId, emoji, color }, now }) => (
    has(board.vault, `v-${now}`) ? board : { ...board, vault: [...board.vault, { id: `v-${now}`, title, statId, emoji, color }] }
  ),
  renameVaultItem: (board, { itemId, title }) => (has(board.vault, itemId) ? { ...board, vault: patch(board.vault, itemId, v => ({ ...v, title })) } : null),
  deleteVaultItem: (board, { itemId }) => ({ ...board, vault: without(board.vault, itemId) }),
  moveQuestToVault(board, { questId, now }) {
    if (has(board.vault, `v-${now}`)) return board;
    const quest = board.activeQuests.find(q => q.id === questId);
    if (!quest) return null;
    return { ...board, activeQuests: without(board.activeQuests, questId), vault: [...board.vault, questToVaultItem(quest, `v-${now}`)] };
  },
  promoteVaultItem(board, { itemId, tier, today, now }) {
    if (has(board.activeQuests, `q-${now}`)) return board;
    const item = board.vault.find(v => v.id === itemId);
    if (!item) return null;
    const st = activeStatsOf(board.stats).find(s => s.id === item.statId);
    return {
      ...board,
      vault: without(board.vault, itemId),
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
  },

  // ===== 분야 =====
  addStat(board, { stat, today, now }) {
    if (has(board.stats, `stat-${now}`)) return board;
    return setStatActivity(addStat(board, stat, now).board, `stat-${now}`, stat.activityId || '', today);
  },
  editStat: onStat((board, { statId, name, emoji, color }) => ({
    ...patchStat(board, statId, s => ({ ...s, name, emoji, color })),
    activeQuests: board.activeQuests.map(q => (q.statId === statId ? { ...q, color } : q)),
  })),
  archiveStat: onStat((board, { statId }) => ({ ...patchStat(board, statId, s => ({ ...s, archived: true })), season: dropFocus(board.season, statId) })),
  restoreStat: onStat((board, { statId }) => patchStat(board, statId, s => ({ ...s, archived: false }))),
  deleteStat(board, { statId }) {
    const { [statId]: _removed, ...skillBook } = board.skillBook || {};
    return { ...board, season: dropFocus(board.season, statId), stats: without(board.stats, statId), skillBook };
  },
  convertStatToMulti: onStat((board, { statId }) => patchStat(board, statId, s => ({ ...s, kind: 'multi' }))),
  convertStatToSingle: onStat((board, { statId }) => convertStatToSingle(board, statId)),
  // neighborId: 사용자가 자리를 바꾸려던 옆 분야. 이미 바뀌었으면 한 칸 더 밀지 않는다.
  moveStat: onStat((board, { statId, delta, neighborId }) => {
    const order = activeStatsOf(board.stats);
    const target = order[order.findIndex(s => s.id === statId) + delta];
    return target?.id === neighborId ? moveStatOrder(board, statId, delta) : board;
  }),
  linkActivity: onStat((board, { statId, activityId, today }) => setStatActivity(board, statId, activityId, today)),
  // fromRank: 사용자가 승급 버튼을 누를 때 본 랭크. 이미 올라갔으면 또 올리지 않는다.
  // synced: 그때 반영돼 있던 활동 기록 시간. 자동 반영은 기기에 적어 두지 않으므로, 아직 서버에 없으면 함께 반영한다.
  rankUp: onStat((board, { statId, fromRank, synced, today }) => {
    const stat = board.stats.find(s => s.id === statId);
    if (stat.rankIdx > fromRank) return board;
    const behind = synced && stat.activityId === synced.activityId && stat.linkedFrom === synced.linkedFrom && (stat.syncedHours || 0) < synced.hours;
    const ready = behind ? setSyncedHours(board, statId, synced.hours) : board;
    const next = rankUpStat(ready, statId, today);
    return stat.rankIdx === fromRank && next !== ready ? next : null;
  }),

  // ===== 하위 스킬·이정표 =====
  addSkill: onStat((board, { statId, icon, name, now }) => (has(board.skillBook?.[statId] || [], `sk-${now}`) ? board : addSkill(board, statId, icon, name, now).board)),
  editSkill: onSkill((board, { statId, skillId, name, icon }) => updateSubSkill(board, statId, skillId, { name, icon })),
  deleteSkill: (board, { statId, skillId }) => deleteSubSkill(board, statId, skillId),
  addMilestone: onSkill((board, { statId, skillId, title, difficulty, now }) => (
    findItem(board, { statId, skillId, itemId: `mi-${now}` }) ? board : addMilestone(board, statId, skillId, title, difficulty, now)
  )),
  editMilestone: onItem((board, { statId, skillId, itemId, title, difficulty }) => editMilestone(board, statId, skillId, itemId, title, difficulty)),
  deleteMilestone: (board, { statId, skillId, itemId }) => deleteMilestone(board, statId, skillId, itemId),
  setMilestoneDone: onItem((board, { statId, skillId, itemId, done }) => setMilestoneDone(board, statId, skillId, itemId, done)),
  launchMilestone: onItem((board, args) => (findItem(board, args).questId === `q-skill-${args.now}` ? board : launchMilestoneQuest(board, args))),
};

// 되돌리기 어렵고 드문 작업. 서버의 보드를 확인할 수 있을 때만 하고, 기기에 적어 두거나 미리 보여 주지 않는다.
const SERVER_ONLY = new Set(['startFirstSeason', 'closeSeason']);

// 퀘스트와 XP는 시즌에 속한다. 만든 때와 다른 시즌에는 적용하지 않는다. 보관함과 분야·스킬 정보는 시즌이 바뀌어도 이어진다.
const SEASONAL = new Set(['addQuest', 'editQuest', 'deleteQuest', 'completeQuest', 'restoreQuest', 'shareQuest', 'addSubquest', 'deleteSubquest',
  'setSubquestDone', 'moveQuestToVault', 'promoteVaultItem', 'rankUp', 'setMilestoneDone', 'launchMilestone']);

// args.season: 작업을 만들 때 보던 시즌 번호. 보드를 받기 전에 만들었으면 없다.
export const isPastSeason = ({ type, args }, board) => SEASONAL.has(type) && args.season !== undefined && args.season !== seasonNumber(board.season);

let lastNow = 0;

// 작업 하나를 만든다. 보드를 받아 바꾼 보드를 돌려주는 함수이고, 기기에 적어 둘 이름과 값이 붙어 있다.
export function seasonEdit(type, values = {}) {
  if (!EDITS[type] || !Number.isFinite(values.now ?? 0)) throw new Error(`시즌 작업이 아니다: ${type}`);
  const args = { now: Math.max(Date.now(), lastNow + 1), ...values };
  lastNow = Math.max(lastNow, args.now); // 같은 순간에 만들었거나 시계가 뒤로 가도, 새 작업이 적어 둔 작업보다 뒤에 온다
  const change = board => (isPastSeason(change, board) ? null : EDITS[type](board, args));
  return Object.assign(change, { type, args, serverOnly: SERVER_ONLY.has(type) });
}
