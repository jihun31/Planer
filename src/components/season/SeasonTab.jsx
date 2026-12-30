import { useEffect, useMemo, useRef, useState } from 'react';
import { todayStr } from '../../features/habits/habitService';
import { duration } from '../../features/learning/learningStats.mjs';
import { seasonEdit } from '../../features/season/seasonEdits.mjs';
import {
  SUBQUEST_XP,
  activeStatsOf,
  computeQuestProgress,
  questDaysLeft,
  seasonNo,
  seasonRecord,
  seasonTimeMetrics,
  syncStatRecords,
} from '../../features/season/seasonModel.mjs';
import CloseSeasonModal from './CloseSeasonModal';
import CompletedQuests from './CompletedQuests';
import FirstSeasonForm from './FirstSeasonForm';
import QuestFormModal from './QuestFormModal';
import SeasonCompass from './SeasonCompass';
import SeasonReportModal from './SeasonReportModal';
import SeasonSettingsModal from './SeasonSettingsModal';
import SeasonVault from './SeasonVault';
import SkillMapModal from './SkillMapModal';
import { useStatActivityGroups } from './StatActivitySelect';
import '../../styles/season.css';

const SYNC_FAILED = '기록한 시간을 시즌 목표에 반영하지 못했어요.';

function DDayBadge({ days, cleared }) {
  if (cleared) return <span className="quest-d-badge d-clear">✓ CLEAR</span>;
  if (days === null || days === undefined) return null;
  if (days < 0) return <span className="quest-d-badge d-urgent">D+{Math.abs(days)}</span>;
  if (days === 0) return <span className="quest-d-badge d-urgent">D-Day</span>;
  if (days <= 7) return <span className="quest-d-badge d-urgent">D-{days}</span>;
  if (days <= 20) return <span className="quest-d-badge d-soon">D-{days}</span>;
  return <span className="quest-d-badge d-future">D-{days}</span>;
}

export default function SeasonTab(props) {
  const { ready, error } = props.seasonBoard;
  if (!ready) return <p role="status" className="view-loading">시즌 목표를 불러오는 중…</p>;
  // 연결 오류는 저절로 다시 이어진다. 그동안 쓰던 입력이 사라지지 않게 화면을 지우지 않고 가려 둔다.
  return (
    <>
      {error && <p role="alert" className="today-block-empty">시즌 목표를 불러오지 못했어요. 연결을 확인해 주세요.</p>}
      <div hidden={Boolean(error)}><SeasonView {...props} /></div>
    </>
  );
}

