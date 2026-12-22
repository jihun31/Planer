import { rankLabel, rankTier, rankTitle, statInfo } from '../../features/season/seasonModel.mjs';
import { CompassReport } from './SeasonCompass';

// 시즌 결산 내용. report는 seasonReport()의 값이거나 저장해 둔 지난 시즌 기록(past)이다.
export default function SeasonSummary({ report, past = false }) {
  const { stats, quests } = report;
  const clearedCount = quests.filter(q => q.cleared).length;
  const avgPct = quests.length ? Math.round(quests.reduce((acc, q) => acc + q.pct, 0) / quests.length) : 0;
  const topStat = [...stats].sort((a, b) => b.seasonXp - a.seasonXp)[0];
  const promotions = [...report.promotions].reverse();

  return (
    <>
      <CompassReport compass={report.compass} past={past} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
        <div style={{ background: 'var(--bg)', borderRadius: 10, padding: '12px 14px' }}>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 700 }}>시즌 퀘스트 완료</div>
          <strong style={{ fontSize: '1.25rem', color: 'var(--primary-dark)' }}>{clearedCount} / {quests.length}</strong>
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
          <strong>{past ? '이 시즌에' : '이번 시즌'} 승급한 스킬</strong>
          <span>{promotions.length}회</span>
        </div>
        {promotions.length === 0 ? (
          <div className="promo-empty">{past ? '승급한 스킬이 없어요.' : '아직 승급한 스킬이 없어요. 스킬 도감에서 수련치를 채워 랭크 업하면 여기에 기록돼요.'}</div>
        ) : promotions.map((p, idx) => {
          const tier = rankTier(p.toRank);
          const titleUp = rankTitle(p.toRank) !== rankTitle(p.fromRank);
          return (
            <div key={`${p.date}-${p.skillName}-${idx}`} className="promo-row">
              <span className="promo-name">{p.emoji} {p.skillName}</span>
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
        {stats.length === 0 ? (
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>등록된 분야가 아직 없어요.</p>
        ) : stats.map(st => {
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

      {quests.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <strong style={{ fontSize: '0.9rem' }}>{past ? '시즌' : '이번 시즌'} 퀘스트 전체 ({quests.length})</strong>
          {quests.map(q => (
            <div key={q.id} className="completed-row">
              <span>{q.emoji} <b>{q.title}</b></span>
              <span style={{ fontWeight: 800, color: q.cleared ? '#059669' : 'var(--primary-dark)' }}>{q.pct}% ({q.label})</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
