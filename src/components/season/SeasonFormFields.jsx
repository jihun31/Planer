import { useState } from 'react';
import { MAX_FOCUS_STATS } from '../../features/season/seasonModel.mjs';

// 첫 시즌 폼·시즌 설정·시즌 마무리가 같이 쓰는 이름·기간 입력
export function SeasonPeriodFields({ form, setForm, placeholder }) {
  return (
    <>
      <label className="season-field">
        시즌 이름
        <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder={placeholder} required />
      </label>
      <div className="season-field-row-2">
        <label className="season-field">
          시작일
          <input type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} required />
        </label>
        <label className="season-field">
          종료일
          <input type="date" min={form.startDate} value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} required />
        </label>
      </div>
    </>
  );
}

// 이번 시즌 집중 분야 칩 (최대 2개). 고른 분야만 스킬 도감에서 🔥로 강조된다.
export function FocusStatPicker({ stats, value, onChange }) {
  const [warn, setWarn] = useState(false);
  if (!stats.length) return null;
  const toggle = id => {
    if (value.includes(id)) { setWarn(false); onChange(value.filter(v => v !== id)); return; }
    if (value.length >= MAX_FOCUS_STATS) { setWarn(true); return; }
    setWarn(false);
    onChange([...value, id]);
  };
  return (
    <div className="season-field">
      <span>이번 시즌 집중 분야 (최대 {MAX_FOCUS_STATS}개)</span>
      <div className="focus-chip-row">
        {stats.map(st => {
          const on = value.includes(st.id);
          return (
            <button key={st.id} type="button" className={`focus-chip ${on ? 'is-on' : ''}`} style={{ '--tree-color': st.color }} aria-pressed={on} onClick={() => toggle(st.id)}>
              {st.emoji} {st.name}{on ? ' 🔥' : ''}
            </button>
          );
        })}
      </div>
      {warn
        ? <span role="status" className="focus-chip-hint is-warn">최대 {MAX_FOCUS_STATS}개까지 선택할 수 있어요</span>
        : <span className="focus-chip-hint">고른 분야는 스킬 도감에서 🔥로 강조돼요. 비워 둬도 괜찮아요.</span>}
    </div>
  );
}
