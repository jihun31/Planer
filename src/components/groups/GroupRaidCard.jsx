import { useState } from 'react';
import { todayStr } from '../../features/habits/habitService';
import {
  BOSS_EMOJIS,
  daysBetween,
  fmtHours,
  fmtHp,
  raidPaceGuide,
} from '../../features/season/seasonModel.mjs';
import { friendSwatch, swatchBackground } from '../../features/groups/presenceModel.mjs';
import { markOrder } from '../../features/groups/fineChart.mjs';
import { EmojiPickerGrid, XpStepper } from '../season/EmojiColorPickers';

export default function GroupRaidCard({ raidState, members, myUid, myName }) {
  const { raid, ready, save, dealDamage } = raidState;
  const [collapsed, setCollapsed] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const activeMembers = (members || []).filter(m => m.status !== 'left');
  const memberCount = Math.max(1, activeMembers.length);
  const colorOrder = markOrder(members || []);
  const today = todayStr();

  const [form, setForm] = useState({
    bossEmoji: '🐉',
    bossName: '미루기 드래곤',
    daysTotal: 14,
    targetHours: memberCount * 14 * 1,
    perDay: 1,
    rewardText: '',
    penaltyText: '',
  });

  const openModal = (forNew = false) => {
    const r = !forNew && raid ? raid : null;
    const days = r?.daysTotal || 14;
    const hours = r?.targetHours || memberCount * days;
    const perDay = Math.max(0.5, Math.min(8, Math.round((hours / (memberCount * days)) * 2) / 2));
    setForm({
      bossEmoji: r?.bossEmoji || '🐉',
      bossName: r?.bossName || '미루기 드래곤',
      daysTotal: days,
      targetHours: hours,
      perDay,
      rewardText: r?.rewardText || '',
      penaltyText: r?.penaltyText || '',
    });
    setModalOpen(true);
  };

  const handlePerDayChange = nextPerDay => {
    const clamped = Math.max(0.5, Math.min(8, Math.round(nextPerDay * 2) / 2));
    setForm(f => ({
      ...f,
      perDay: clamped,
      targetHours: Math.max(1, Math.round(memberCount * (Number(f.daysTotal) || 14) * clamped)),
    }));
  };

  const handleDaysChange = val => {
    const d = Math.max(1, Math.min(365, Number(val) || 14));
    setForm(f => ({
      ...f,
      daysTotal: d,
      targetHours: Math.max(1, Math.round(memberCount * d * f.perDay)),
    }));
  };

  const handleHoursChange = val => {
    const h = Math.max(1, Number(val) || 10);
    setForm(f => ({
      ...f,
      targetHours: h,
      perDay: Math.max(0.5, Math.min(8, Math.round((h / (memberCount * Math.max(1, f.daysTotal))) * 2) / 2)),
    }));
  };

  const handleSubmit = async e => {
    e.preventDefault();
    if (!form.bossName.trim() || busy) return;
    setBusy(true);
    try {
      const keepContribs = raid?.active ? (raid.contributions || {}) : {};
      const keepLogs = raid?.active ? (raid.logs || []) : [`협동 레이드 "${form.bossName.trim()}"이(가) 시작됐어요!`];
      await save({
        active: true,
        bossEmoji: form.bossEmoji.trim() || '🐉',
        bossName: form.bossName.trim(),
        targetHours: Number(form.targetHours) || 60,
        daysTotal: Number(form.daysTotal) || 14,
        startDate: raid?.active && raid.startDate ? raid.startDate : today,
        rewardText: form.rewardText.trim(),
        penaltyText: form.penaltyText.trim(),
        contributions: keepContribs,
        logs: keepLogs,
      });
      setModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleEndRaid = async () => {
    if (!raid || busy) return;
    setBusy(true);
    try {
      await save({ ...raid, active: false });
    } finally {
      setBusy(false);
    }
  };

  const handleNextBoss = async () => {
    if (!raid || busy) return;
    setBusy(true);
    try {
      await save({
        ...raid,
        active: true,
        startDate: today,
        contributions: {},
        logs: [`새 협동 레이드 "${raid.bossName}"이(가) 시작됐어요!`],
      });
    } finally {
      setBusy(false);
    }
  };

  if (!ready) return null;

  const isActive = Boolean(raid?.active);
  const contribs = raid?.contributions || {};
  const memberRows = activeMembers.map(m => {
    const id = m.uid || m.id;
    return {
      uid: id,
      name: m.displayName || id,
      damage: Number(contribs[id]) || 0,
      color: swatchBackground(friendSwatch(colorOrder.indexOf(id))),
    };
  });
  const totalDmg = Math.round(memberRows.reduce((s, m) => s + m.damage, 0) * 10) / 10;
  const maxHp = raid?.targetHours || 120;
  const remainHp = Math.max(0, Math.round((maxHp - totalDmg) * 10) / 10);
  const cleared = isActive && remainHp === 0;
  const pct = Math.min(100, Math.round((totalDmg / maxHp) * 100));
  const ranked = [...memberRows].sort((a, b) => b.damage - a.damage);
  const elapsed = raid?.startDate ? Math.max(0, daysBetween(raid.startDate, today)) : 0;
  const daysLeft = Math.max(0, (raid?.daysTotal || 14) - elapsed);

  return (
    <>
      {isActive ? (
        <section className={`raid-card ${cleared ? 'is-cleared' : ''}`} aria-label="합산형 협동 레이드">
          <div className="raid-top">
            <div className="raid-boss-row">
              <div className="raid-boss-avatar">{raid.bossEmoji || '🐉'}</div>
              <div>
                <div className="raid-eyebrow">{cleared ? '🏆 PARTY RAID CLEARED' : `⚔️ 합산형 협동 레이드 · D-${daysLeft}`}</div>
                <h3 className="raid-title">{raid.bossName}</h3>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <div className="raid-hp-box">
                <div className="raid-hp-num">
                  {cleared ? '0' : remainHp}{' '}
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, opacity: 0.75 }}>/ {fmtHp(maxHp)}</span>
                </div>
                <div className="raid-hp-sub">합산 {fmtHp(totalDmg)} ({pct}%)</div>
              </div>
              <button type="button" className="raid-btn" onClick={() => setCollapsed(v => !v)} title="상세 접기/펼치기">
                {collapsed ? '▾' : '▴'}
              </button>
              <button type="button" className="raid-btn" disabled={busy} onClick={handleEndRaid} title="레이드 종료">✕</button>
            </div>
          </div>

          <div className="raid-bar-wrap">
            <div className="raid-bar-track">
              {memberRows.map(m => {
                const w = maxHp > 0 ? Math.min(100, (m.damage / maxHp) * 100) : 0;
                return (
                  <div
                    key={m.uid}
                    className="raid-bar-seg"
                    style={{ width: `${w.toFixed(2)}%`, background: m.color }}
                    title={`${m.name}: ${fmtHp(m.damage)}`}
                  />
                );
              })}
            </div>
            <div className="raid-legend">
              {ranked.map((m, idx) => (
                <span key={m.uid} className="raid-legend-item">
                  <span className="raid-legend-dot" style={{ background: m.color }} />
                  <b>{idx === 0 && m.damage > 0 ? '👑 ' : ''}{m.name}</b>
                  <span style={{ opacity: 0.8 }}>{fmtHp(m.damage)} ({totalDmg ? Math.round((m.damage / totalDmg) * 100) : 0}%)</span>
                </span>
              ))}
            </div>
          </div>

          {!collapsed && (
            <>
              <div className="raid-meta-row">
                <div className="raid-rewards">
                  {raid.rewardText && <span className="raid-reward-pill">🎁 {raid.rewardText}</span>}
                  {raid.penaltyText && <span className="raid-reward-pill">⚖️ {raid.penaltyText}</span>}
                </div>
                <div className="raid-actions">
                  {cleared ? (
                    <button type="button" className="raid-btn is-primary" disabled={busy} onClick={handleNextBoss}>🐉 다음 레이드 시작</button>
                  ) : (
                    <button
                      type="button"
                      className="raid-btn is-primary"
                      disabled={busy || !myUid}
                      onClick={() => dealDamage(1, myName, '집중 1시간')}
                    >
                      ⚔️ 집중 +1h (-1 HP)
                    </button>
                  )}
                  <button type="button" className="raid-btn" onClick={() => openModal(false)}>⚙️ 설정</button>
                </div>
              </div>
              {(raid.logs || []).length > 0 && (
                <div className="raid-logs">
                  {raid.logs.slice(0, 3).map((line, i) => <div key={i}>• {line}</div>)}
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        <div className="raid-empty-bar">
          <span>🐉 <b>진행 중인 협동 레이드가 없어요.</b> 파티원과 공동 목표를 시작해보세요.</span>
          <button type="button" className="fg-btn is-primary" onClick={() => openModal(true)}>+ 협동 레이드 시작</button>
        </div>
      )}

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <form className="modal-box" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()} onSubmit={handleSubmit}>
            <div className="modal-hdr">
              <span className="modal-ttl">⚙️ 협동 레이드 설정</span>
              <button type="button" className="modal-close" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <div className="modal-bdy" style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <div className="season-field">
                <span>보스 이모지</span>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input value={form.bossEmoji} maxLength={4} onChange={e => setForm(f => ({ ...f, bossEmoji: e.target.value }))}
                    style={{ width: 54, textAlign: 'center', fontSize: '1.15rem' }} />
                  <div style={{ flex: 1 }}>
                    <EmojiPickerGrid value={form.bossEmoji} onChange={bossEmoji => setForm(f => ({ ...f, bossEmoji }))} flatList={BOSS_EMOJIS} />
                  </div>
                </div>
              </div>
              <label className="season-field">
                레이드 보스 / 공동 목표 이름
                <input value={form.bossName} onChange={e => setForm(f => ({ ...f, bossName: e.target.value }))} required />
              </label>
              <div className="season-field-row-2">
                <label className="season-field">
                  레이드 기간 (일)
                  <input type="number" min={1} max={365} value={form.daysTotal} onChange={e => handleDaysChange(e.target.value)} required />
                </label>
                <label className="season-field">
                  목표 합산 시간 (h · 1h = 1 HP)
                  <input type="number" min={1} max={5000} value={form.targetHours} onChange={e => handleHoursChange(e.target.value)} required />
                </label>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 9, padding: '10px 12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>1인당 하루 목표 시간 <small style={{ color: 'var(--text-muted)', fontWeight: 500 }}>(0.5h 단위)</small></span>
                  <XpStepper value={form.perDay} onChange={handlePerDayChange} min={0.5} max={8} step={0.5} format={fmtHours} />
                </div>
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--primary-dark)' }}>
                  💡 {raidPaceGuide(form.targetHours, form.daysTotal, memberCount)}
                </div>
              </div>
              <label className="season-field">
                클리어 보상 (모임 통장 등)
                <input value={form.rewardText} onChange={e => setForm(f => ({ ...f, rewardText: e.target.value }))} placeholder="예: 모임 통장으로 치킨 회식" />
              </label>
              <label className="season-field">
                미달성 규칙
                <input value={form.penaltyText} onChange={e => setForm(f => ({ ...f, penaltyText: e.target.value }))} placeholder="예: 기여도 하위 1명 커피 쏘기" />
              </label>
            </div>
            <div className="modal-ftr">
              <button type="button" className="season-btn-outline" onClick={() => setModalOpen(false)}>취소</button>
              <button type="submit" className="season-btn-primary" disabled={busy}>저장</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
