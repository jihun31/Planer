import { STAT_EMOJI_GROUPS, STAT_PALETTE, questDifficultyXp } from '../../features/season/seasonModel.mjs';

export function EmojiPickerGrid({ value, onChange, groups = STAT_EMOJI_GROUPS, flatList = null }) {
  if (flatList) {
    return (
      <div className="emoji-picker-row">
        {flatList.map(em => (
          <button
            key={em}
            type="button"
            className={`emoji-pick-btn ${em === value ? 'is-on' : ''}`}
            onClick={() => onChange(em)}
            title={em}
          >
            {em}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="emoji-picker-box">
      {groups.map(([label, list]) => (
        <div key={label}>
          <span className="emoji-group-lbl">{label}</span>
          <div className="emoji-picker-row">
            {list.map(em => (
              <button
                key={em}
                type="button"
                className={`emoji-pick-btn ${em === value ? 'is-on' : ''}`}
                onClick={() => onChange(em)}
                title={em}
              >
                {em}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ColorSwatchPicker({ value, onChange }) {
  const cur = (value || STAT_PALETTE[0]).toLowerCase();
  return (
    <div className="color-swatch-row">
      {STAT_PALETTE.map(hex => (
        <button
          key={hex}
          type="button"
          className={`color-swatch-btn ${hex.toLowerCase() === cur ? 'is-on' : ''}`}
          style={{ background: hex }}
          onClick={() => onChange(hex)}
          aria-label={`색상 ${hex}`}
          title={hex}
        />
      ))}
      <label className="color-custom-wrap" title="RGB 색상 직접 선택">
        <input type="color" value={cur} onChange={e => onChange(e.target.value)} />
        <span>RGB</span>
      </label>
    </div>
  );
}

export function XpStepper({ value, onChange, min, max, step, format }) {
  return (
    <span className="xp-stepper">
      <button type="button" onClick={() => onChange(Math.max(min, Math.round((value - step) * 10) / 10))}>−</button>
      <span style={{ color: 'var(--primary-dark, #4f46e5)' }}>{format(value)}</span>
      <button type="button" onClick={() => onChange(Math.min(max, Math.round((value + step) * 10) / 10))}>+</button>
    </span>
  );
}

// 난이도 ★1~★5 선택. 선택지는 별만 보이고, 보상 범위는 마우스를 올리면 보인다(unit을 주면 퀘스트 XP 기준).
export function DifficultySelect({ value, onChange, label, unit }) {
  return (
    <label className="mabi-diff-select" title={unit ? `난이도별 보상: ★1 +${questDifficultyXp(1)} ${unit} ~ ★5 +${questDifficultyXp(5)} ${unit}` : '난이도별 보상: ★1 +20 pt ~ ★5 +100 pt'}>
      <select aria-label={label} value={value} onChange={e => onChange(Number(e.target.value))}>
        {[1, 2, 3, 4, 5].map(d => <option key={d} value={d}>★{d}</option>)}
      </select>
    </label>
  );
}

// Windows 이모지 패널 단축키 안내
export function EmojiWinHint() {
  return <span className="emoji-win-hint"><kbd>Win</kbd> + <kbd>.</kbd></span>;
}
