import { useEffect, useState } from 'react';
import { dateShift, duration, weekStart } from '../../features/learning/learningStats.mjs';
import { seasonReport } from '../../features/season/seasonModel.mjs';
import LearningTab from '../tabs/LearningTab';
import SeasonSummary from './SeasonSummary';

export default function SeasonReportModal({ board, learning, progressCtx, loadHistory, onClose }) {
  const [tab, setTab] = useState('summary');

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // 지난 시즌은 2번째 시즌부터 있다. history가 null이면 불러오는 중이다.
  const hasPast = (board.season?.number || 1) > 1;
  const [history, setHistory] = useState(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [pastNumber, setPastNumber] = useState('');
  useEffect(() => {
    if (!hasPast) return undefined;
    let alive = true;
    loadHistory().then(
      list => { if (alive) { setHistory(list); setHistoryFailed(!list.length); } },
      () => { if (alive) setHistoryFailed(true); },
    );
    return () => { alive = false; };
  }, [hasPast, loadHistory]);
  const pastSeason = history?.find(record => String(record.number) === pastNumber);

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
              {hasPast && (historyFailed
                ? <p role="alert" className="habit-error">지난 시즌 결산을 불러오지 못했어요. 연결을 확인한 뒤 다시 열어 주세요.</p>
                : (
                  <label className="season-field">
                    볼 시즌
                    <select value={pastNumber} disabled={!history} onChange={e => setPastNumber(e.target.value)}>
                      <option value="">이번 시즌 · {board.season.title}</option>
                      {(history || []).map(record => (
                        <option key={record.number} value={record.number}>
                          시즌 {record.number} · {record.title} ({record.startDate} ~ {record.endDate})
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              <SeasonSummary report={pastSeason || seasonReport(board, progressCtx)} past={Boolean(pastSeason)} />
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
