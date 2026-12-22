import { useEffect, useMemo, useState } from 'react';
import { addDays } from '../../features/habits/habitCore.mjs';
import { todayStr } from '../../features/habits/habitService';
import { duration } from '../../features/learning/learningStats.mjs';
import {
  MAX_FOCUS_STATS,
  NEUTRAL_QUEST_COLOR,
  STARTER_STATS,
  STAT_PALETTE,
  SUBQUEST_XP,
  activeStatsOf,
  addStat,
  applyStatXp,
  completeLinkedMilestone,
  computeQuestProgress,
  difficultyOfXp,
  linkQuestToSkill,
  linkedSkillOf,
  normalizeSeasonBoard,
  questDaysLeft,
  questDifficultyXp,
  questToVaultItem,
  seasonNo,
  seasonRecord,
  seasonTimeMetrics,
  setStatActivity,
  setSubquestDone,
  syncStatRecords,
  startNextSeason,
} from '../../features/season/seasonModel.mjs';
import { ColorSwatchPicker, DifficultySelect, EmojiPickerGrid, EmojiWinHint } from './EmojiColorPickers';
import CloseSeasonModal from './CloseSeasonModal';
import SeasonCompass, { CompassFields } from './SeasonCompass';
import { FocusStatPicker, SeasonPeriodFields } from './SeasonFormFields';
import SkillMapModal from './SkillMapModal';
import StatActivitySelect, { useStatActivityGroups } from './StatActivitySelect';
import SeasonReportModal from './SeasonReportModal';
import '../../styles/season.css';

function DDayBadge({ days, cleared }) {
  if (cleared) return <span className="quest-d-badge d-clear">✓ CLEAR</span>;
  if (days === null || days === undefined) return null;
  if (days < 0) return <span className="quest-d-badge d-urgent">D+{Math.abs(days)}</span>;
  if (days === 0) return <span className="quest-d-badge d-urgent">D-Day</span>;
  if (days <= 7) return <span className="quest-d-badge d-urgent">D-{days}</span>;
  if (days <= 20) return <span className="quest-d-badge d-soon">D-{days}</span>;
  return <span className="quest-d-badge d-future">D-{days}</span>;
}

