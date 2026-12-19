import { useEffect, useRef, useState } from 'react';
import {
  STAT_PALETTE,
  activeStatsOf,
  addMilestone,
  addSkill,
  addStat,
  canRankUp,
  convertStatToSingle,
  deleteMilestone,
  deleteSubSkill,
  domainHours,
  domainRankIdx,
  editMilestone,
  isItemLinkedActive,
  isMaxRank,
  isSingleDomain,
  launchMilestoneQuest,
  milestonePts,
  moveStatOrder,
  rankLabel,
  rankReqPts,
  rankTier,
  rankTitle,
  rankUpSkill,
  setMilestoneDone,
  setSkillActivity,
  skillPct,
  skillRawPts,
  updateSubSkill,
} from '../../features/season/seasonModel.mjs';
import { ColorSwatchPicker, DifficultySelect, EmojiPickerGrid, EmojiWinHint } from './EmojiColorPickers';
import { useCollection } from '../../lib/useCollection';
import { subscribeControlActivities } from '../../features/planner/controlService';

function RankPill({ rankIdx }) {
  return <span className={`mabi-rank-pill tier-${rankTier(rankIdx)}`}>{rankLabel(rankIdx)}</span>;
}

function SkillBar({ skill }) {
  const pct = skillPct(skill);
  return (
    <div className="mabi-bar-track">
      <div className={`mabi-bar-fill tier-${rankTier(skill?.rankIdx)} ${pct >= 100 ? 'is-ready' : ''}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function MilestoneChip({ item }) {
  return <span className="mabi-bonus-chip" title={`+${milestonePts(item)} pt`}>★{item.difficulty}</span>;
}

// 분야 추가·수정 공용 폼
function StatForm({ draft, setDraft, withKind, onSubmit, children }) {
  return (
    <form className="mabi-detail-panel mabi-stat-form" onSubmit={onSubmit}>
      <label className="season-field">
        분야 이름
        <input value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} placeholder="예: 철학, 글쓰기, 사진, 요리" required />
      </label>
      {withKind && (
        <label className="season-field">
          구조 선택
          <select value={draft.kind} onChange={e => setDraft(d => ({ ...d, kind: e.target.value }))}>
            <option value="multi">2단 재능 (하위 스킬로 세분화)</option>
            <option value="single">1단 단일 스킬 (바로 누적)</option>
          </select>
        </label>
      )}
      <div className="season-field">
        <span>이모지 <EmojiWinHint /></span>
        <input value={draft.emoji} onChange={e => setDraft(d => ({ ...d, emoji: e.target.value }))} aria-label="분야 이모지" className="mabi-emoji-input" />
        <EmojiPickerGrid value={draft.emoji} onChange={emoji => setDraft(d => ({ ...d, emoji }))} />
      </div>
      <div className="season-field">
        <span>대표 색상</span>
        <ColorSwatchPicker value={draft.color} onChange={color => setDraft(d => ({ ...d, color }))} />
      </div>
      {children}
    </form>
  );
}

// 하위 스킬 추가·수정 공용 폼: 이모지·이름 칸과 이모지 선택, 그 아래는 children
function SubSkillForm({ className, title, draft, setDraft, onSubmit, children }) {
  return (
    <form className={className} onSubmit={onSubmit}>
      <div className="mabi-sub-form-hdr">
        <span>{title}</span>
        <EmojiWinHint />
      </div>
      <div className="mabi-sub-form-row">
        <input value={draft.icon} onChange={e => setDraft(d => ({ ...d, icon: e.target.value }))} title="이모지 (Win + .)" aria-label="하위 스킬 이모지" className="mabi-emoji-input" />
        <input value={draft.name} onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} placeholder="예: 매크로, 말하기, 아르페지오" aria-label="하위 스킬 이름" required />
      </div>
      <EmojiPickerGrid value={draft.icon} onChange={icon => setDraft(d => ({ ...d, icon }))} />
      {children}
    </form>
  );
}

// 스킬에 연결할 기록·통제 활동. 보관한 활동은 지금 연결된 것만 보인다.
function ActivitySelect({ groups, value, onChange, label }) {
  return (
    <select className="mabi-activity-select" aria-label={label} title="캘린더에 이 활동을 기록한 시간만큼 수련치가 오른다 (1시간 = +10 pt)" value={value} onChange={e => onChange(e.target.value)}>
      <option value="">기록 연결 안 함</option>
      {groups.map(g => (
        <optgroup key={g.label} label={g.label}>
          {g.activities.filter(a => !a.archived || a.id === value).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

export default function SkillMapModal({ board, today, uid, activities = [], onUpdateBoard, failure, onNotice, onClose }) {
  const [controlActivities] = useCollection(uid, subscribeControlActivities);
  // 통제 활동은 '어리석음' 묶음을 빼고 연결한다.
  const activityGroups = [
    { label: '기록', activities },
    { label: '통제', activities: controlActivities.filter(a => a.group !== 'foolish') },
  ];
  const [statId, setStatId] = useState('all');
  const [selectedSkillId, setSelectedSkillId] = useState(null);
  const [showAddStat, setShowAddStat] = useState(false);
  const [editingStatId, setEditingStatId] = useState(null);
  const [showAddSub, setShowAddSub] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [statDraft, setStatDraft] = useState({ name: '', emoji: '✨', color: STAT_PALETTE[0], kind: 'multi' });
  const [subDraft, setSubDraft] = useState({ icon: '', name: '', activityId: '' });
  const [editingSkillId, setEditingSkillId] = useState(null);
  const [skillDraft, setSkillDraft] = useState({ icon: '', name: '' });
  const [itemDraft, setItemDraft] = useState({ title: '', difficulty: 2 });
  const [newItem, setNewItem] = useState({ title: '', difficulty: 2 });
  const [notice, setNotice] = useState('');
  const noticeTimer = useRef(null);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  const say = msg => {
    setNotice(msg);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 2600);
  };

  const actStats = activeStatsOf(board.stats);
  const archivedStats = (board.stats || []).filter(s => s.archived);
  const focusIds = board.season?.focusStatIds || [];
  const skillsOf = id => board.skillBook?.[id] || [];
  const editingStat = editingStatId ? board.stats.find(s => s.id === editingStatId) : null;
  const isAll = statId === 'all' || !actStats.some(s => s.id === statId);
  const st = isAll ? null : actStats.find(s => s.id === statId);
  const skills = st ? skillsOf(st.id) : [];
  const selected = skills.find(sk => sk.id === selectedSkillId) || skills[0] || null;
  const single = isSingleDomain(st, skills);
  const showTabs = !showAddStat && !editingStat;

  const openStat = id => {
    setStatId(id);
    setShowAddStat(false);
    setEditingStatId(null);
    setShowAddSub(false);
    setShowDone(false);
    setEditingItemId(null);
    setEditingSkillId(null);
    setSelectedSkillId(null);
  };

  const openAddStat = () => {
    setStatDraft({ name: '', emoji: '✨', color: STAT_PALETTE[board.stats.length % STAT_PALETTE.length], kind: 'multi' });
    setEditingStatId(null);
    setShowAddStat(true);
  };

  const openEditStat = stat => {
    setStatDraft({ name: stat.name, emoji: stat.emoji || '✨', color: stat.color || STAT_PALETTE[0], kind: stat.kind });
    setShowAddStat(false);
    setEditingStatId(stat.id);
  };

  const handleAddStat = async e => {
    e.preventDefault();
    if (!statDraft.name.trim()) return;
    let created = null;
    const ok = await onUpdateBoard(prev => {
      const res = addStat(prev, statDraft);
      created = res.stat;
      return res.board;
    });
    if (!ok || !created) return;
    openStat(created.id);
    say(`✨ 새 분야 "${created.emoji} ${created.name}"을(를) 추가했어요!`);
  };

  const handleEditStat = async e => {
    e.preventDefault();
    const name = statDraft.name.trim();
    if (!name || !editingStat) return;
    const id = editingStat.id;
    const emoji = statDraft.emoji.trim() || editingStat.emoji;
    const ok = await onUpdateBoard(prev => ({
      ...prev,
      stats: prev.stats.map(s => (s.id === id ? { ...s, name, emoji, color: statDraft.color } : s)),
      activeQuests: prev.activeQuests.map(q => (q.statId === id ? { ...q, color: statDraft.color } : q)),
    }));
    if (!ok) return;
    setEditingStatId(null);
    say(`✏️ "${emoji} ${name}" 분야 정보를 수정했어요.`);
  };

  const dropFocus = (season, id) => (season ? { ...season, focusStatIds: (season.focusStatIds || []).filter(f => f !== id) } : season);

  const handleArchiveStat = async stat => {
    if (actStats.length <= 1) { say('최소 1개 이상의 활성 분야가 필요합니다.'); return; }
    const ok = await onUpdateBoard(prev => ({
      ...prev,
      season: dropFocus(prev.season, stat.id),
      stats: prev.stats.map(s => (s.id === stat.id ? { ...s, archived: true } : s)),
    }));
    if (!ok) return;
    openStat('all');
    say(`📦 "${stat.name}" 분야를 보관했어요. 랭크·기록은 유지됩니다.`);
  };

  const handleDeleteStat = async stat => {
    if (actStats.length <= 1) { say('최소 1개 이상의 활성 분야가 필요합니다.'); return; }
    if (!window.confirm(`'${stat.name}' 분야와 하위 스킬·이정표를 모두 삭제할까요? 되돌릴 수 없어요.`)) return;
    const ok = await onUpdateBoard(prev => {
      const { [stat.id]: _removed, ...skillBook } = prev.skillBook || {};
      return { ...prev, season: dropFocus(prev.season, stat.id), stats: prev.stats.filter(s => s.id !== stat.id), skillBook };
    });
    if (!ok) return;
    openStat('all');
    say(`🗑️ "${stat.name}" 분야를 삭제했어요.`);
  };

  const handleRestoreStat = async stat => {
    const ok = await onUpdateBoard(prev => ({ ...prev, stats: prev.stats.map(s => (s.id === stat.id ? { ...s, archived: false } : s)) }));
    if (!ok) return;
    openStat(stat.id);
    say(`✨ "${stat.name}" 분야를 복구했어요.`);
  };

  const handleConvertMulti = async () => {
    const ok = await onUpdateBoard(prev => ({ ...prev, stats: prev.stats.map(s => (s.id === st.id ? { ...s, kind: 'multi' } : s)) }));
    if (!ok) return;
    setSubDraft({ icon: st.emoji || '', name: '', activityId: '' });
    setShowAddSub(true);
    say(`✨ "${st.name}" 분야를 하위 스킬 구조로 전환했어요.`);
  };

  const handleConvertSingle = async () => {
    const ok = await onUpdateBoard(prev => convertStatToSingle(prev, st.id));
    if (!ok) return;
    setShowAddSub(false);
    say(`✨ "${st.name}" 분야를 단일 스킬로 전환했어요.`);
  };

  const handleMoveStat = delta => onUpdateBoard(prev => moveStatOrder(prev, st.id, delta));

  const handleAddSub = async e => {
    e.preventDefault();
    const name = subDraft.name.trim();
    if (!name) return;
    const icon = subDraft.icon.trim() || '✨';
    let created = null;
    const ok = await onUpdateBoard(prev => {
      const res = addSkill(prev, st.id, icon, name);
      created = res.skill;
      return setSkillActivity(res.board, st.id, created.id, subDraft.activityId, today);
    });
    if (!ok) return;
    setShowAddSub(false);
    setSelectedSkillId(created.id);
    say(`✨ 하위 스킬 "${icon} ${name}"을(를) 추가했어요!`);
  };

  const selectSkill = id => {
    setSelectedSkillId(id);
    setShowDone(false);
    setEditingItemId(null);
    setEditingSkillId(null);
  };

  const openEditSkill = sk => {
    setSkillDraft({ icon: sk.icon || st.emoji || '', name: sk.name });
    setEditingSkillId(sk.id);
  };

  const handleSaveSkill = async (e, sk) => {
    e.preventDefault();
    const name = skillDraft.name.trim();
    if (!name) return;
    const icon = skillDraft.icon.trim() || sk.icon || st.emoji;
    const ok = await onUpdateBoard(prev => updateSubSkill(prev, st.id, sk.id, skillDraft));
    if (!ok) return;
    setEditingSkillId(null);
    say(`✏️ 하위 스킬 "${icon} ${name}" 정보를 수정했어요.`);
  };

  const handleDeleteSkill = async sk => {
    if (!window.confirm(`'${sk.name}' 하위 스킬과 이정표를 모두 삭제할까요? 되돌릴 수 없어요.`)) return;
    const ok = await onUpdateBoard(prev => deleteSubSkill(prev, st.id, sk.id));
    if (!ok) return;
    selectSkill(null);
    say(`🗑️ 하위 스킬 "${sk.name}"을(를) 삭제했어요.`);
  };

  const handleLinkActivity = async (sk, activityId) => {
    const ok = await onUpdateBoard(prev => setSkillActivity(prev, st.id, sk.id, activityId, today));
    const name = activityGroups.flatMap(g => g.activities).find(a => a.id === activityId)?.name;
    if (ok) say(name ? `📅 오늘부터 "${name}" 기록 시간이 ${sk.name} 수련치로 쌓여요.` : `${sk.name}의 기록 연결을 끊었어요.`);
  };

  const handleCheck = async (sk, it, done) => {
    const ok = await onUpdateBoard(prev => setMilestoneDone(prev, st.id, sk.id, it.id, done));
    if (!ok) return;
    say(done ? `✓ "${it.title}" 완료! 수련치 +${milestonePts(it)} pt` : `↺ "${it.title}"을(를) 진행 중 목록으로 복구했어요.`);
  };

  const handleRankUp = async sk => {
    const before = sk.rankIdx;
    const ok = await onUpdateBoard(prev => rankUpSkill(prev, st.id, sk.id, today));
    if (!ok) return;
    const titleUp = rankTitle(before + 1) !== rankTitle(before) ? ` · '${rankTitle(before + 1)}' 칭호 해금!` : '';
    say(`🎉 ${sk.icon || ''} ${sk.name} ${rankLabel(before + 1)} 승급!${titleUp}`);
  };

  const handleLaunch = async (sk, it, tier) => {
    const ok = await onUpdateBoard(prev => launchMilestoneQuest(prev, { statId: st.id, skillId: sk.id, itemId: it.id, tier, today }));
    if (!ok) return;
    onNotice?.(`📖 "${it.title}"을(를) 이번 시즌 ${tier === 'main' ? '메인' : '사이드'} 퀘스트로 올렸어요!`);
    onClose();
  };

  const handleSaveItem = async (e, sk, it) => {
    e.preventDefault();
    const title = itemDraft.title.trim();
    if (!title) return;
    const ok = await onUpdateBoard(prev => editMilestone(prev, st.id, sk.id, it.id, title, itemDraft.difficulty));
    if (ok) setEditingItemId(null);
  };

  const handleDeleteItem = async (sk, it) => {
    const ok = await onUpdateBoard(prev => deleteMilestone(prev, st.id, sk.id, it.id));
    if (!ok) return;
    setEditingItemId(null);
    say(`🗑️ "${it.title}" 이정표를 삭제했어요.`);
  };

  const handleAddItem = async (e, sk) => {
    e.preventDefault();
    const title = newItem.title.trim();
    if (!title) return;
    const ok = await onUpdateBoard(prev => addMilestone(prev, st.id, sk.id, title, newItem.difficulty));
    if (ok) setNewItem(d => ({ ...d, title: '' }));
  };

  const renderMilestone = (sk, it) => {
    if (editingItemId === it.id) {
      return (
        <form key={it.id} className="mabi-train-item mabi-edit-form" onSubmit={e => handleSaveItem(e, sk, it)}>
          <input type="text" value={itemDraft.title} onChange={e => setItemDraft(d => ({ ...d, title: e.target.value }))} required aria-label="이정표 제목" />
          <DifficultySelect label="이정표 난이도" value={itemDraft.difficulty} onChange={difficulty => setItemDraft(d => ({ ...d, difficulty }))} />
          <div className="mabi-train-actions">
            <button type="button" className="mabi-act-btn is-danger" onClick={() => handleDeleteItem(sk, it)}>삭제</button>
            <button type="button" className="mabi-act-btn" onClick={() => setEditingItemId(null)}>취소</button>
            <button type="submit" className="mabi-act-btn is-quest">저장</button>
          </div>
        </form>
      );
    }
    return (
      <div key={it.id} className="mabi-train-item">
        <div className="mabi-train-left">
          <button type="button" className="mabi-check" title="완료 체크" aria-label={`${it.title} 완료`} onClick={() => handleCheck(sk, it, true)} />
          <span className="mabi-train-title">{it.title}</span>
          <MilestoneChip item={it} />
        </div>
        <div className="mabi-train-actions">
          <button type="button" className="mabi-act-btn is-icon" title="이정표 수정" onClick={() => { setEditingItemId(it.id); setItemDraft({ title: it.title, difficulty: it.difficulty }); }}>✏️</button>
          {isItemLinkedActive(it, board.activeQuests) ? (
            <span className="mabi-act-btn is-linked">퀘스트 연동됨</span>
          ) : (
            <>
              <button type="button" className="mabi-act-btn is-quest" title="이번 시즌 메인 퀘스트로 등록" onClick={() => handleLaunch(sk, it, 'main')}>⚔️ 메인</button>
              <button type="button" className="mabi-act-btn" title="이번 시즌 사이드 퀘스트로 등록" onClick={() => handleLaunch(sk, it, 'side')}>🌿 사이드</button>
            </>
          )}
        </div>
      </div>
    );
  };

  const renderDetail = sk => {
    if (!sk) return <div className="mabi-detail-panel"><div className="season-empty-box">아직 하위 스킬이 없어요. <b>+ 하위 스킬 추가</b>로 시작해 보세요.</div></div>;
    const tier = rankTier(sk.rankIdx);
    const maxed = isMaxRank(sk);
    const ready = canRankUp(sk);
    const active = sk.items.filter(it => !it.completed);
    const done = sk.items.filter(it => it.completed);
    return (
      <div className={`mabi-detail-panel tier-${tier}`}>
        {editingSkillId === sk.id ? (
          <SubSkillForm className="mabi-skill-edit-form" title="✏️ 하위 스킬 수정" draft={skillDraft} setDraft={setSkillDraft} onSubmit={e => handleSaveSkill(e, sk)}>
            <div className="mabi-form-actions is-split">
              <div>
                <button type="button" className="quest-foot-btn is-danger" onClick={() => handleDeleteSkill(sk)}>🗑️ 삭제</button>
              </div>
              <div>
                <button type="button" className="season-btn-outline" onClick={() => setEditingSkillId(null)}>취소</button>
                <button type="submit" className="season-btn-primary">저장</button>
              </div>
            </div>
          </SubSkillForm>
        ) : (
          <div className="mabi-detail-head">
            <div>
              <div className="mabi-detail-title">
                <span className="mabi-tint-ico">{sk.icon || st.emoji}</span>
                <span>{sk.name}</span>
                <RankPill rankIdx={sk.rankIdx} />
                <span className={`mabi-title-chip tier-${tier}`}>{rankTitle(sk.rankIdx)}</span>
                {!single && <button type="button" className="mabi-act-btn is-icon" title="하위 스킬 수정" aria-label={`${sk.name} 하위 스킬 수정`} onClick={() => openEditSkill(sk)}>✏️</button>}
              </div>
              <div className="mabi-detail-sub">누적 {sk.hours}시간</div>
            </div>
            <button type="button" className={`mabi-rankup-btn ${ready ? 'is-ready' : ''}`} disabled={!ready} onClick={() => handleRankUp(sk)}>
              {maxed ? '마스터 완료 ★' : `랭크 업 → ${rankLabel(sk.rankIdx + 1)}`}
            </button>
          </div>
        )}

        <div>
          <div className="mabi-pts-meta">
            <span className="mabi-pts-right">
              <strong>{skillRawPts(sk)} / {rankReqPts(sk.rankIdx)} pt</strong>
              <ActivitySelect groups={activityGroups} value={sk.activityId || ''} label={`${sk.name} 기록 활동`} onChange={id => handleLinkActivity(sk, id)} />
            </span>
          </div>
          <SkillBar skill={sk} />
        </div>

        <div className="mabi-train-list">
          {active.length === 0
            ? <div className="season-empty-box">진행 중인 이정표가 없어요. 아래에서 새 이정표를 추가해 보세요.</div>
            : active.map(it => renderMilestone(sk, it))}
        </div>

        {done.length > 0 && (
          <div>
            <button type="button" className="mabi-done-toggle" onClick={() => setShowDone(v => !v)}>
              <span>🏆 달성한 이정표 보기 ({done.length})</span>
              <span>{showDone ? '접기 ▲' : '펼치기 ▼'}</span>
            </button>
            {showDone && (
              <div className="mabi-train-list mabi-done-list">
                {done.map(it => (
                  <div key={it.id} className="mabi-train-item is-done">
                    <div className="mabi-train-left">
                      <span className="mabi-check is-checked" aria-hidden="true">✓</span>
                      <span className="mabi-train-title">{it.title}</span>
                      <MilestoneChip item={it} />
                    </div>
                    <button type="button" className="mabi-act-btn" onClick={() => handleCheck(sk, it, false)}>↺ 복구</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <form className="mabi-inline-form" onSubmit={e => handleAddItem(e, sk)}>
          <input type="text" value={newItem.title} onChange={e => setNewItem(d => ({ ...d, title: e.target.value }))} placeholder="+ 새 이정표 추가 (예: 기업 리포트 1편 작성)" required />
          <DifficultySelect label="이정표 난이도" value={newItem.difficulty} onChange={difficulty => setNewItem(d => ({ ...d, difficulty }))} />
          <button type="submit" className="season-btn-outline">+ 추가</button>
        </form>
      </div>
    );
  };

  const renderAllCard = s => {
    const list = skillsOf(s.id);
    const one = isSingleDomain(s, list);
    const focus = focusIds.includes(s.id);
    const rIdx = one ? (list[0]?.rankIdx || 0) : domainRankIdx(list);
    return (
      <button key={s.id} type="button" className={`mabi-all-card tier-${rankTier(rIdx)} ${focus ? 'is-focus' : ''}`} style={{ '--tree-color': s.color }} onClick={() => openStat(s.id)}>
        <div className="mabi-all-card-head">
          <span className="mabi-all-card-name">
            <span className="mabi-tint-ico">{s.emoji}</span>
            <span>{s.name}</span>
            {focus && <span className="mabi-focus-fire" title="이번 시즌 집중 분야">🔥</span>}
          </span>
          <RankPill rankIdx={rIdx} />
        </div>
        <div className="mabi-all-card-meta">누적 {domainHours(list)}시간</div>
        {one ? (
          <div className="mabi-all-card-bar"><SkillBar skill={list[0]} /></div>
        ) : (
          <div className="mabi-mini-subs">
            {list.length === 0 && <span className="mabi-mini-empty">+ 하위 스킬을 추가해 보세요</span>}
            {list.map(sk => (
              <div key={sk.id} className="mabi-mini-row">
                <span className="mabi-mini-name">{sk.name}</span>
                <SkillBar skill={sk} />
                <span className="mabi-mini-rank">{rankLabel(sk.rankIdx)}</span>
              </div>
            ))}
          </div>
        )}
      </button>
    );
  };

  // 카드 개수에 맞춰 빈 칸 없이 채우는 열 수: 1개 1열, 2·4개 2열, 그 외 3열
  const gridCols = n => (n === 1 ? 'is-cols-1' : n === 2 || n === 4 ? 'is-cols-2' : 'is-cols-3');

  let body;
  if (showAddStat) {
    body = (
      <>
        <div className="mabi-main-hdr">
          <div className="mabi-main-title">✨ 새 분야 추가</div>
          <button type="button" className="quest-foot-btn" onClick={() => setShowAddStat(false)}>← 돌아가기</button>
        </div>
        <div className="mabi-main-body">
          <StatForm draft={statDraft} setDraft={setStatDraft} withKind onSubmit={handleAddStat}>
            <div className="mabi-form-actions">
              <button type="button" className="season-btn-outline" onClick={() => setShowAddStat(false)}>취소</button>
              <button type="submit" className="season-btn-primary">+ 분야 만들기</button>
            </div>
            {archivedStats.length > 0 && (
              <div className="mabi-archived">
                <div className="mabi-archived-lbl">보관된 분야 복구</div>
                <div className="mabi-archived-row">
                  {archivedStats.map(s => <button key={s.id} type="button" className="quest-foot-btn" onClick={() => handleRestoreStat(s)}>↺ {s.emoji} {s.name}</button>)}
                </div>
              </div>
            )}
          </StatForm>
        </div>
      </>
    );
  } else if (editingStat) {
    body = (
      <>
        <div className="mabi-main-hdr">
          <div className="mabi-main-title">✏️ {editingStat.emoji} {editingStat.name} 분야 설정</div>
          <button type="button" className="quest-foot-btn" onClick={() => setEditingStatId(null)}>← 돌아가기</button>
        </div>
        <div className="mabi-main-body">
          <StatForm draft={statDraft} setDraft={setStatDraft} onSubmit={handleEditStat}>
            <div className="mabi-form-actions is-split">
              <div>
                <button type="button" className="quest-foot-btn" onClick={() => handleArchiveStat(editingStat)}>📦 보관</button>
                <button type="button" className="quest-foot-btn is-danger" onClick={() => handleDeleteStat(editingStat)}>🗑️ 삭제</button>
              </div>
              <div>
                <button type="button" className="season-btn-outline" onClick={() => setEditingStatId(null)}>취소</button>
                <button type="submit" className="season-btn-primary">저장</button>
              </div>
            </div>
          </StatForm>
        </div>
      </>
    );
  } else if (isAll) {
    const groups = [
      actStats.filter(s => !isSingleDomain(s, skillsOf(s.id))),
      actStats.filter(s => isSingleDomain(s, skillsOf(s.id))),
    ].filter(g => g.length > 0);
    body = (
      <div className="mabi-main-body">
        {groups.length === 0 && <div className="season-empty-box">아직 분야가 없어요. <b>+ 분야 추가</b>로 시작해 보세요.</div>}
        {groups.map((group, idx) => (
          <div key={idx}>
            {idx > 0 && <div className="mabi-all-divider" />}
            <div className={`mabi-all-grid ${gridCols(group.length)}`}>{group.map(renderAllCard)}</div>
          </div>
        ))}
      </div>
    );
  } else {
    const headRank = single ? (selected?.rankIdx || 0) : domainRankIdx(skills);
    const order = actStats.indexOf(st);
    body = (
      <>
        <div className="mabi-main-hdr is-tinted" style={{ '--tree-color': st.color }}>
          <div className="mabi-main-title">
            <span className="mabi-tint-ico">{st.emoji}</span>
            <span>{st.name}</span>
            <RankPill rankIdx={headRank} />
            <span className="mabi-kind-badge">누적 {domainHours(skills)}h</span>
          </div>
          <div className="mabi-hdr-actions">
            <button type="button" className="quest-foot-btn" title="분야 순서를 앞으로" aria-label="분야를 앞으로 이동" disabled={order === 0} onClick={() => handleMoveStat(-1)}>←</button>
            <button type="button" className="quest-foot-btn" title="분야 순서를 뒤로" aria-label="분야를 뒤로 이동" disabled={order === actStats.length - 1} onClick={() => handleMoveStat(1)}>→</button>
            {single && <button type="button" className="quest-foot-btn" onClick={handleConvertMulti}>+ 하위 스킬로 세분화</button>}
            {st.kind === 'multi' && skills.length <= 1 && <button type="button" className="quest-foot-btn" onClick={handleConvertSingle}>단일 스킬로 전환</button>}
            <button type="button" className="quest-foot-btn" onClick={() => openEditStat(st)}>✏️ 분야 설정</button>
          </div>
        </div>
        <div className="mabi-main-body">
          <div className={`mabi-pc-grid ${single ? 'is-single' : ''}`} style={{ '--tree-color': st.color }}>
            {!single && (
              <div className="mabi-skill-list">
                {skills.map(sk => (
                  <button key={sk.id} type="button" className={`mabi-skill-row tier-${rankTier(sk.rankIdx)} ${sk.id === selected?.id ? 'is-selected' : ''}`} onClick={() => selectSkill(sk.id)}>
                    <div className="mabi-skill-ico">{sk.icon || st.emoji}</div>
                    <div className="mabi-skill-row-info">
                      <div className="mabi-skill-row-top">
                        <span className="mabi-skill-name">{sk.name}</span>
                        <RankPill rankIdx={sk.rankIdx} />
                      </div>
                      <SkillBar skill={sk} />
                    </div>
                  </button>
                ))}
                {showAddSub ? (
                  <SubSkillForm className="mabi-detail-panel mabi-sub-form" title="+ 새 하위 스킬 추가" draft={subDraft} setDraft={setSubDraft} onSubmit={handleAddSub}>
                    <ActivitySelect groups={activityGroups} value={subDraft.activityId} label="새 하위 스킬 기록 활동" onChange={activityId => setSubDraft(d => ({ ...d, activityId }))} />
                    <div className="mabi-form-actions">
                      <button type="button" className="quest-foot-btn" onClick={() => setShowAddSub(false)}>취소</button>
                      <button type="submit" className="season-btn-primary">추가</button>
                    </div>
                  </SubSkillForm>
                ) : (
                  <button type="button" className="mabi-side-add" onClick={() => { setSubDraft({ icon: st.emoji || '', name: '', activityId: '' }); setShowAddSub(true); }}>+ 하위 스킬 추가</button>
                )}
              </div>
            )}
            {renderDetail(selected)}
          </div>
        </div>
      </>
    );
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box skill-map-modal" role="dialog" aria-modal="true" aria-label="스킬 도감" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr">
          <span className="modal-ttl">📖 스킬 도감</span>
          <button type="button" className="modal-close" onClick={onClose} aria-label="닫기">✕</button>
        </div>

        {failure && <p role="alert" className="habit-error">{failure}</p>}
        {notice && <p role="status" className="mabi-notice">{notice}</p>}

        <div className="mabi-shell">
          <div className="mabi-top-tabs" role="tablist" aria-label="관심 분야 선택">
            <button type="button" role="tab" aria-selected={showTabs && isAll} className={`mabi-tab-btn ${showTabs && isAll ? 'is-active' : ''}`} onClick={() => openStat('all')}>전체</button>
            {actStats.map(s => {
              const on = showTabs && !isAll && st?.id === s.id;
              return (
                <button key={s.id} type="button" role="tab" aria-selected={on} className={`mabi-tab-btn ${on ? 'is-active' : ''}`} style={{ '--tree-color': s.color }} onClick={() => openStat(s.id)}>
                  <span>{s.emoji} {s.name}</span>
                  {focusIds.includes(s.id) && <span className="mabi-focus-fire" title="이번 시즌 집중 분야">🔥</span>}
                </button>
              );
            })}
            <button type="button" className="mabi-tab-btn is-add" onClick={openAddStat}>+ 분야 추가</button>
          </div>
          <div className="mabi-main">{body}</div>
        </div>
      </div>
    </div>
  );
}
