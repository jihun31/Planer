import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  NODE_H,
  NODE_W,
  STAT_PALETTE,
  activeStatsOf,
  applyStatXp,
  autoLayoutTree,
  computeConstellationLayout,
  computeQuestProgress,
  computeTreeBounds,
  effectiveNodeStatus,
  statInfo,
  wouldCreateCycle,
} from '../../features/season/seasonModel.mjs';
import { ColorSwatchPicker, EmojiPickerGrid, XpStepper } from './EmojiColorPickers';

function star4Path(x, y, r) {
  const ir = r * 0.34;
  return `M ${x} ${y - r} L ${x + ir} ${y - ir} L ${x + r} ${y} L ${x + ir} ${y + ir} L ${x} ${y + r} L ${x - ir} ${y + ir} L ${x - r} ${y} L ${x - ir} ${y - ir} Z`;
}

export default function SkillMapModal({ board, progressCtx, onUpdateBoard, failure, onClose }) {
  const [statId, setStatId] = useState('all');
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedStatId, setSelectedStatId] = useState(null);
  const [editingNode, setEditingNode] = useState(false);
  const [editingStatId, setEditingStatId] = useState(null);
  const [showAddStat, setShowAddStat] = useState(false);
  const [cosmosFocusId, setCosmosFocusId] = useState(null);
  const [pan, setPan] = useState({ x: 60, y: 50 });
  const [zoom, setZoom] = useState(1);

  // 인스펙터 폼 상태
  const [branchTitle, setBranchTitle] = useState('');
  const [connectTargetId, setConnectTargetId] = useState('');
  const [nodeDraft, setNodeDraft] = useState({ title: '', desc: '', rewardXp: 80 });
  const [statDraft, setStatDraft] = useState({ name: '', emoji: '✨', color: STAT_PALETTE[0] });

  // 드래그 상태
  const viewportRef = useRef(null);
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  panRef.current = pan;
  zoomRef.current = zoom;
  const dragRef = useRef(null);
  const [tempLine, setTempLine] = useState('');

  const actStats = useMemo(() => activeStatsOf(board.stats), [board.stats]);
  const archivedStats = useMemo(() => (board.stats || []).filter(s => s.archived), [board.stats]);
  const totalLv = useMemo(() => actStats.reduce((sum, s) => sum + statInfo(s).lv, 0), [actStats]);

  const isAll = statId === 'all';
  const currentStat = useMemo(
    () => (isAll ? null : actStats.find(s => s.id === statId) || actStats[0] || null),
    [isAll, actStats, statId],
  );

  const cosmosScene = useMemo(
    () => (isAll ? computeConstellationLayout(board.stats, board.skillTrees, board.activeQuests, progressCtx) : null),
    [isAll, board.stats, board.skillTrees, board.activeQuests, progressCtx],
  );

  const singleNodes = useMemo(
    () => (currentStat ? (board.skillTrees?.[currentStat.id] || []) : []),
    [currentStat, board.skillTrees],
  );

  const sceneBounds = useMemo(() => {
    if (isAll && cosmosScene) return cosmosScene;
    return computeTreeBounds(singleNodes);
  }, [isAll, cosmosScene, singleNodes]);

  const fitViewport = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const vw = vp.clientWidth || 720;
    const vh = vp.clientHeight || 520;
    const pad = 42;
    const sw = Math.max(240, sceneBounds.maxX - sceneBounds.minX);
    const sh = Math.max(200, sceneBounds.maxY - sceneBounds.minY);
    const nextZoom = Math.min(1.08, Math.max(0.32, Math.min((vw - pad * 2) / sw, (vh - pad * 2) / sh)));
    const nextX = Math.round((vw - sw * nextZoom) / 2 - sceneBounds.minX * nextZoom);
    const nextY = Math.round((vh - sh * nextZoom) / 2 - sceneBounds.minY * nextZoom);
    setZoom(Number(nextZoom.toFixed(3)));
    setPan({ x: nextX, y: nextY });
  }, [sceneBounds]);

  useEffect(() => {
    const id = requestAnimationFrame(fitViewport);
    return () => cancelAnimationFrame(id);
  }, [statId, fitViewport]);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selectedContext = useMemo(() => {
    const sid = selectedStatId || currentStat?.id || actStats[0]?.id;
    if (!sid) return null;
    const st = board.stats.find(s => s.id === sid);
    const nodes = board.skillTrees?.[sid] || [];
    const node = nodes.find(n => n.id === selectedNodeId) || nodes[0] || null;
    if (!st || !node) return null;
    const status = effectiveNodeStatus(node, nodes);
    const linked = node.questId && board.activeQuests.find(q => q.id === node.questId);
    const prog = linked ? computeQuestProgress(linked, progressCtx) : null;
    return { stat: st, node, nodes, status, prog };
  }, [selectedStatId, selectedNodeId, currentStat, actStats, board, progressCtx]);

  // 휠 줌(커서 기준)
  const handleWheel = e => {
    e.preventDefault();
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.min(1.8, Math.max(0.28, Number((zoomRef.current * factor).toFixed(3))));
    const ratio = nextZoom / zoomRef.current;
    setZoom(nextZoom);
    setPan({
      x: Math.round(cx - (cx - panRef.current.x) * ratio),
      y: Math.round(cy - (cy - panRef.current.y) * ratio),
    });
  };

  // 포인터 드래그(팬 / 노드 이동 / 가지 연결)
  const handleViewportPointerDown = e => {
    if (e.target.closest('.map-controls') || e.target.closest('.radial-sector-lbl')) return;
    const handleEl = e.target.closest('[data-connect-from]');
    if (handleEl && currentStat) {
      e.stopPropagation();
      const fromId = handleEl.dataset.connectFrom;
      const fromNode = singleNodes.find(n => n.id === fromId);
      if (!fromNode) return;
      dragRef.current = { type: 'connect', fromId, sx: (fromNode.x || 0) + NODE_W, sy: (fromNode.y || 0) + NODE_H / 2 };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }
    const nodeEl = e.target.closest('[data-single-node]');
    if (nodeEl && currentStat) {
      e.stopPropagation();
      const nid = nodeEl.dataset.singleNode;
      const node = singleNodes.find(n => n.id === nid);
      if (!node) return;
      setSelectedNodeId(nid);
      setSelectedStatId(currentStat.id);
      setEditingNode(false);
      setEditingStatId(null);
      setShowAddStat(false);
      dragRef.current = { type: 'node', statId: currentStat.id, nodeId: nid, startClientX: e.clientX, startClientY: e.clientY, origX: node.x || 0, origY: node.y || 0, moved: false };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }
    dragRef.current = { type: 'pan', startClientX: e.clientX, startClientY: e.clientY, origX: panRef.current.x, origY: panRef.current.y };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleViewportPointerMove = e => {
    const d = dragRef.current;
    if (!d) return;
    if (d.type === 'pan') {
      setPan({ x: Math.round(d.origX + (e.clientX - d.startClientX)), y: Math.round(d.origY + (e.clientY - d.startClientY)) });
      return;
    }
    if (d.type === 'node') {
      const dx = (e.clientX - d.startClientX) / zoomRef.current;
      const dy = (e.clientY - d.startClientY) / zoomRef.current;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
      d.nextX = Math.round(d.origX + dx);
      d.nextY = Math.round(d.origY + dy);
      const el = viewportRef.current?.querySelector(`[data-single-node="${d.nodeId}"]`);
      if (el) { el.style.left = `${d.nextX}px`; el.style.top = `${d.nextY}px`; }
      return;
    }
    if (d.type === 'connect') {
      const rect = viewportRef.current.getBoundingClientRect();
      const tx = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
      const ty = (e.clientY - rect.top - panRef.current.y) / zoomRef.current;
      const mx = (d.sx + tx) / 2;
      setTempLine(`M ${d.sx} ${d.sy} C ${mx} ${d.sy}, ${mx} ${ty}, ${tx} ${ty}`);
    }
  };

  const handleViewportPointerUp = e => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (d.type === 'node' && d.moved && Number.isFinite(d.nextX)) {
      onUpdateBoard(prev => ({
        ...prev,
        skillTrees: {
          ...prev.skillTrees,
          [d.statId]: (prev.skillTrees[d.statId] || []).map(n => (n.id === d.nodeId ? { ...n, x: d.nextX, y: d.nextY } : n)),
        },
      }));
    }
    if (d.type === 'connect') {
      setTempLine('');
      const targetEl = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-single-node]');
      const toId = targetEl?.dataset.singleNode;
      if (toId && toId !== d.fromId && currentStat) {
        linkNodes(currentStat.id, d.fromId, toId);
      }
    }
  };

  const linkNodes = (sid, fromId, toId) => {
    const nodes = board.skillTrees?.[sid] || [];
    if (wouldCreateCycle(nodes, fromId, toId)) return;
    onUpdateBoard(prev => ({
      ...prev,
      skillTrees: {
        ...prev.skillTrees,
        [sid]: (prev.skillTrees[sid] || []).map(n => {
          if (n.id !== toId) return n;
          const parents = Array.isArray(n.parents) ? n.parents : [];
          if (parents.includes(fromId)) return n;
          return { ...n, parents: [...parents, fromId] };
        }),
      },
    }));
  };

  const unlinkNodes = (sid, parentId, childId) => {
    onUpdateBoard(prev => ({
      ...prev,
      skillTrees: {
        ...prev.skillTrees,
        [sid]: (prev.skillTrees[sid] || []).map(n => (n.id === childId ? { ...n, parents: (n.parents || []).filter(id => id !== parentId) } : n)),
      },
    }));
  };

  const promoteNodeToQuest = (st, node, tier) => {
    if (node.questId && board.activeQuests.some(q => q.id === node.questId)) return;
    const qid = `q-${Date.now()}`;
    const newQuest = {
      id: qid,
      tier,
      statId: st.id,
      title: node.title,
      emoji: st.emoji,
      color: st.color,
      mode: 'check',
      rewardXp: node.rewardXp ?? 80,
      dueDate: board.season?.endDate || '',
      subquests: [{ id: `sq-${Date.now()}-1`, title: '첫 단계 시작하기', done: false }],
      skillNodeId: node.id,
    };
    onUpdateBoard(prev => ({
      ...prev,
      activeQuests: [...prev.activeQuests, newQuest],
      skillTrees: {
        ...prev.skillTrees,
        [st.id]: (prev.skillTrees[st.id] || []).map(n => (n.id === node.id ? { ...n, status: 'active', questId: qid } : n)),
      },
    }));
  };

  const toggleNodeDone = (st, node) => {
    const nextDone = node.status !== 'done';
    const reward = node.rewardXp ?? 80;
    onUpdateBoard(prev => {
      const { stats } = applyStatXp(prev.stats, st.id, nextDone ? reward : -reward);
      return {
        ...prev,
        stats,
        skillTrees: {
          ...prev.skillTrees,
          [st.id]: (prev.skillTrees[st.id] || []).map(n => (n.id === node.id ? { ...n, status: nextDone ? 'done' : 'ready' } : n)),
        },
      };
    });
  };

  const handleAddBranch = e => {
    e.preventDefault();
    if (!selectedContext || !branchTitle.trim()) return;
    const { stat: st, node: parent } = selectedContext;
    const newId = `st-${Date.now()}`;
    const created = {
      id: newId,
      x: (parent.x || 40) + 240,
      y: parent.y || 120,
      parents: [parent.id],
      title: branchTitle.trim(),
      desc: '',
      status: 'ready',
      rewardXp: 80,
    };
    onUpdateBoard(prev => {
      const list = [...(prev.skillTrees[st.id] || []), created];
      return {
        ...prev,
        skillTrees: { ...prev.skillTrees, [st.id]: autoLayoutTree(list) },
      };
    });
    setBranchTitle('');
    setSelectedNodeId(newId);
    setSelectedStatId(st.id);
  };

  const handleDeleteNode = (st, node) => {
    onUpdateBoard(prev => {
      const filtered = (prev.skillTrees[st.id] || [])
        .filter(n => n.id !== node.id)
        .map(n => ({ ...n, parents: (n.parents || []).filter(pid => pid !== node.id) }));
      return { ...prev, skillTrees: { ...prev.skillTrees, [st.id]: filtered } };
    });
    setSelectedNodeId(null);
  };

  const handleSaveNodeEdit = e => {
    e.preventDefault();
    if (!selectedContext || !nodeDraft.title.trim()) return;
    const { stat: st, node } = selectedContext;
    onUpdateBoard(prev => ({
      ...prev,
      skillTrees: {
        ...prev.skillTrees,
        [st.id]: (prev.skillTrees[st.id] || []).map(n => (n.id === node.id
          ? { ...n, title: nodeDraft.title.trim(), desc: nodeDraft.desc.trim(), rewardXp: nodeDraft.rewardXp }
          : n)),
      },
    }));
    setEditingNode(false);
  };

  const handleSaveStat = e => {
    e.preventDefault();
    if (!statDraft.name.trim()) return;
    if (editingStatId) {
      onUpdateBoard(prev => ({
        ...prev,
        stats: prev.stats.map(s => (s.id === editingStatId
          ? { ...s, name: statDraft.name.trim(), emoji: statDraft.emoji.trim() || '✨', color: statDraft.color }
          : s)),
        activeQuests: prev.activeQuests.map(q => (q.statId === editingStatId
          ? { ...q, emoji: statDraft.emoji.trim() || '✨', color: statDraft.color }
          : q)),
      }));
      setEditingStatId(null);
      return;
    }
    const newStatId = `stat-${Date.now()}`;
    const newStat = {
      id: newStatId,
      name: statDraft.name.trim(),
      emoji: statDraft.emoji.trim() || '✨',
      color: statDraft.color || STAT_PALETTE[board.stats.length % STAT_PALETTE.length],
      xp: 0,
      seasonXp: 0,
      archived: false,
    };
    const rootNode = {
      id: `st-${newStatId}-1`,
      x: 40,
      y: 120,
      parents: [],
      title: `${newStat.name} 첫 단계`,
      desc: `${newStat.name} 분야의 시작 노드`,
      status: 'ready',
      rewardXp: 80,
    };
    onUpdateBoard(prev => ({
      ...prev,
      stats: [...prev.stats, newStat],
      skillTrees: { ...prev.skillTrees, [newStatId]: [rootNode] },
    }));
    setShowAddStat(false);
    setStatId(newStatId);
    setSelectedStatId(newStatId);
    setSelectedNodeId(rootNode.id);
  };

  const handleArchiveStat = sid => {
    onUpdateBoard(prev => ({
      ...prev,
      stats: prev.stats.map(s => (s.id === sid ? { ...s, archived: true } : s)),
    }));
    setStatId('all');
    setEditingStatId(null);
  };

  const handleRestoreStat = sid => {
    onUpdateBoard(prev => ({
      ...prev,
      stats: prev.stats.map(s => (s.id === sid ? { ...s, archived: false } : s)),
    }));
  };

  // 별자리 밤하늘 잔별 계산 (메모이즈)
  const skyBackdrop = useMemo(() => {
    if (!isAll || !cosmosScene) return null;
    const midX = Math.round((cosmosScene.minX + cosmosScene.maxX) / 2);
    const midY = Math.round((cosmosScene.minY + cosmosScene.maxY) / 2);
    const wSpan = Math.max(820, cosmosScene.maxX - cosmosScene.minX + 260);
    const hSpan = Math.max(540, cosmosScene.maxY - cosmosScene.minY + 240);
    const colors = ['#ffffff', '#e0f2fe', '#fef3c7', '#ddd6fe', '#bfdbfe'];
    const stars = Array.from({ length: 110 }, (_, i) => ({
      sx: Math.round(cosmosScene.minX - 130 + ((i * 173 + 41) % wSpan)),
      sy: Math.round(cosmosScene.minY - 120 + ((i * 107 + 23) % hSpan)),
      col: colors[i % colors.length],
      twCls: i % 7 === 0 ? 'bg-twinkle-1' : i % 11 === 0 ? 'bg-twinkle-2' : i % 13 === 0 ? 'bg-twinkle-3' : '',
      isDiamond: i % 23 === 0,
      sr: i % 5 === 0 ? 1.25 : i % 3 === 0 ? 0.9 : 0.6,
      op: (0.1 + (i % 5) * 0.06).toFixed(2),
    }));
    return { midX, midY, wSpan, hSpan, stars };
  }, [isAll, cosmosScene]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box skill-map-modal" role="dialog" aria-modal="true" aria-label="성장 스탯 및 스킬 트리 맵" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr">
          <span className="modal-ttl">🌳 성장 스탯 &amp; 스킬 트리 맵</span>
          <button type="button" className="modal-close" onClick={onClose} aria-label="닫기">✕</button>
        </div>

        {failure && <p role="alert" className="habit-error">{failure}</p>}

        <div className="map-stat-bar">
          <button
            type="button"
            className={`map-stat-btn ${isAll ? 'is-active' : ''}`}
            onClick={() => { setStatId('all'); setShowAddStat(false); setEditingStatId(null); }}
          >
            <div className="map-stat-btn-top"><span>🌐 전체</span><span style={{ color: 'var(--primary)' }}>Lv.{totalLv}</span></div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{actStats.length}개 별자리</div>
          </button>

          {actStats.map(st => {
            const si = statInfo(st);
            const active = !isAll && currentStat?.id === st.id;
            return (
              <button
                key={st.id}
                type="button"
                className={`map-stat-btn ${active ? 'is-active' : ''}`}
                style={{ borderColor: active ? st.color : undefined }}
                onClick={() => {
                  setStatId(st.id);
                  setSelectedStatId(st.id);
                  setSelectedNodeId((board.skillTrees?.[st.id] || [])[0]?.id || null);
                  setShowAddStat(false);
                  setEditingStatId(null);
                  setEditingNode(false);
                }}
              >
                <div className="map-stat-btn-top">
                  <span>{st.emoji} {st.name}</span>
                  <span style={{ color: st.color }}>Lv.{si.lv}</span>
                </div>
                <div className="quest-bar-track" style={{ height: 4 }}>
                  <div className="quest-bar-fill" style={{ width: `${si.pct}%`, background: st.color }} />
                </div>
              </button>
            );
          })}

          <button
            type="button"
            className={`map-stat-btn ${showAddStat ? 'is-active' : ''}`}
            style={{ minWidth: 96, justifyContent: 'center', alignItems: 'center' }}
            onClick={() => {
              setShowAddStat(true);
              setEditingStatId(null);
              setStatDraft({ name: '', emoji: '✨', color: STAT_PALETTE[board.stats.length % STAT_PALETTE.length] });
            }}
          >
            <strong style={{ fontSize: '0.8rem', color: 'var(--primary-dark)' }}>+ 분야{archivedStats.length ? ` (${archivedStats.length})` : ''}</strong>
          </button>
        </div>

        <div className="map-workspace">
          <div
            ref={viewportRef}
            className={`map-viewport ${isAll ? 'theme-constellation' : ''} ${cosmosFocusId ? 'has-cosmos-focus' : ''}`}
            onWheel={handleWheel}
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={handleViewportPointerUp}
          >
            <div className="map-legend">
              <span>{isAll ? '✦ 달성' : '● 달성'}</span>
              <span>◎ 진행</span>
              <span>◌ 가능</span>
              <span style={{ opacity: 0.65 }}>• 잠김</span>
            </div>
            <div className="map-controls">
              <button type="button" onClick={() => setZoom(z => Math.max(0.28, Number((z * 0.85).toFixed(3))))} title="축소">−</button>
              <button type="button" onClick={() => setZoom(1)} title="100%">{Math.round(zoom * 100)}%</button>
              <button type="button" onClick={() => setZoom(z => Math.min(1.8, Number((z * 1.15).toFixed(3))))} title="확대">+</button>
              <button type="button" onClick={fitViewport} title="화면에 맞춤">⊡</button>
              {!isAll && currentStat && (
                <button
                  type="button"
                  title="자동 정렬"
                  onClick={() => onUpdateBoard(prev => ({
                    ...prev,
                    skillTrees: { ...prev.skillTrees, [currentStat.id]: autoLayoutTree(prev.skillTrees[currentStat.id] || []) },
                  }))}
                >
                  ✨
                </button>
              )}
            </div>

            <div className="map-stage" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
              {isAll && cosmosScene && skyBackdrop ? (
                <svg className="map-edges" style={{ pointerEvents: 'auto' }}>
                  <defs>
                    <filter id="starGlow" x="-80%" y="-80%" width="260%" height="260%">
                      <feGaussianBlur stdDeviation="3.4" result="blur" />
                      <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                    </filter>
                    <radialGradient id="milkyWay" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#818cf8" stopOpacity="0.07" />
                      <stop offset="45%" stopColor="#a855f7" stopOpacity="0.035" />
                      <stop offset="100%" stopColor="#02040a" stopOpacity="0" />
                    </radialGradient>
                    <radialGradient id="nebulaCyan" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.05" />
                      <stop offset="60%" stopColor="#6366f1" stopOpacity="0.02" />
                      <stop offset="100%" stopColor="#02040a" stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id="shootGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                      <stop offset="100%" stopColor="#e0f2fe" stopOpacity="0.95" />
                    </linearGradient>
                  </defs>

                  <ellipse cx={skyBackdrop.midX - 110} cy={skyBackdrop.midY - 30} rx={Math.round(skyBackdrop.wSpan * 0.48)} ry={Math.round(skyBackdrop.hSpan * 0.24)}
                    transform={`rotate(-16 ${skyBackdrop.midX} ${skyBackdrop.midY})`} fill="url(#milkyWay)" pointerEvents="none" />
                  <ellipse cx={skyBackdrop.midX + 150} cy={skyBackdrop.midY + 60} rx={Math.round(skyBackdrop.wSpan * 0.32)} ry={Math.round(skyBackdrop.hSpan * 0.26)}
                    fill="url(#nebulaCyan)" pointerEvents="none" />
                  <circle cx={skyBackdrop.midX} cy={skyBackdrop.midY} r={Math.round(Math.min(skyBackdrop.wSpan, skyBackdrop.hSpan) * 0.44)}
                    fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="1" strokeDasharray="3 6" pointerEvents="none" />
                  <circle cx={skyBackdrop.midX} cy={skyBackdrop.midY} r={Math.round(Math.min(skyBackdrop.wSpan, skyBackdrop.hSpan) * 0.28)}
                    fill="none" stroke="rgba(148,163,184,0.06)" strokeWidth="1" pointerEvents="none" />
                  {skyBackdrop.stars.map((s, idx) => (
                    s.isDiamond
                      ? <path key={idx} d={star4Path(s.sx, s.sy, 3)} fill={s.col} opacity="0.35" className={s.twCls} pointerEvents="none" />
                      : <circle key={idx} cx={s.sx} cy={s.sy} r={s.sr} fill={s.col} opacity={s.op} className={s.twCls} pointerEvents="none" />
                  ))}
                  <g className="shooting-star" pointerEvents="none">
                    <line x1={cosmosScene.minX + 60} y1={cosmosScene.minY + 30} x2={cosmosScene.minX + 118} y2={cosmosScene.minY + 58}
                      stroke="url(#shootGrad)" strokeWidth="1.6" strokeLinecap="round" />
                    <circle cx={cosmosScene.minX + 118} cy={cosmosScene.minY + 58} r="1.8" fill="#ffffff" />
                  </g>

                  {cosmosScene.constellations.map(con => {
                    const st = con.stat;
                    const si = statInfo(st);
                    const myEdges = cosmosScene.edges.filter(e => e.stat.id === st.id);
                    const myItems = cosmosScene.items.filter(it => it.stat.id === st.id);
                    return (
                      <g
                        key={st.id}
                        className={`cosmos-group ${cosmosFocusId === st.id ? 'is-cosmos-focus' : ''}`}
                        onMouseEnter={() => setCosmosFocusId(st.id)}
                        onMouseLeave={() => setCosmosFocusId(null)}
                      >
                        {myEdges.map((e, idx) => {
                          const lit = e.status === 'done' || e.status === 'active';
                          return (
                            <line
                              key={idx}
                              x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2}
                              stroke={lit ? st.color : '#64748b'}
                              strokeWidth={lit ? 1.9 : 1.1}
                              opacity={lit ? 0.85 : 0.32}
                              strokeDasharray={e.status === 'active' ? '4 4' : undefined}
                            />
                          );
                        })}
                        {myItems.map(({ node, x, y, status, prog }) => {
                          const sel = selectedContext?.node.id === node.id;
                          const c = st.color;
                          const isDone = status === 'done', isAct = status === 'active', isLock = status === 'locked';
                          const shortTitle = node.title.length > 11 ? `${node.title.slice(0, 10)}…` : node.title;
                          const arcR = 12, circ = 2 * Math.PI * arcR, offset = circ * (1 - (prog ? prog.pct : 40) / 100);
                          return (
                            <g
                              key={node.id}
                              className={`radial-node-g ${sel ? 'is-selected' : ''}`}
                              onClick={e => {
                                e.stopPropagation();
                                setSelectedNodeId(node.id);
                                setSelectedStatId(st.id);
                                setEditingNode(false);
                                setEditingStatId(null);
                                setShowAddStat(false);
                              }}
                            >
                              {sel && <circle cx={x} cy={y} r="18" fill={c} opacity="0.26" />}
                              {isDone && (
                                <>
                                  <circle cx={x} cy={y} r="13" fill={c} opacity="0.22" />
                                  <path d={star4Path(x, y, 10.5)} fill="#ffffff" stroke={c} strokeWidth="1.3" filter="url(#starGlow)" />
                                </>
                              )}
                              {isAct && (
                                <>
                                  <circle cx={x} cy={y} r={arcR} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="2" />
                                  <circle className="radial-pulse" cx={x} cy={y} r={arcR} fill="none" stroke={c} strokeWidth="2.2"
                                    strokeLinecap="round" strokeDasharray={circ.toFixed(1)} strokeDashoffset={offset.toFixed(1)}
                                    transform={`rotate(-90 ${x} ${y})`} filter="url(#starGlow)" />
                                  <circle cx={x} cy={y} r="4.8" fill={c} filter="url(#starGlow)" />
                                </>
                              )}
                              {isLock && <circle cx={x} cy={y} r="3.4" fill="#475569" />}
                              {status === 'ready' && <circle cx={x} cy={y} r="6" fill="#090e1f" stroke={c} strokeWidth="1.7" strokeDasharray="2.5 2" />}
                              <text x={x} y={y + 23} textAnchor="middle" className="cosmos-star-lbl">{shortTitle}</text>
                            </g>
                          );
                        })}
                        <text
                          x={con.lx} y={con.ly} textAnchor="middle" className="radial-sector-lbl" fill={st.color}
                          onClick={e => { e.stopPropagation(); setStatId(st.id); setSelectedStatId(st.id); }}
                        >
                          {st.emoji} {st.name} · Lv.{si.lv}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              ) : currentStat ? (
                <>
                  <svg className="map-edges">
                    {singleNodes.flatMap(node => (node.parents || []).map(pid => {
                      const p = singleNodes.find(n => n.id === pid);
                      if (!p) return null;
                      const x1 = (p.x || 0) + NODE_W, y1 = (p.y || 0) + NODE_H / 2;
                      const x2 = (node.x || 0), y2 = (node.y || 0) + NODE_H / 2;
                      const mx = (x1 + x2) / 2;
                      const status = effectiveNodeStatus(node, singleNodes);
                      return (
                        <path
                          key={`${pid}-${node.id}`}
                          className={`edge-path is-${status}`}
                          style={{ '--tree-color': currentStat.color }}
                          d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                        />
                      );
                    }))}
                    {tempLine && <path fill="none" stroke={currentStat.color} strokeWidth="2.5" strokeDasharray="5 4" d={tempLine} />}
                  </svg>
                  {singleNodes.map(node => {
                    const status = effectiveNodeStatus(node, singleNodes);
                    const linked = node.questId && board.activeQuests.find(q => q.id === node.questId);
                    const prog = linked ? computeQuestProgress(linked, progressCtx) : null;
                    const statusText = status === 'done' ? '✓ 달성'
                      : status === 'active' ? `⚔️ 진행 중 ${prog ? `${prog.pct}%` : ''}`
                        : status === 'ready' ? '🔓 도전 가능' : '🔒 잠김';
                    const statusColor = status === 'done' ? '#059669'
                      : status === 'active' ? currentStat.color
                        : status === 'ready' ? '#b45309' : '#64748b';
                    return (
                      <div
                        key={node.id}
                        className={`map-node is-${status} ${selectedContext?.node.id === node.id ? 'is-selected' : ''}`}
                        style={{ left: node.x || 0, top: node.y || 0, '--tree-color': currentStat.color }}
                        data-single-node={node.id}
                      >
                        <div className="map-node-status" style={{ color: statusColor }}>{statusText}</div>
                        <div className="map-node-title">{node.title}</div>
                        {prog && (
                          <div className="quest-bar-track" style={{ height: 5, marginTop: 'auto' }}>
                            <div className="quest-bar-fill" style={{ width: `${prog.pct}%`, background: currentStat.color }} />
                          </div>
                        )}
                        <span className="map-connect-handle" data-connect-from={node.id} title="끌어서 다른 노드와 연결" />
                      </div>
                    );
                  })}
                </>
              ) : (
                <div style={{ padding: 40, color: 'var(--text-muted)' }}>우측 상단 <b>+ 분야</b>로 첫 분야를 만들어보세요.</div>
              )}
            </div>
          </div>

          <aside className="map-inspector">
            {showAddStat || editingStatId ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.92rem' }}>{editingStatId ? '✏️ 분야(스탯) 편집' : '✨ 새 분야(스탯) 추가'}</strong>
                  <button type="button" className="quest-foot-btn" onClick={() => { setShowAddStat(false); setEditingStatId(null); }}>닫기</button>
                </div>
                <form onSubmit={handleSaveStat} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <label className="season-field">
                    분야 이름
                    <input value={statDraft.name} onChange={e => setStatDraft(d => ({ ...d, name: e.target.value }))} placeholder="예: 투자, 개발, 기타" required />
                  </label>
                  <div className="season-field">
                    <span>이모지</span>
                    <input value={statDraft.emoji} maxLength={4} style={{ width: 64, textAlign: 'center', fontSize: '1.05rem' }}
                      onChange={e => setStatDraft(d => ({ ...d, emoji: e.target.value }))} />
                    <EmojiPickerGrid value={statDraft.emoji} onChange={emoji => setStatDraft(d => ({ ...d, emoji }))} />
                  </div>
                  <div className="season-field">
                    <span>색상</span>
                    <ColorSwatchPicker value={statDraft.color} onChange={color => setStatDraft(d => ({ ...d, color }))} />
                  </div>
                  <button type="submit" className="season-btn-primary" style={{ justifyContent: 'center' }}>
                    {editingStatId ? '저장' : '+ 분야 추가하기'}
                  </button>
                  {editingStatId && actStats.length > 1 && (
                    <button type="button" className="quest-foot-btn is-danger" onClick={() => handleArchiveStat(editingStatId)}>
                      📦 이 분야 보관함으로 숨기기
                    </button>
                  )}
                </form>
                {showAddStat && archivedStats.length > 0 && (
                  <div style={{ marginTop: 8, paddingTop: 10, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)' }}>📦 보관된 분야 ({archivedStats.length})</span>
                    {archivedStats.map(as => (
                      <div key={as.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem', background: 'var(--bg)', padding: '6px 9px', borderRadius: 7 }}>
                        <span>{as.emoji} {as.name}</span>
                        <button type="button" className="quest-foot-btn" onClick={() => handleRestoreStat(as.id)}>복구</button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : selectedContext ? (() => {
              const { stat: st, node, nodes, status } = selectedContext;
              const parents = (node.parents || []).map(pid => nodes.find(n => n.id === pid)).filter(Boolean);
              const connectable = nodes.filter(n => n.id !== node.id && !(node.parents || []).includes(n.id) && !wouldCreateCycle(nodes, n.id, node.id));
              return (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: st.color }}>{st.emoji} {st.name}</span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="quest-foot-btn"
                        title="분야 편집"
                        onClick={() => {
                          setEditingStatId(st.id);
                          setStatDraft({ name: st.name, emoji: st.emoji, color: st.color });
                        }}
                      >
                        🎨
                      </button>
                      <button
                        type="button"
                        className="quest-foot-btn"
                        title="노드 수정"
                        onClick={() => {
                          setEditingNode(v => !v);
                          setNodeDraft({ title: node.title, desc: node.desc || '', rewardXp: node.rewardXp ?? 80 });
                        }}
                      >
                        ✏️
                      </button>
                      {nodes.length > 1 && (
                        <button type="button" className="quest-foot-btn is-danger" title="노드 삭제" onClick={() => handleDeleteNode(st, node)}>🗑️</button>
                      )}
                    </div>
                  </div>

                  {editingNode ? (
                    <form onSubmit={handleSaveNodeEdit} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                      <label className="season-field">
                        단계 이름
                        <input value={nodeDraft.title} onChange={e => setNodeDraft(d => ({ ...d, title: e.target.value }))} required />
                      </label>
                      <label className="season-field">
                        설명
                        <textarea rows={2} value={nodeDraft.desc} onChange={e => setNodeDraft(d => ({ ...d, desc: e.target.value }))} />
                      </label>
                      <div className="season-field">
                        <span>완료 보상 경험치</span>
                        <XpStepper value={nodeDraft.rewardXp} onChange={rewardXp => setNodeDraft(d => ({ ...d, rewardXp }))} />
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="submit" className="season-btn-primary" style={{ flex: 1, justifyContent: 'center' }}>저장</button>
                        <button type="button" className="quest-foot-btn" onClick={() => setEditingNode(false)}>취소</button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div>
                        <strong style={{ fontSize: '1rem', display: 'block' }}>{node.title}</strong>
                        {node.desc && <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>{node.desc}</p>}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.79rem', background: 'var(--bg)', padding: '8px 10px', borderRadius: 8 }}>
                        <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>완료 보상</span>
                        <XpStepper
                          value={node.rewardXp ?? 80}
                          onChange={rewardXp => onUpdateBoard(prev => ({
                            ...prev,
                            skillTrees: {
                              ...prev.skillTrees,
                              [st.id]: (prev.skillTrees[st.id] || []).map(n => (n.id === node.id ? { ...n, rewardXp } : n)),
                            },
                          }))}
                        />
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {status !== 'active' && status !== 'done' && (
                          <>
                            <button type="button" className="season-btn-primary" style={{ justifyContent: 'center' }} onClick={() => promoteNodeToQuest(st, node, 'main')}>
                              ⚔️ 메인 퀘스트로 등록
                            </button>
                            <button type="button" className="season-btn-outline" style={{ justifyContent: 'center' }} onClick={() => promoteNodeToQuest(st, node, 'side')}>
                              🌿 사이드 퀘스트로 등록
                            </button>
                          </>
                        )}
                        <button type="button" className="quest-foot-btn" onClick={() => toggleNodeDone(st, node)}>
                          {status === 'done' ? '↺ 달성 표시 취소' : '✓ 이미 달성한 노드로 표시'}
                        </button>
                      </div>

                      {/* 선행 연결 관리 */}
                      <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)' }}>🔗 선행 노드 연결</span>
                        {parents.length > 0 && (
                          <div className="link-chip-row">
                            {parents.map(p => (
                              <span key={p.id} className="link-chip">
                                {p.title}
                                <button type="button" onClick={() => unlinkNodes(st.id, p.id, node.id)} title="연결 끊기">✕</button>
                              </span>
                            ))}
                          </div>
                        )}
                        {connectable.length > 0 && (
                          <div style={{ display: 'flex', gap: 5 }}>
                            <select value={connectTargetId} onChange={e => setConnectTargetId(e.target.value)}
                              style={{ flex: 1, minWidth: 0, border: '1px solid var(--border)', borderRadius: 7, padding: '5px 7px', fontSize: '0.78rem' }}>
                              <option value="">기존 노드 선택…</option>
                              {connectable.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                            </select>
                            <button type="button" className="quest-foot-btn" disabled={!connectTargetId}
                              onClick={() => { linkNodes(st.id, connectTargetId, node.id); setConnectTargetId(''); }}>연결</button>
                          </div>
                        )}
                      </div>

                      {/* 새 가지 뻗기 */}
                      <form onSubmit={handleAddBranch} style={{ paddingTop: 10, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)' }}>🌱 이 노드에서 새 가지 뻗기</span>
                        <input
                          value={branchTitle}
                          onChange={e => setBranchTitle(e.target.value)}
                          placeholder="다음 단계 이름 입력…"
                          style={{ border: '1px solid var(--border)', borderRadius: 7, padding: '6px 9px', fontSize: '0.82rem' }}
                        />
                        <button type="submit" className="quest-foot-btn" disabled={!branchTitle.trim()}>+ 가지 추가 (자동 정렬)</button>
                      </form>
                    </>
                  )}
                </>
              );
            })() : (
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>왼쪽 별자리나 노드를 눌러 상세 정보를 확인하세요.</p>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