export default function SeasonTab({
  uid,
  seasonBoard,
  learning,
  mediaItems = [],
  tasksData,
  onReportOpen,
  onQuestActivity,
}) {
  const { board, ready, error, updateBoard, loadHistory } = seasonBoard;
  const today = todayStr();

  const [expandedMain, setExpandedMain] = useState({});
  const [expandedSide, setExpandedSide] = useState({});
  const [subInputs, setSubInputs] = useState({});
  const [completedOpen, setCompletedOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultTitle, setVaultTitle] = useState('');
  const [editingVaultId, setEditingVaultId] = useState(null);
  const [vaultEditTitle, setVaultEditTitle] = useState('');

  // 모달 상태
  const [mapOpen, setMapOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [seasonModalOpen, setSeasonModalOpen] = useState(false); // false | true | 'compass'(나침반 칸에 커서를 두고 연다)
  const [questModal, setQuestModal] = useState(null); // null | { mode: 'add' | 'edit', quest?: object }
  const [toast, setToast] = useState('');
  const [failure, setFailure] = useState('');

  // 첫 시즌 생성 폼
  const [initForm, setInitForm] = useState(() => ({
    title: `${today.slice(0, 4)} 시즌 1`,
    startDate: today,
    endDate: addDays(today, 60),
    useStarterStats: true,
    focusStatIds: [],
    compass: {},
  }));

  // 퀘스트 추가/수정 폼 상태
  const [qForm, setQForm] = useState({
    tier: 'main',
    statId: '',
    newStatName: '',
    newStatEmoji: '✨',
    newStatColor: STAT_PALETTE[0],
    newStatActivityId: '',
    newStatKind: 'multi',
    title: '',
    mode: 'check',
    activityId: '',
    mediaId: '',
    target: 20,
    unit: '시간',
    difficulty: 4,
    dueDate: '',
    subText: '',
  });

  // 시즌 설정 폼
  const [sForm, setSForm] = useState({ title: '', startDate: '', endDate: '', focusStatIds: [], compass: {} });

  // 저장이 실패하면 안내를 보이고 false를 돌려줘서, 호출한 쪽이 창을 닫거나 성공 안내를 띄우지 않게 한다.
  const saveBoard = async (updater, toClosedSeason) => {
    try {
      await updateBoard(updater, toClosedSeason);
      setFailure('');
      return true;
    } catch {
      setFailure('시즌 목표를 저장하지 못했어요. 연결 상태를 확인해 주세요.');
      return false;
    }
  };

  const showNotice = msg => {
    setToast(msg);
    setTimeout(() => setToast(prev => (prev === msg ? '' : prev)), 2600);
  };

  const actStats = useMemo(() => activeStatsOf(board.stats), [board.stats]);
  // 첫 시즌 폼의 집중 분야 후보: 이미 분야가 있으면 그 분야, 없으면 기본 분야(체크했을 때)
  const initStats = board.stats.length ? actStats : (initForm.useStarterStats ? STARTER_STATS : []);
  const progressCtx = useMemo(
    () => ({ blocks: learning?.blocks || [], mediaItems, season: board.season }),
    [learning?.blocks, mediaItems, board.season],
  );

  // 오늘 하루 계획에 꽂힌 마일스톤 맵 (questId:subId -> task)
  const pinnedMap = useMemo(() => {
    const map = new Map();
    for (const t of tasksData?.tasks || []) {
      if (t.dueDate === today && t.questId && t.subId) {
        map.set(`${t.questId}:${t.subId}`, t);
      }
    }
    return map;
  }, [tasksData?.tasks, today]);

  // 분야에 연결한 활동의 기록 시간을 반영한다. 전체 기록을 다 받은 뒤에만 돌려, 덜 받은 기록으로 시간이 줄지 않게 한다.
  useEffect(() => {
    if (!learning?.ready || learning.error || syncStatRecords(board, learning.blocks) === board) return;
    saveBoard(prev => syncStatRecords(prev, learning.blocks));
  }, [board, learning?.ready, learning?.error, learning?.blocks]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeActivities = useMemo(
    () => (learning?.activities || []).filter(a => !a.archived),
    [learning?.activities],
  );
  const statActivityGroups = useStatActivityGroups(uid, activeActivities);
  const progressMedia = useMemo(
    () => (mediaItems || []).filter(m => !m.archived),
    [mediaItems],
  );

  const handleStartFirstSeason = async e => {
    e.preventDefault();
    if (!initForm.title.trim()) return;
    // 기존 분야가 없을 때만 기본 분야를 넣고, 분야마다 첫 스킬은 normalizeSeasonBoard가 만든다.
    await saveBoard(prev => normalizeSeasonBoard({
      ...prev,
      season: {
        number: (prev.season?.number || 0) + 1,
        title: initForm.title.trim(),
        startDate: initForm.startDate,
        endDate: initForm.endDate,
        focusStatIds: initForm.focusStatIds,
        compass: initForm.compass,
      },
      stats: prev.stats.length ? prev.stats : initStats,
    }));
  };

  const openAddQuest = (defaultTier = 'main') => {
    setQForm({
      tier: defaultTier,
      statId: '',
      skillId: '',
      newStatName: '',
      newStatEmoji: '✨',
      newStatColor: STAT_PALETTE[board.stats.length % STAT_PALETTE.length],
      newStatActivityId: '',
      newStatKind: 'multi',
      title: '',
      mode: 'check',
      activityId: activeActivities[0]?.id || '',
      mediaId: progressMedia[0]?.id || '',
      target: 20,
      unit: '시간',
      difficulty: 4,
      dueDate: board.season?.endDate || '',
      subText: '',
    });
    setQuestModal({ mode: 'add' });
  };

  const openEditQuest = q => {
    setQForm({
      tier: q.tier || 'main',
      statId: q.statId || '',
      skillId: linkedSkillOf(board, q.id)?.skillId || '',
      newStatName: '',
      newStatEmoji: '✨',
      newStatColor: STAT_PALETTE[0],
      newStatActivityId: '',
      newStatKind: 'multi',
      title: q.title,
      mode: q.mode || 'check',
      activityId: q.activityId || '',
      // 빈 값이면 매체 칸이 첫 매체를 보여 주기만 하고 ''로 저장하므로, 새 퀘스트처럼 첫 매체를 채운다
      mediaId: q.mediaId || progressMedia[0]?.id || '',
      target: q.target || 20,
      unit: q.unit || '시간',
      difficulty: difficultyOfXp(q.rewardXp),
      dueDate: q.dueDate || board.season?.endDate || '',
      subText: '',
    });
    setQuestModal({ mode: 'edit', quest: q });
  };

  // 분야를 고르면 그 분야에 연결된 기록 활동을 '기록 활동 시간 연동'의 기본값으로 쓴다
  const pickQuestStat = statId => {
    const linked = board.stats.find(s => s.id === statId)?.activityId;
    const usable = activeActivities.some(a => a.id === linked);
    setQForm(f => ({ ...f, statId, skillId: '', activityId: usable ? linked : f.activityId }));
  };

  const handleSaveQuest = async e => {
    e.preventDefault();
    if (!qForm.title.trim()) return;
    const saved = await saveBoard(prev => {
      let base = prev;
      let statId = qForm.statId;

      if (statId === '__new__' && qForm.newStatName.trim()) {
        const created = addStat(prev, { name: qForm.newStatName, emoji: qForm.newStatEmoji, color: qForm.newStatColor, kind: qForm.newStatKind });
        statId = created.stat.id;
        base = setStatActivity(created.board, statId, qForm.newStatActivityId || '', today);
      }

      // 연결 스탯을 '없음'으로 두면 statId ''로 저장하고 중립 색·아이콘을 쓴다.
      const st = base.stats.find(s => s.id === statId);
      const skill = st && base.skillBook?.[st.id]?.find(sk => sk.id === qForm.skillId);
      const emoji = skill?.icon || st?.emoji || '🎯';
      const color = st?.color || NEUTRAL_QUEST_COLOR;
      const questId = questModal?.mode === 'edit' && questModal.quest ? questModal.quest.id : `q-${Date.now()}`;
      base = linkQuestToSkill(base, { questId, title: qForm.title.trim(), statId: st?.id || '', skillId: skill?.id || '', difficulty: qForm.difficulty });

      if (questModal?.mode === 'edit' && questModal.quest) {
        return {
          ...base,
          activeQuests: base.activeQuests.map(q => (q.id === questModal.quest.id ? {
            ...q,
            tier: qForm.tier,
            statId: st?.id || '',
            emoji,
            color,
            title: qForm.title.trim(),
            mode: qForm.mode,
            activityId: qForm.mode === 'record' ? qForm.activityId : '',
            mediaId: qForm.mode === 'media' ? qForm.mediaId : '',
            target: Number(qForm.target) || 10,
            unit: qForm.mode === 'record' ? '시간' : qForm.unit,
            rewardXp: questDifficultyXp(qForm.difficulty),
            dueDate: qForm.dueDate,
          } : q)),
        };
      }

      const subs = qForm.subText
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean)
        .map((title, idx) => ({ id: `sq-${Date.now()}-${idx}`, title, done: false }));

      const newQ = {
        id: questId,
        tier: qForm.tier,
        statId: st?.id || '',
        emoji,
        color,
        title: qForm.title.trim(),
        mode: qForm.mode,
        activityId: qForm.mode === 'record' ? qForm.activityId : '',
        mediaId: qForm.mode === 'media' ? qForm.mediaId : '',
        current: 0,
        target: Number(qForm.target) || 10,
        unit: qForm.mode === 'record' ? '시간' : qForm.unit,
        rewardXp: questDifficultyXp(qForm.difficulty),
        startDate: today,
        dueDate: qForm.dueDate || prev.season?.endDate || '',
        subquests: subs,
      };
      return { ...base, activeQuests: [...base.activeQuests, newQ] };
    });
    if (!saved) return;
    setQuestModal(null);
  };

  const toggleSubquest = async (quest, subId) => {
    const targetSub = (quest.subquests || []).find(s => s.id === subId);
    if (!targetSub) return;
    const nextDone = !targetSub.done;
    const saved = await saveBoard(prev => setSubquestDone(prev, quest.id, subId, nextDone));
    if (!saved) return;
    // 오늘 할 일에 꽂혀있으면 같이 동기화
    const pinnedTask = pinnedMap.get(`${quest.id}:${subId}`);
    if (pinnedTask && pinnedTask.completed !== nextDone) {
      tasksData?.toggleTask?.(pinnedTask.id, pinnedTask.completed).catch(() => {});
    }
    if (nextDone) {
      onQuestActivity?.(0.5, `'${targetSub.title}' 달성`);
      showNotice(quest.statId ? `✓ 세부 단계 완료! (+${SUBQUEST_XP} XP)` : '✓ 세부 단계 완료!');
    }
  };

  const handlePinToToday = async (quest, sq) => {
    const key = `${quest.id}:${sq.id}`;
    const existing = pinnedMap.get(key);
    try {
      if (existing) {
        await tasksData?.deleteTask?.(existing.id);
        showNotice(`"${sq.title}"을(를) 오늘 할 일에서 뺐어요.`);
      } else {
        await tasksData?.addTask?.({
          title: sq.title,
          dueDate: today,
          timeSlot: '오후',
          questId: quest.id,
          subId: sq.id,
        });
        showNotice(`📅 "${sq.title}"을(를) 오늘 할 일(오후)에 올렸어요!`);
      }
    } catch {
      setFailure('오늘 할 일을 바꾸지 못했어요. 연결 상태를 확인해 주세요.');
    }
  };

  const handleAddSubquest = async (e, questId) => {
    e.preventDefault();
    const text = (subInputs[questId] || '').trim();
    if (!text) return;
    const saved = await saveBoard(prev => ({
      ...prev,
      activeQuests: prev.activeQuests.map(q => (q.id === questId ? {
        ...q,
        subquests: [...(q.subquests || []), { id: `sq-${Date.now()}`, title: text, done: false }],
      } : q)),
    }));
    if (!saved) return;
    setSubInputs(prev => ({ ...prev, [questId]: '' }));
  };

  const handleDeleteSubquest = async (questId, subId, title) => {
    if (!window.confirm(`"${title}" 세부 단계를 삭제할까요?`)) return;
    await saveBoard(prev => ({
      ...prev,
      activeQuests: prev.activeQuests.map(q => (q.id === questId ? {
        ...q,
        subquests: (q.subquests || []).filter(s => s.id !== subId),
      } : q)),
    }));
  };

  const handleCompleteQuest = async quest => {
    const reward = quest.rewardXp ?? 80;
    const prog = computeQuestProgress(quest, progressCtx);
    const saved = await saveBoard(prev => {
      const { stats } = applyStatXp(prev.stats, quest.statId, reward);
      return {
        ...completeLinkedMilestone(prev, quest.id),
        stats,
        activeQuests: prev.activeQuests.filter(q => q.id !== quest.id),
        completedQuests: [...prev.completedQuests, { ...quest, completedAt: today, finalLabel: prog.label }],
      };
    });
    if (!saved) return;
    onQuestActivity?.(Math.max(1, Math.round((reward / 40) * 2) / 2), `'${quest.title}' 완료`);
    showNotice(quest.statId ? `🏆 "${quest.title}" 시즌 완료 기록! (+${reward} XP)` : `🏆 "${quest.title}" 시즌 완료 기록!`);
  };

  const handleMoveToVault = async quest => {
    const saved = await saveBoard(prev => ({
      ...prev,
      activeQuests: prev.activeQuests.filter(q => q.id !== quest.id),
      vault: [...prev.vault, questToVaultItem(quest, `v-${Date.now()}`)],
    }));
    if (!saved) return;
    showNotice(`📦 "${quest.title}"을(를) 다음 시즌 보관함으로 옮겼어요.`);
  };

  const handleDeleteQuest = async quest => {
    if (!window.confirm(`"${quest.title}" 퀘스트를 삭제할까요? 되돌릴 수 없어요.`)) return;
    const saved = await saveBoard(prev => ({
      ...prev,
      activeQuests: prev.activeQuests.filter(q => q.id !== quest.id),
    }));
    if (!saved) return;
    setQuestModal(null);
    showNotice(`🗑️ "${quest.title}"을(를) 삭제했어요.`);
  };

  const handleRestoreCompleted = async q => {
    await saveBoard(prev => ({
      ...prev,
      completedQuests: prev.completedQuests.filter(x => x.id !== q.id),
      activeQuests: [...prev.activeQuests, q],
    }));
  };

  const handleAddVault = async e => {
    e.preventDefault();
    if (!vaultTitle.trim()) return;
    const st = actStats[0];
    const saved = await saveBoard(prev => ({
      ...prev,
      vault: [...prev.vault, { id: `v-${Date.now()}`, title: vaultTitle.trim(), statId: st?.id || '', emoji: st?.emoji || '✨', color: st?.color || '#6366f1' }],
    }));
    if (!saved) return;
    setVaultTitle('');
  };

  const handlePromoteVault = async (item, tier) => {
    const st = actStats.find(s => s.id === item.statId);
    await saveBoard(prev => ({
      ...prev,
      vault: prev.vault.filter(v => v.id !== item.id),
      activeQuests: [...prev.activeQuests, {
        id: `q-${Date.now()}`,
        tier,
        statId: st?.id || '',
        emoji: item.emoji || st?.emoji || '🎯',
        color: item.color || st?.color || NEUTRAL_QUEST_COLOR,
        title: item.title,
        mode: 'check',
        rewardXp: 80,
        startDate: today,
        dueDate: prev.season?.endDate || '',
        subquests: [],
      }],
    }));
  };

  const openSeasonSettings = (target = true) => {
    const { title, startDate, endDate, focusStatIds, compass } = board.season;
    setSForm({ title, startDate, endDate, focusStatIds: focusStatIds || [], compass });
    setSeasonModalOpen(target);
  };

  const handleSaveSeasonSettings = async e => {
    e.preventDefault();
    if (!sForm.title.trim()) return;
    const saved = await saveBoard(prev => ({
      ...prev,
      season: {
        ...(prev.season || { number: 1 }),
        title: sForm.title.trim(),
        startDate: sForm.startDate,
        endDate: sForm.endDate,
        focusStatIds: sForm.focusStatIds.slice(0, MAX_FOCUS_STATS),
        compass: sForm.compass,
      },
    }));
    if (!saved) return;
    setSeasonModalOpen(false);
  };

  const handleCloseSeason = async next => {
    const { title } = board.season;
    const saved = await saveBoard(prev => startNextSeason(prev, next), prev => seasonRecord(prev, progressCtx, today));
    if (!saved) return;
    setCloseOpen(false);
    showNotice(`🏁 "${title}" 시즌을 마무리했어요. 결산에서 다시 볼 수 있어요.`);
  };

  if (!ready) return <p role="status" className="view-loading">시즌 목표를 불러오는 중…</p>;
  if (error) return <p role="alert" className="today-block-empty">시즌 목표를 불러오지 못했어요. 연결을 확인해 주세요.</p>;

  // 첫 시즌 시작 빈 상태
  if (!board.season) {
    return (
      <div className="season-page">
        <form className="season-empty-card" onSubmit={handleStartFirstSeason}>
          <h2>⚔️ 첫 번째 시즌을 시작해보세요</h2>
          <p>기간을 정해두고 이번 시즌에 집중할 메인·사이드 퀘스트와 스킬 도감을 운영할 수 있어요.</p>
          <SeasonPeriodFields form={initForm} setForm={setInitForm} placeholder="예: 2026 겨울방학 시즌 1" />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', fontWeight: 600, cursor: 'pointer' }}>
            <input type="checkbox" checked={initForm.useStarterStats} onChange={e => setInitForm(f => ({ ...f, useStarterStats: e.target.checked }))} />
            기본 4개 분야(공부·개발·취미·운동)로 바로 시작 (나중에 자유롭게 편집/삭제 가능)
          </label>
          <FocusStatPicker stats={initStats} value={initForm.focusStatIds} onChange={focusStatIds => setInitForm(f => ({ ...f, focusStatIds }))} />
          <CompassFields form={initForm} setForm={setInitForm} />
          <button type="submit" className="season-btn-primary" style={{ justifyContent: 'center', padding: '10px 16px' }}>
            ✨ 시즌 시작하기
          </button>
        </form>
      </div>
    );
  }

  const metrics = seasonTimeMetrics(board.season, today);
  const mainQuests = board.activeQuests.filter(q => q.tier !== 'side');
  const sideQuests = board.activeQuests.filter(q => q.tier === 'side');
  const ls = learning?.stats;

  const renderSubquestList = (q, limit = null) => {
    const subs = q.subquests || [];
    // 항상 미완료 → 완료 순서 고정 (펼침/접힘 시 순서 흔들림 방지)
    const ordered = [...subs.filter(s => !s.done), ...subs.filter(s => s.done)];
    const visible = limit ? ordered.slice(0, limit) : ordered;
    return (
      <ul className="subquest-list" style={limit ? undefined : { minHeight: 0 }}>
        {visible.map(sq => {
          const pinned = pinnedMap.has(`${q.id}:${sq.id}`);
          return (
            <li key={sq.id} className={`subquest-item ${sq.done ? 'is-done' : ''}`}>
              <input
                type="checkbox"
                className="subquest-cb"
                style={{ accentColor: q.color }}
                checked={sq.done}
                onChange={() => toggleSubquest(q, sq.id)}
              />
              <span className="subquest-text" onClick={() => toggleSubquest(q, sq.id)}>{sq.title}</span>
              {!sq.done && tasksData && (
                <button
                  type="button"
                  className={`subquest-today-btn ${pinned ? 'is-pinned' : ''}`}
                  title="오늘 할 일로 보내기"
                  onClick={() => handlePinToToday(q, sq)}
                >
                  {pinned ? '📅 오늘' : '📅'}
                </button>
              )}
              <button type="button" className="subquest-del" onClick={() => handleDeleteSubquest(q.id, sq.id, sq.title)} title="삭제">✕</button>
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div className="season-page">
      {/* 1. 시즌 배너 */}
      <section className="season-banner" aria-label="현재 시즌 요약">
        <div className="season-top">
          <div>
            <div className="season-eyebrow"><span className="season-dot" />SEASON {seasonNo(board.season.number)} · {metrics.ended ? '시즌 종료' : 'ACTIVE'}</div>
            <div className="season-title-row">
              <h1 className="season-title">{board.season.title}</h1>
              <span className="season-dday-pill">{metrics.ended ? '종료' : `D-${metrics.daysLeft}`}</span>
            </div>
            <p className="season-period">
              {board.season.startDate} ~ {board.season.endDate}
              {ls?.goal ? ` · 하루 학습 목표 ${duration(ls.goal.minutes)}` : ''}
            </p>
          </div>
          <div className="season-actions">
            {metrics.ended && (
              <button type="button" className="season-btn-primary" onClick={() => setCloseOpen(true)}>🏁 시즌 마무리</button>
            )}
            <button type="button" className={metrics.ended ? 'season-btn-outline' : 'season-btn-primary'} onClick={() => openAddQuest('main')}>+ 새 퀘스트</button>
            <button type="button" className="season-btn-outline" onClick={() => setMapOpen(true)}>📖 스킬 도감</button>
            <button
              type="button"
              className="season-btn-outline"
              onClick={() => { onReportOpen?.(); setReportOpen(true); }}
            >
              📊 결산
            </button>
            <button
              type="button"
              className="season-btn-outline"
              title="시즌 설정"
              onClick={() => openSeasonSettings()}
            >
              ⚙️
            </button>
          </div>
        </div>

        <SeasonCompass compass={board.season.compass} onEdit={() => openSeasonSettings('compass')} />

        <div className="season-metrics-row">
          <div className="season-time-box">
            <div className="season-time-head">
              <span>시즌 경과 {metrics.elapsedDays}일 / {metrics.totalDays}일</span>
              <span>{metrics.timePct}%</span>
            </div>
            <div className="season-bar-track">
              <div className="season-bar-fill" style={{ width: `${metrics.timePct}%` }} />
            </div>
          </div>
          <div className="season-stat-box">
            <div className="season-stat-item">
              <span>연속 학습일</span>
              <strong>{ls?.streak || 0}일</strong>
            </div>
            <div className="season-stat-item">
              <span>이번 주 학습</span>
              <strong>{duration(ls?.weekMinutes || 0)}</strong>
            </div>
            <div className="season-stat-item">
              <span>완료 퀘스트</span>
              <strong>🏆 {board.completedQuests.length}개</strong>
            </div>
          </div>
        </div>
      </section>

      {failure && <p role="alert" className="habit-error">{failure}</p>}

      {toast && <div role="status" style={{ fontSize: '0.82rem', fontWeight: 700, color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 9, padding: '8px 12px' }}>{toast}</div>}

      {/* 2. 메인 퀘스트 */}
      <section aria-label="메인 퀘스트">
        <div className="season-sec-hdr">
          <div className="season-sec-left">
            <h2 className="season-sec-title">⚔️ 메인 퀘스트</h2>
            <span className="season-count-pill">{mainQuests.length}</span>
          </div>
        </div>

        {mainQuests.length === 0 ? (
          <div className="season-empty-box">
            진행 중인 메인 퀘스트가 없습니다. <b>+ 새 퀘스트</b>로 추가하거나 <b>📖 스킬 도감</b>에서 이정표를 올려보세요.
          </div>
        ) : (
          <div className="quest-grid">
            {mainQuests.map(q => {
              const prog = computeQuestProgress(q, progressCtx);
              const dLeft = questDaysLeft(q, board.season, today);
              const isExpanded = Boolean(expandedMain[q.id]);
              const subs = q.subquests || [];
              const doneSubCount = subs.filter(s => s.done).length;
              const hiddenCount = Math.max(0, subs.length - 3);
              return (
                <article key={q.id} className={`quest-card ${prog.cleared ? 'is-cleared' : ''}`} style={{ '--q-color': q.color }}>
                  <div className="quest-card-top">
                    <h3 className="quest-title">{q.emoji} {q.title}</h3>
                    <DDayBadge days={dLeft} cleared={prog.cleared} />
                  </div>

                  <div className="quest-prog-box">
                    <div className="quest-prog-head">
                      <span>{prog.label}</span>
                      <span className="quest-prog-pct" style={{ color: prog.cleared ? '#059669' : q.color }}>{prog.pct}%</span>
                    </div>
                    <div className="quest-bar-track">
                      <div className="quest-bar-fill" style={{ width: `${prog.pct}%`, background: prog.cleared ? '#10b981' : q.color }} />
                    </div>
                  </div>

                  <div className="subquest-section">
                    <div className="subquest-hdr">
                      <span>{isExpanded ? '세부 퀘스트 전체' : '다음 할 단계'}</span>
                      <span>{doneSubCount}/{subs.length}</span>
                    </div>
                    {renderSubquestList(q, isExpanded ? null : 3)}
                    {isExpanded && (
                      <form className="subquest-add-form" onSubmit={e => handleAddSubquest(e, q.id)}>
                        <input
                          className="subquest-add-input"
                          placeholder="+ 세부 퀘스트 추가"
                          value={subInputs[q.id] || ''}
                          onChange={e => setSubInputs(p => ({ ...p, [q.id]: e.target.value }))}
                        />
                        <button type="submit" className="subquest-add-btn">추가</button>
                      </form>
                    )}
                    <button
                      type="button"
                      className="subquest-more-btn"
                      onClick={() => setExpandedMain(p => ({ ...p, [q.id]: !p[q.id] }))}
                    >
                      {isExpanded ? '세부 퀘스트 접기 ▲' : (hiddenCount > 0 ? `+ ${hiddenCount}개 더 보기 · 추가 ▾` : '+ 세부 퀘스트 추가 ▾')}
                    </button>
                  </div>

                  <div className="quest-foot">
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button type="button" className="quest-foot-btn" onClick={() => openEditQuest(q)}>수정</button>
                      <button type="button" className="quest-foot-btn" onClick={() => handleMoveToVault(q)}>보관함</button>
                    </div>
                    <button
                      type="button"
                      className={`quest-foot-btn ${prog.cleared ? 'is-clear-cta' : ''}`}
                      onClick={() => handleCompleteQuest(q)}
                    >
                      🏆 시즌 완료로 기록
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. 사이드 퀘스트 (1줄 슬림 아코디언) */}
      <section aria-label="사이드 퀘스트">
        <div className="season-sec-hdr">
          <div className="season-sec-left">
            <h2 className="season-sec-title">🌿 사이드 퀘스트</h2>
            <span className="season-count-pill" style={{ background: '#f1f5f9', color: '#475569' }}>{sideQuests.length}</span>
          </div>
        </div>
        {sideQuests.length === 0 ? (
          <div className="season-empty-box">진행 중인 사이드 퀘스트가 없습니다.</div>
        ) : (
          <div className="side-list">
            {sideQuests.map(q => {
              const prog = computeQuestProgress(q, progressCtx);
              const dLeft = questDaysLeft(q, board.season, today);
              const open = Boolean(expandedSide[q.id]);
              return (
                <div key={q.id} className="side-row" style={{ '--q-color': q.color }}>
                  <div className="side-row-summary" onClick={() => setExpandedSide(p => ({ ...p, [q.id]: !p[q.id] }))}>
                    <span className="side-row-title">{q.emoji} {q.title}</span>
                    <div className="side-row-prog">
                      <div className="quest-bar-track" style={{ flex: 1, height: 6 }}>
                        <div className="quest-bar-fill" style={{ width: `${prog.pct}%`, background: prog.cleared ? '#10b981' : q.color }} />
                      </div>
                      <span style={{ color: prog.cleared ? '#059669' : q.color }}>{prog.pct}%</span>
                    </div>
                    <DDayBadge days={dLeft} cleared={prog.cleared} />
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{open ? '▲' : '▼'}</span>
                  </div>
                  {open && (
                    <div className="side-row-body">
                      {renderSubquestList(q, null)}
                      <form className="subquest-add-form" onSubmit={e => handleAddSubquest(e, q.id)}>
                        <input
                          className="subquest-add-input"
                          placeholder="+ 세부 단계 추가"
                          value={subInputs[q.id] || ''}
                          onChange={e => setSubInputs(p => ({ ...p, [q.id]: e.target.value }))}
                        />
                        <button type="submit" className="subquest-add-btn">추가</button>
                      </form>
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button type="button" className="quest-foot-btn" onClick={() => openEditQuest(q)}>수정</button>
                          <button type="button" className="quest-foot-btn" onClick={() => handleMoveToVault(q)}>보관함</button>
                        </div>
                        <button type="button" className={`quest-foot-btn ${prog.cleared ? 'is-clear-cta' : ''}`} onClick={() => handleCompleteQuest(q)}>
                          🏆 시즌 완료로 기록
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. 이번 시즌 완료 기록 */}
      {board.completedQuests.length > 0 && (
        <section className="completed-strip" aria-label="이번 시즌 완료 기록">
          <button type="button" className="completed-strip-hdr" onClick={() => setCompletedOpen(v => !v)}>
            <span>🏆 이번 시즌 완료 기록 ({board.completedQuests.length})</span>
            <span>{completedOpen ? '접기 ▲' : '펼치기 ▼'}</span>
          </button>
          {completedOpen && (
            <div className="completed-strip-list">
              {board.completedQuests.map(q => (
                <div key={q.id} className="completed-row">
                  <span>{q.emoji} <b>{q.title}</b> <small style={{ color: '#059669' }}>({q.finalLabel || '완료'})</small></span>
                  <button type="button" className="quest-foot-btn" onClick={() => handleRestoreCompleted(q)}>↺ 복구</button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 5. 다음 시즌 보관함 */}
      <section className="vault-card" aria-label="다음 시즌 보관함">
        <div className="vault-header-bar" onClick={() => setVaultOpen(v => !v)}>
          <span>📦 다음 시즌 보관함 <span className="season-count-pill" style={{ background: '#f1f5f9', color: '#475569' }}>{board.vault.length}</span></span>
          <span>{vaultOpen ? '접기 ▲' : '펼치기 ▼'}</span>
        </div>
        {vaultOpen && (
          <div className="vault-body">
            <form onSubmit={handleAddVault} style={{ display: 'flex', gap: 6 }}>
              <input
                value={vaultTitle}
                onChange={e => setVaultTitle(e.target.value)}
                placeholder="다음 시즌에 도전할 관심사나 목표 추가…"
                style={{ flex: 1, border: '1px solid var(--border)', borderRadius: 8, padding: '7px 10px', fontSize: '0.84rem' }}
              />
              <button type="submit" className="season-btn-outline">+ 담기</button>
            </form>
            <div className="vault-grid">
              {board.vault.map(item => (
                <div key={item.id} className="vault-item">
                  {editingVaultId === item.id ? (
                    <form
                      onSubmit={e => {
                        e.preventDefault();
                        if (!vaultEditTitle.trim()) return;
                        saveBoard(prev => ({
                          ...prev,
                          vault: prev.vault.map(v => (v.id === item.id ? { ...v, title: vaultEditTitle.trim() } : v)),
                        }));
                        setEditingVaultId(null);
                      }}
                      style={{ display: 'flex', gap: 5 }}
                    >
                      <input value={vaultEditTitle} onChange={e => setVaultEditTitle(e.target.value)} style={{ flex: 1, border: '1px solid var(--border)', borderRadius: 6, padding: '4px 7px', fontSize: '0.82rem' }} />
                      <button type="submit" className="quest-foot-btn">저장</button>
                    </form>
                  ) : (
                    <div className="vault-item-top">
                      <span className="vault-item-title">{item.emoji} {item.title}</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button type="button" className="quest-foot-btn" onClick={() => { setEditingVaultId(item.id); setVaultEditTitle(item.title); }}>✏️</button>
                        <button type="button" className="quest-foot-btn is-danger" onClick={() => window.confirm(`"${item.title}"을(를) 보관함에서 삭제할까요?`) && saveBoard(prev => ({ ...prev, vault: prev.vault.filter(v => v.id !== item.id) }))}>🗑️</button>
                      </div>
                    </div>
                  )}
                  <div className="vault-item-actions">
                    <button type="button" className="quest-foot-btn" onClick={() => handlePromoteVault(item, 'main')}>⚔️ 메인으로</button>
                    <button type="button" className="quest-foot-btn" onClick={() => handlePromoteVault(item, 'side')}>🌿 사이드로</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 모달들 */}
      {mapOpen && (
        <SkillMapModal
          board={board}
          today={today}
          uid={uid}
          activities={activeActivities}
          onUpdateBoard={saveBoard}
          failure={failure}
          onNotice={showNotice}
          onClose={() => setMapOpen(false)}
        />
      )}

      {reportOpen && (
        <SeasonReportModal
          board={board}
          learning={learning}
          progressCtx={progressCtx}
          loadHistory={loadHistory}
          onClose={() => setReportOpen(false)}
        />
      )}

      {closeOpen && (
        <CloseSeasonModal
          board={board}
          today={today}
          progressCtx={progressCtx}
          failure={failure}
          onSubmit={handleCloseSeason}
          onClose={() => setCloseOpen(false)}
        />
      )}

      {seasonModalOpen && (
        <div className="modal-overlay" onClick={() => setSeasonModalOpen(false)}>
          <form className="modal-box" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()} onSubmit={handleSaveSeasonSettings}>
            <div className="modal-hdr">
              <span className="modal-ttl">⚙️ 시즌 설정</span>
              <button type="button" className="modal-close" onClick={() => setSeasonModalOpen(false)}>✕</button>
            </div>
            <div className="modal-bdy" style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '72vh', overflowY: 'auto' }}>
              <SeasonPeriodFields form={sForm} setForm={setSForm} />
              <FocusStatPicker stats={actStats} value={sForm.focusStatIds} onChange={focusStatIds => setSForm(f => ({ ...f, focusStatIds }))} />
              <CompassFields form={sForm} setForm={setSForm} autoFocus={seasonModalOpen === 'compass'} />
            </div>
            <div className="modal-ftr">
              <button type="button" className="season-btn-outline" style={{ marginRight: 'auto' }} onClick={() => { setSeasonModalOpen(false); setCloseOpen(true); }}>🏁 시즌 마무리</button>
              <button type="button" className="season-btn-outline" onClick={() => setSeasonModalOpen(false)}>취소</button>
              <button type="submit" className="season-btn-primary">저장</button>
            </div>
          </form>
        </div>
      )}

      {questModal && (
        <div className="modal-overlay">
          {/* 바깥을 눌러도 닫지 않는다: 쓰던 입력이 사라지지 않게 ✕·취소로만 닫는다 */}
          <form className="modal-box" role="dialog" aria-modal="true" onSubmit={handleSaveQuest}>
            <div className="modal-hdr">
              <span className="modal-ttl">{questModal.mode === 'edit' ? '✏️ 퀘스트 수정' : '⚔️ 새 퀘스트'}</span>
              <button type="button" className="modal-close" onClick={() => setQuestModal(null)}>✕</button>
            </div>
            <div className="modal-bdy" style={{ display: 'flex', flexDirection: 'column', gap: 11, maxHeight: '72vh', overflowY: 'auto' }}>
              <div className="season-field-row-2">
                <label className="season-field">
                  구분
                  <select value={qForm.tier} onChange={e => setQForm(f => ({ ...f, tier: e.target.value }))}>
                    <option value="main">⚔️ 메인 퀘스트</option>
                    <option value="side">🌿 사이드 퀘스트</option>
                  </select>
                </label>
                <label className="season-field">
                  연결 스탯
                  <select value={qForm.statId} onChange={e => pickQuestStat(e.target.value)}>
                    <option value="">없음 (연결 안 함)</option>
                    {actStats.map(st => <option key={st.id} value={st.id}>{st.emoji} {st.name}</option>)}
                    <option value="__new__">+ 새 분야(스탯) 바로 만들기…</option>
                  </select>
                </label>
              </div>

              {(board.skillBook?.[qForm.statId]?.length || 0) > 0 && (
                <label className="season-field">
                  하위 스탯
                  <select value={qForm.skillId} onChange={e => setQForm(f => ({ ...f, skillId: e.target.value }))}>
                    <option value="">없음 (연결 안 함)</option>
                    {board.skillBook[qForm.statId].map(sk => <option key={sk.id} value={sk.id}>{sk.icon} {sk.name}</option>)}
                  </select>
                </label>
              )}

              {qForm.statId === '__new__' && (
                <div style={{ background: 'var(--bg)', border: '1px solid #c7d2fe', borderRadius: 9, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--primary-dark)' }}>✨ 새 분야(스탯) 정보 <EmojiWinHint /></div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input value={qForm.newStatEmoji} maxLength={4} onChange={e => setQForm(f => ({ ...f, newStatEmoji: e.target.value }))}
                      style={{ width: 48, textAlign: 'center', fontSize: '1rem', border: '1px solid var(--border)', borderRadius: 7, padding: 6 }} />
                    <input value={qForm.newStatName} onChange={e => setQForm(f => ({ ...f, newStatName: e.target.value }))}
                      placeholder="분야 이름 (예: 투자, 기타, 러닝)" required
                      style={{ flex: 1, border: '1px solid var(--border)', borderRadius: 7, padding: '7px 9px', fontSize: '0.84rem' }} />
                  </div>
                  <select value={qForm.newStatKind} aria-label="새 분야 구조" onChange={e => setQForm(f => ({ ...f, newStatKind: e.target.value }))}
                    style={{ border: '1px solid var(--border)', borderRadius: 7, padding: '7px 9px', fontSize: '0.84rem' }}>
                    <option value="multi">2단 재능 (하위 스킬로 세분화)</option>
                    <option value="single">1단 단일 스킬 (바로 누적)</option>
                  </select>
                  <EmojiPickerGrid value={qForm.newStatEmoji} onChange={newStatEmoji => setQForm(f => ({ ...f, newStatEmoji }))} />
                  <ColorSwatchPicker value={qForm.newStatColor} onChange={newStatColor => setQForm(f => ({ ...f, newStatColor }))} />
                  <label className="season-field">
                    기록 연결
                    <StatActivitySelect className="" groups={statActivityGroups} value={qForm.newStatActivityId || ''} label="새 분야 기록 활동" onChange={newStatActivityId => setQForm(f => ({ ...f, newStatActivityId }))} />
                  </label>
                </div>
              )}

              <label className="season-field">
                퀘스트 이름
                <input value={qForm.title} onChange={e => setQForm(f => ({ ...f, title: e.target.value }))} placeholder="예: 기업분석 강의 완강 & 3개 리포트" required />
              </label>

              <div className="season-field-row-2">
                <div className="season-field">
                  <span>난이도 (완료 보상)</span>
                  <DifficultySelect label="퀘스트 난이도" unit="XP" value={qForm.difficulty} onChange={difficulty => setQForm(f => ({ ...f, difficulty }))} />
                </div>
                <label className="season-field">
                  마감일
                  <input type="date" value={qForm.dueDate} onChange={e => setQForm(f => ({ ...f, dueDate: e.target.value }))} />
                </label>
              </div>

              <label className="season-field">
                진행도 계산 방식
                <select value={qForm.mode} onChange={e => setQForm(f => ({ ...f, mode: e.target.value }))}>
                  <option value="check">☑️ 세부 퀘스트 체크리스트</option>
                  <option value="record">🕐 기록 탭 활동 시간 자동 연동</option>
                  <option value="media">🎈 여가 탭 매체 진도 자동 연동</option>
                </select>
              </label>

              {qForm.mode === 'record' && (
                <div className="season-field-row-2">
                  <label className="season-field">
                    연동할 기록 활동
                    <select value={qForm.activityId} onChange={e => setQForm(f => ({ ...f, activityId: e.target.value }))}>
                      <option value="">전체 학습 시간</option>
                      {activeActivities.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </label>
                  <label className="season-field">
                    목표 누적 시간 (시간)
                    <input type="number" min={1} max={1000} value={qForm.target} onChange={e => setQForm(f => ({ ...f, target: e.target.value }))} />
                  </label>
                </div>
              )}

              {qForm.mode === 'media' && (
                <label className="season-field">
                  연동할 여가 매체
                  <select value={qForm.mediaId} onChange={e => setQForm(f => ({ ...f, mediaId: e.target.value }))}>
                    {progressMedia.length === 0 && <option value="">여가 탭에 등록된 매체가 없어요</option>}
                    {progressMedia.map(m => <option key={m.id} value={m.id}>{m.name} ({m.done || 0}/{m.total || 0}{m.unit || ''})</option>)}
                  </select>
                </label>
              )}

              {questModal.mode === 'add' && (
                <label className="season-field">
                  초기 세부 퀘스트 (줄바꿈으로 구분 · 선택)
                  <textarea rows={3} value={qForm.subText} onChange={e => setQForm(f => ({ ...f, subText: e.target.value }))} placeholder={'예:\n1~5강 듣고 요약\n실전 분석 리포트 작성'} />
                </label>
              )}
            </div>
            <div className="modal-ftr">
              {questModal.mode === 'edit' && (
                <button type="button" className="season-btn-outline" style={{ marginRight: 'auto', color: '#dc2626' }} onClick={() => handleDeleteQuest(questModal.quest)}>🗑️ 삭제</button>
              )}
              <button type="button" className="season-btn-outline" onClick={() => setQuestModal(null)}>취소</button>
              <button type="submit" className="season-btn-primary">{questModal.mode === 'edit' ? '저장' : '추가'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