function SeasonView({
  uid,
  seasonBoard,
  learning,
  mediaItems = [],
  tasksData,
  onReportOpen,
  onQuestActivity,
}) {
  const { board, updateBoard, loadHistory } = seasonBoard;
  const today = todayStr();

  const [expandedMain, setExpandedMain] = useState({});
  const [expandedSide, setExpandedSide] = useState({});
  const [subInputs, setSubInputs] = useState({});

  // 모달 상태
  const [mapOpen, setMapOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  // 마무리·설정 창은 연 때의 시즌 번호를 기억한다. 그 사이 다른 기기에서 다음 시즌으로 넘어가면 닫혀서, 새 시즌을 끝내거나 옛 설정으로 덮지 않는다.
  const [closing, setClosing] = useState(null); // null | { number }
  const [settings, setSettings] = useState(null); // null | { number, compass: 나침반 칸에 커서를 두고 연다 }
  const [questModal, setQuestModal] = useState(null); // null | { quest: 고칠 퀘스트 또는 null(새 퀘스트) }
  const [toast, setToast] = useState('');
  const [failure, setFailure] = useState('');

  // 작업(seasonEdits) 하나를 저장한다. 저장하면 작업 시각(새 항목 id에 들어간다), 저장하지 못하면 안내를 보이고 false를 돌려줘서
  // 호출한 쪽이 창을 닫거나 성공 안내를 띄우지 않게 한다. 저장을 기다리는 동안 같은 버튼을 또 눌러도 한 번만 저장한다.
  const inFlight = useRef(new Set());
  const saveBoard = async (type, values, toClosedSeason) => {
    const request = JSON.stringify([type, values]);
    if (inFlight.current.has(request)) return false;
    inFlight.current.add(request);
    const edit = seasonEdit(type, values);
    try {
      const saved = await updateBoard(edit, toClosedSeason);
      setFailure(saved ? '' : '다른 기기에서 먼저 바뀌어서 적용하지 못했어요. 지금 내용을 확인해 주세요.');
      return saved ? edit.args.now : false;
    } catch (err) {
      setFailure(err.code === 'season-board-offline' ? '인터넷에 연결되면 할 수 있어요. 적은 내용은 그대로 있어요.'
        : '시즌 목표를 저장하지 못했어요. 연결 상태를 확인해 주세요.');
      return false;
    } finally {
      inFlight.current.delete(request);
    }
  };

  // 창에도 실패 안내가 보이므로, 앞서 난 실패가 새로 연 창에 남지 않게 지운다.
  const openWindow = (setWindow, value) => {
    setFailure('');
    setWindow(value);
  };

  const showNotice = msg => {
    setToast(msg);
    setTimeout(() => setToast(prev => (prev === msg ? '' : prev)), 2600);
  };

  const actStats = useMemo(() => activeStatsOf(board.stats), [board.stats]);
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
  // 다시 계산할 수 있어 기기에 적어 두지 않는다. 서버가 거절한 값은 기록이 바뀔 때까지 다시 보내지 않는다.
  const unsavedSync = useRef('');
  useEffect(() => {
    if (!learning?.ready || learning.error) return;
    const synced = syncStatRecords(board, learning.blocks);
    const hours = JSON.stringify(synced.stats.map(st => [st.id, st.activityId, st.linkedFrom, st.syncedHours]));
    if (synced === board || hours === unsavedSync.current) return;
    unsavedSync.current = hours;
    updateBoard(prev => syncStatRecords(prev, learning.blocks))
      .then(() => { unsavedSync.current = ''; setFailure(prev => (prev === SYNC_FAILED ? '' : prev)); })
      .catch(() => setFailure(SYNC_FAILED));
  }, [board, updateBoard, learning?.ready, learning?.error, learning?.blocks]);

  const activeActivities = useMemo(
    () => (learning?.activities || []).filter(a => !a.archived),
    [learning?.activities],
  );
  const statActivityGroups = useStatActivityGroups(uid, activeActivities);
  const progressMedia = useMemo(
    () => (mediaItems || []).filter(m => !m.archived),
    [mediaItems],
  );

  const toggleSubquest = async (quest, subId) => {
    const targetSub = (quest.subquests || []).find(s => s.id === subId);
    if (!targetSub) return;
    const nextDone = !targetSub.done;
    const saved = await saveBoard('setSubquestDone', { questId: quest.id, subId, done: nextDone });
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
    const saved = await saveBoard('addSubquest', { questId, title: text });
    if (!saved) return;
    setSubInputs(prev => ({ ...prev, [questId]: '' }));
  };

  const handleDeleteSubquest = async (questId, subId, title) => {
    if (!window.confirm(`"${title}" 세부 단계를 삭제할까요?`)) return;
    await saveBoard('deleteSubquest', { questId, subId });
  };

  const handleCompleteQuest = async quest => {
    const reward = quest.rewardXp ?? 80;
    const saved = await saveBoard('completeQuest', { questId: quest.id, finalLabel: computeQuestProgress(quest, progressCtx).label, today });
    if (!saved) return;
    onQuestActivity?.(Math.max(1, Math.round((reward / 40) * 2) / 2), `'${quest.title}' 완료`);
    showNotice(quest.statId ? `🏆 "${quest.title}" 시즌 완료 기록! (+${reward} XP)` : `🏆 "${quest.title}" 시즌 완료 기록!`);
  };

  const handleMoveToVault = async quest => {
    const saved = await saveBoard('moveQuestToVault', { questId: quest.id });
    if (!saved) return;
    showNotice(`📦 "${quest.title}"을(를) 다음 시즌 보관함으로 옮겼어요.`);
  };

  const handleCloseSeason = async next => {
    const { title } = board.season;
    const saved = await saveBoard('closeSeason', { number: closing.number, next }, prev => seasonRecord(prev, progressCtx, today));
    if (!saved) return;
    setClosing(null);
    showNotice(`🏁 "${title}" 시즌을 마무리했어요. 결산에서 다시 볼 수 있어요.`);
  };

  // 첫 시즌 시작 빈 상태
  if (!board.season) return <FirstSeasonForm board={board} actStats={actStats} today={today} failure={failure} saveBoard={saveBoard} />;

  const seasonNumber = board.season.number || 1;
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
              <button type="button" className="season-btn-primary" onClick={() => openWindow(setClosing, { number: seasonNumber })}>🏁 시즌 마무리</button>
            )}
            <button type="button" className={metrics.ended ? 'season-btn-outline' : 'season-btn-primary'} onClick={() => openWindow(setQuestModal, { quest: null })}>+ 새 퀘스트</button>
            <button type="button" className="season-btn-outline" onClick={() => openWindow(setMapOpen, true)}>📖 스킬 도감</button>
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
              onClick={() => openWindow(setSettings, { number: seasonNumber })}
            >
              ⚙️
            </button>
          </div>
        </div>

        <SeasonCompass compass={board.season.compass} onEdit={() => openWindow(setSettings, { number: seasonNumber, compass: true })} />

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
                      <button type="button" className="quest-foot-btn" onClick={() => openWindow(setQuestModal, { quest: q })}>수정</button>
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
                          <button type="button" className="quest-foot-btn" onClick={() => openWindow(setQuestModal, { quest: q })}>수정</button>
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
      <CompletedQuests quests={board.completedQuests} saveBoard={saveBoard} />

      {/* 5. 다음 시즌 보관함 */}
      <SeasonVault vault={board.vault} actStats={actStats} today={today} saveBoard={saveBoard} />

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

      {closing?.number === seasonNumber && (
        <CloseSeasonModal
          board={board}
          today={today}
          progressCtx={progressCtx}
          failure={failure}
          onSubmit={handleCloseSeason}
          onClose={() => setClosing(null)}
        />
      )}

      {settings?.number === seasonNumber && (
        <SeasonSettingsModal
          season={board.season}
          actStats={actStats}
          focusCompass={settings.compass}
          failure={failure}
          saveBoard={saveBoard}
          onFinish={() => { setSettings(null); openWindow(setClosing, settings); }}
          onClose={() => setSettings(null)}
        />
      )}

      {questModal && (
        <QuestFormModal
          quest={questModal.quest}
          board={board}
          actStats={actStats}
          activeActivities={activeActivities}
          statActivityGroups={statActivityGroups}
          progressMedia={progressMedia}
          today={today}
          failure={failure}
          saveBoard={saveBoard}
          onNotice={showNotice}
          onClose={() => setQuestModal(null)}
        />
      )}
    </div>
  );
}
