import { COMPASS_FIELDS, COMPASS_MAX_LENGTH } from '../../features/season/seasonModel.mjs';

const filledFields = compass => COMPASS_FIELDS.filter(f => compass?.[f.key]);

function CompassList({ compass, fields }) {
  return (
    <dl className="compass-list">
      {fields.map(f => (
        <div key={f.key}>
          <dt>{f.label}</dt>
          <dd>{compass[f.key]}</dd>
        </div>
      ))}
    </dl>
  );
}

// 시즌 배너: 한 줄만 늘 보이고 나머지는 펼쳐서 본다. 지향하는 모습을 비워 두면 적어 둔 첫 줄을 대신 보여 준다.
export default function SeasonCompass({ compass, onEdit }) {
  const [first, ...rest] = filledFields(compass);
  if (!first) return <button type="button" className="compass-empty" onClick={onEdit}>🧭 이번 시즌의 방향 적기</button>;
  return (
    <details className="compass">
      <summary>
        <span aria-hidden="true">🧭</span>
        <span className="compass-line">{first.key === 'toward' ? '' : `${first.label}: `}{compass[first.key]}</span>
        <span className="compass-more" aria-hidden="true" />
      </summary>
      <div className="compass-detail">
        {rest.length > 0 && <CompassList compass={compass} fields={rest} />}
        <button type="button" className="season-btn-outline" onClick={onEdit}>고치기</button>
      </div>
    </details>
  );
}

export function CompassReport({ compass, past }) {
  const fields = filledFields(compass);
  if (!fields.length) return null;
  return (
    <section className="compass-report">
      <strong>🧭 {past ? '이 시즌에' : '이번 시즌에'} 적어 둔 방향</strong>
      <CompassList compass={compass} fields={fields} />
    </section>
  );
}

// 첫 시즌 폼·시즌 설정·시즌 마무리가 같이 쓰는 입력
export function CompassFields({ form, setForm, note = '비워 둬도 괜찮아요. 나만 볼 수 있어요.', autoFocus = false }) {
  return (
    <fieldset className="compass-fields">
      <legend>🧭 시즌 나침반 (선택)</legend>
      <span className="focus-chip-hint">{note}</span>
      {COMPASS_FIELDS.map((f, idx) => (
        <label key={f.key} className="season-field">
          {f.label}
          <input
            name={`compass-${f.key}`}
            value={form.compass?.[f.key] || ''}
            maxLength={COMPASS_MAX_LENGTH}
            placeholder={f.hint}
            autoFocus={autoFocus && idx === 0}
            onChange={e => setForm(prev => ({ ...prev, compass: { ...prev.compass, [f.key]: e.target.value } }))}
          />
        </label>
      ))}
    </fieldset>
  );
}
