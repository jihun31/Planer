import { useState } from 'react';
import { addDays } from '../../features/habits/habitCore.mjs';
import { STARTER_STATS, normalizeSeasonBoard } from '../../features/season/seasonModel.mjs';
import { CompassFields } from './SeasonCompass';
import { FocusStatPicker, SeasonPeriodFields } from './SeasonFormFields';

// 시즌이 없을 때 보이는 첫 시즌 만들기
export default function FirstSeasonForm({ board, actStats, today, saveBoard }) {
  const [initForm, setInitForm] = useState(() => ({
    title: `${today.slice(0, 4)} 시즌 1`,
    startDate: today,
    endDate: addDays(today, 60),
    useStarterStats: true,
    focusStatIds: [],
    compass: {},
  }));
  // 집중 분야 후보: 이미 분야가 있으면 그 분야, 없으면 기본 분야(체크했을 때)
  const initStats = board.stats.length ? actStats : (initForm.useStarterStats ? STARTER_STATS : []);

  const handleStartFirstSeason = async e => {
    e.preventDefault();
    if (!initForm.title.trim()) return;
    // 기존 분야가 없을 때만 기본 분야를 넣고, 분야마다 첫 스킬은 normalizeSeasonBoard가 만든다.
    await saveBoard(prev => (prev.season ? null : normalizeSeasonBoard({
      ...prev,
      season: {
        number: 1,
        title: initForm.title.trim(),
        startDate: initForm.startDate,
        endDate: initForm.endDate,
        focusStatIds: initForm.focusStatIds,
        compass: initForm.compass,
      },
      stats: prev.stats.length ? prev.stats : initStats,
    })));
  };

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
