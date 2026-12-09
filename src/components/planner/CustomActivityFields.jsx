import { COLORS } from './plannerDisplay.mjs';

// "직접 입력" 활동의 이름·그룹(통제)·색·학습 기록 칸. 기록 폼(DailySchedule)과 타이머(TimerBlock)가 같이 쓴다.
export default function CustomActivityFields({ control, name, onName, group, onGroup, color, onColor, learning, onLearning,
  inputStyle, autoFocus = false, nameRequired = false }) {
  return (
    <>
      <input
        autoFocus={autoFocus}
        className="form-input"
        style={inputStyle}
        placeholder="활동명"
        value={name}
        onChange={(e) => onName(e.target.value)}
        required={nameRequired}
      />
      {control && <select className="form-select-sm" value={group} onChange={e => onGroup(e.target.value)} required>
        <option value="">그룹 선택</option><option value="controlled">통제</option><option value="foolish">어리석음</option>
      </select>}
      {!control && <div className="color-palette">
        {COLORS.map(c => (
          <button key={c} type="button"
            className={`color-dot ${c === color ? 'color-selected' : ''}`}
            style={{ background: c, width: '16px', height: '16px' }}
            onClick={() => onColor(c)}
          />
        ))}
      </div>}
      {!control && <label className="learning-custom-checkbox"><input type="checkbox" checked={learning} onChange={e => onLearning(e.target.checked)} /> 학습 기록에 포함</label>}
    </>
  );
}
