import { useEffect, useState } from 'react';
import { dateShift, duration, weekStart } from '../../features/learning/learningStats.mjs';
import { activeStatsOf, computeQuestProgress, rankLabel, rankTier, rankTitle, statInfo } from '../../features/season/seasonModel.mjs';
import LearningTab from '../tabs/LearningTab';

export default function SeasonReportModal({ board, learning, progressCtx, onClose }) {
  const [tab, setTab] = useState('summary');

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const allQuests = [...(board.activeQuests || []), ...(board.completedQuests || [])];
  const progs = allQuests.map(q => ({ q, p: computeQuestProgress(q, progressCtx) }));
  const clearedCount = progs.filter(x => x.p.cleared || (board.completedQuests || []).some(c => c.id === x.q.id)).length;
  const avgPct = progs.length ? Math.round(progs.reduce((acc, x) => acc + x.p.pct, 0) / progs.length) : 0;
  const actStats = activeStatsOf(board.stats);
  const topStat = [...actStats].sort((a, b) => (b.seasonXp || 0) - (a.seasonXp || 0))[0];
  const promotions = [...(board.seasonPromotions || [])].reverse();
  const statById = new Map((board.stats || []).map(s => [s.id, s]));

  const ls = learning?.stats;
  const week0 = ls ? weekStart(ls.today) : '';
  const weekDates = week0 ? Array.from({ length: 7 }, (_, i) => dateShift(week0, i)) : [];
  const maxDayMin = ls ? Math.max(60, ...weekDates.map(d => ls.days[d]?.minutes || 0)) : 60;
  const weekdays = ['월', '화', '수', '목', '금', '토', '일'];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box report-modal-box" role="dialog" aria-modal="true" aria-label="시즌 결산" onClick={e => e.stopPropagation()}>
        <div className="modal-hdr">
          <span className="modal-ttl">📊 결산</span>
          <button type="button" className="modal-close" onClick={onClose} aria-label="닫기">✕</button>
        </div>

        <div className="report-tab-bar" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'summary'} className={`report-tab-btn ${tab === 'summary' ? 'is-active' : ''}`} onClick={() => setTab('summary')}>
            🏆 시즌 결산
          </button>
          <button type="button" role="tab" aria-selected={tab === 'weekly'} className={`report-tab-btn ${tab === 'weekly' ? 'is-active' : ''}`} onClick={() => setTab('weekly')}>
            📈 주간 요약
          </button>
          <button type="button" role="tab" aria-selected={tab === 'learning'} className={`report-tab-btn ${tab === 'learning' ? 'is-active' : ''}`} onClick={() => setTab('learning')}>
            📊 히트맵
          </button>
        </div>

        <div className="report-scroll">
          {tab === 'summary' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
                <div style={{ background: 'var(--bg)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700 }}>시즌 퀘스트 완료</div>
                  <strong style={{ fontSize: '1.25rem', color: 'var(--primary-dark)' }}>{clearedCount} / {allQuests.length}</strong>
                </div>
                <div style={{ background: 'var(--bg)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700 }}>평균 진행률</div>
                  <strong style={{ fontSize: '1.25rem', color: '#059669' }}>{avgPct}%</strong>
                </div>
                <div style={{ background: 'var(--bg)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700 }}>최고 성장 분야</div>
                  <strong style={{ fontSize: '0.98rem' }}>{topStat ? `${topStat.emoji} ${topStat.name}` : '—'}</strong>
                </div>
              </div>

              <div className="promo-highlight">
                <div className="promo-highlight-hdr">
                  <strong>이번 시즌 승급한 스킬</strong>
                  <span>{promotions.length}회</span>
                </div>
                {promotions.length === 0 ? (
                  <div className="promo-empty">아직 승급한 스킬이 없어요. 스킬 도감에서 수련치를 채워 랭크 업하면 여기에 기록돼요.</div>
                ) : promotions.map((p, idx) => {
                  const st = statById.get(p.statId);
                  const tier = rankTier(p.toRank);
                  const titleUp = rankTitle(p.toRank) !== rankTitle(p.fromRank);
                  return (
                    <div key={`${p.date}-${p.skillName}-${idx}`} className="promo-row">
                      <span className="promo-name">{st ? st.emoji : '✨'} {p.skillName}</span>
                      <span className="promo-ranks">
                        <span className={`mabi-rank-pill tier-${rankTier(p.fromRank)}`}>{rankLabel(p.fromRank)}</span>
                        <span>→</span>
                        <span className={`mabi-rank-pill tier-${tier}`}>{rankLabel(p.toRank)}</span>
                        {titleUp && <span className={`mabi-title-chip tier-${tier}`}>{rankTitle(p.toRank)} 해금</span>}
                      </span>
                      <span className="promo-date">{String(p.date || '').slice(5).replace('-', '/')}</span>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <strong style={{ fontSize: '0.9rem' }}>분야별 성장 현황</strong>
                {actStats.length === 0 ? (
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>등록된 분야가 아직 없어요.</p>
                ) : actStats.map(st => {
                  const si = statInfo(st);
                  return (
                    <div key={st.id} style={{ display: 'grid', gridTemplateColumns: '120px 1fr auto', alignItems: 'center', gap: 10, fontSize: '0.82rem' }}>
                      <span style={{ fontWeight: 700 }}>{st.emoji} {st.name}</span>
                      <div className="quest-bar-track" style={{ height: 8 }}>
                        <div className="quest-bar-fill" style={{ width: `${si.pct}%`, background: st.color }} />
                      </div>
                      <span style={{ fontWeight: 800, color: st.color, fontVariantNumeric: 'tabular-nums' }}>Lv.{si.lv} (+{st.seasonXp || 0} XP)</span>
                    </div>
                  );
                })}
              </div>

              {allQuests.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <strong style={{ fontSize: '0.9rem' }}>이번 시즌 퀘스트 전체 ({allQuests.length})</strong>
                  {progs.map(({ q, p }) => (
                    <div key={q.id} className="completed-row">
                      <span>{q.emoji} <b>{q.title}</b></span>
                      <span style={{ fontWeight: 800, color: p.cleared ? '#059669' : 'var(--primary-dark)' }}>{p.pct}% ({p.label})</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'weekly' && ls && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
                <div style={{ background: 'var(--bg)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700 }}>이번 주 학습</div>
                  <strong style={{ fontSize: '1.15rem', color: 'var(--primary-dark)' }}>{duration(ls.weekMinutes || 0)}</strong>
                </div>
                <div style={{ background: 'var(--bg)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700 }}>연속 목표 달성</div>
                  <strong style={{ fontSize: '1.15rem', color: '#d97706' }}>{ls.streak || 0}일</strong>
                </div>
                <div style={{ background: 'var(--bg)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700 }}>하루 학습 목표</div>
                  <strong style={{ fontSize: '1.15rem' }}>{ls.goal ? duration(ls.goal.minutes) : '미설정'}</strong>
                </div>
              </div>

              <div style={{ background: 'var(--bg)', borderRadius: 12, padding: 14 }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 800, marginBottom: 10 }}>이번 주 일별 학습 시간</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, alignItems: 'end', height: 110 }}>
                  {weekDates.map((d, idx) => {
                    const m = ls.days[d]?.minutes || 0;
                    const h = Math.max(4, Math.round((m / maxDayMin) * 86));
                    const isToday = d === ls.today;
                    return (
                      <div key={d} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{m > 0 ? duration(m) : ''}</span>
                        <div style={{ width: '100%', maxWidth: 32, height: h, borderRadius: '6px 6px 2px 2px', background: isToday ? 'var(--primary)' : '#a5b4fc' }} />
                        <span style={{ fontSize: '0.72rem', fontWeight: isToday ? 800 : 600, color: isToday ? 'var(--primary-dark)' : 'var(--text-muted)' }}>{weekdays[idx]}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'learning' && learning && (
            <LearningTab learning={learning} active />
          )}
        </div>
      </div>
    </div>
  );
}
