import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { buildFineChart, niceStep } from '../../features/groups/fineChart.mjs';
import { parseWon } from '../../features/groups/groupFund.mjs';
import { setFriendFineAmount } from '../../features/groups/groupService';
import { fineAmountError } from '../../features/groups/groupWrites.mjs';
import { PenIcon, TrashIcon } from './fgIcons';

const won = (n) => `${n.toLocaleString('ko-KR')}원`;
const parse = (d) => Date.parse(`${d}T00:00:00Z`);
const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const weekday = (d) => '일월화수목금토'[new Date(parse(d)).getUTCDay()];
const isMonday = (d) => new Date(parse(d)).getUTCDay() === 1;
const tick = (v, step) => (v === 0 ? '0' : step >= 5000 ? `${v / 10000}만` : v.toLocaleString('ko-KR'));
const fullName = (s) => (s.left ? `${s.name} (탈퇴)` : s.name);

const LABEL_MIN_WIDTH = 520; // 이보다 좁으면 선 끝 이름표 대신 그래프 아래 범례
const LABEL_GAP = 23;
const LABEL_FONT = 14;

// 선 끝 이름표 폭 어림(px). 한글은 글자 폭 1em, 숫자·영문은 0.6em 안팎.
function textWidth(text, size = LABEL_FONT) {
  let w = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c >= 0x1100) w += 1.02;
    else if (ch === ' ') w += 0.3;
    else if (ch === ',' || ch === '.') w += 0.32;
    else if (/[A-Z]/.test(ch)) w += 0.7;
    else w += 0.62;
  }
  return Math.ceil(w * size);
}
const clip = (name, n) => ([...name].length > n ? `${[...name].slice(0, n).join('')}…` : name);
// 선 끝에 쓸 이름: 6글자에서 줄이고, 그래도 넓으면 더 줄인다.
function tagText(s, room) {
  const amount = won(s.values.at(-1));
  for (const n of [6, 4, 2, 1]) {
    const text = `${clip(s.name, n)}${s.left ? ' (탈퇴)' : ''} ${amount}`;
    if (textWidth(text, LABEL_FONT) <= room || n === 1) return text;
  }
  return amount;
}

function Shape({ kind, x, y, color }) {
  const ring = { stroke: 'var(--surface, #fff)', strokeWidth: 1.5 };
  if (kind === 'square') return <rect x={x - 5} y={y - 5} width="10" height="10" fill={color} {...ring} />;
  if (kind === 'triangle') return <path d={`M${x} ${y - 6}L${x + 6} ${y + 5}H${x - 6}Z`} fill={color} {...ring} />;
  if (kind === 'diamond') return <path d={`M${x} ${y - 6.5}L${x + 6.5} ${y}L${x} ${y + 6.5}L${x - 6.5} ${y}Z`} fill={color} {...ring} />;
  if (kind === 'ring') return <circle cx={x} cy={y} r="4.5" fill="var(--surface, #fff)" stroke={color} strokeWidth="3" />;
  return <circle cx={x} cy={y} r="5.5" fill={color} {...ring} />;
}

function Key({ s }) {
  return (
    <svg className="fg-key" width="28" height="14" viewBox="0 0 28 14" aria-hidden="true">
      <path d="M1 7H27" stroke={s.color} strokeWidth={s.shape ? 2.5 : 4} strokeDasharray={s.dash || undefined} />
      {s.shape && <Shape kind={s.shape} x={14} y={7} color={s.color} />}
    </svg>
  );
}

function useWidth(ref) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setWidth(Math.floor(el.clientWidth));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

function FineChart({ days, series }) {
  const boxRef = useRef(null);
  const tipRef = useRef(null);
  const width = useWidth(boxRef);
  const [focus, setFocus] = useState(null);
  const [cursor, setCursor] = useState(null); // 툴팁을 띄운 날짜 위치(없으면 숨김)
  const lastIndex = days.length - 1;
  const toggle = (id) => setFocus((cur) => (cur === id ? null : id));

  const layout = useMemo(() => {
    if (!width) return null;
    const labels = width >= LABEL_MIN_WIDTH;
    const right = labels
      ? Math.min(Math.floor(width * 0.4), Math.max(120, 38 + Math.max(...series.map((s) => textWidth(tagText(s, Infinity))))))
      : 14;
    const pad = { l: 40, r: right, t: 12, b: 26 };
    let height = Math.round(Math.max(360, Math.min(540, width * 0.56)));
    if (labels) height = Math.max(height, series.length * LABEL_GAP + pad.t + pad.b);
    const w = width - pad.l - pad.r;
    const h = height - pad.t - pad.b;
    const max = series[0].values[lastIndex];
    const step = niceStep(max);
    const top = Math.max(step, Math.ceil(max / step) * step);
    const x = (i) => pad.l + (lastIndex > 0 ? (i / lastIndex) * w : w);
    const y = (v) => pad.t + h - (v / top) * h;
    return { labels, pad, width, height, w, h, step, top, x, y };
  }, [width, series, lastIndex]);

  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!tip || cursor === null || !layout) return;
    const cx = layout.x(cursor);
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.max(0, cx + 14 + tw > layout.width ? cx - tw - 14 : cx + 14)}px`;
  });

  const label = `누적 벌금 흐름. ${series.map((s) => `${fullName(s)} ${won(s.values[lastIndex])}`).join(', ')}`;
  const shown = focus ? series.filter((s) => s.id === focus) : series;

  let chart = null;
  if (layout) {
    const { labels, pad, height, w, h, step, top, x, y } = layout;
    const grid = [];
    for (let v = 0; v <= top; v += step) grid.push(v);
    const every = Math.max(1, Math.ceil(56 / ((w / Math.max(1, lastIndex)) * 7)));
    const weekTicks = [];
    let week = 0;
    days.forEach((d, i) => {
      if (!isMonday(d)) return;
      if (week++ % every === 0 && x(lastIndex) - x(i) > 46) weekTicks.push(i);
    });
    const linePath = (values) => {
      let d = `M${x(0)} ${y(0)}V${y(values[0])}`;
      for (let i = 1; i <= lastIndex; i += 1) d += `H${x(i)}V${y(values[i])}`;
      return d;
    };
    const xe = x(lastIndex);
    // 선 끝 이름표: 겹치면 위아래로 벌리고 가는 선으로 잇는다.
    const ends = labels
      ? series.map((s) => ({ s, at: y(s.values[lastIndex]) })).sort((a, b) => a.at - b.at)
      : [];
    ends.forEach((e, i) => { e.ly = Math.max(e.at, i ? ends[i - 1].ly + LABEL_GAP : pad.t); });
    for (let i = ends.length - 1; i >= 0; i -= 1) {
      ends[i].ly = Math.min(ends[i].ly, i === ends.length - 1 ? pad.t + h : ends[i + 1].ly - LABEL_GAP);
    }
    const room = pad.r - 38;
    const onMove = (e) => {
      const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
      if (px > pad.l + w + 8) setCursor(null);
      else setCursor(Math.max(0, Math.min(lastIndex, Math.round(((px - pad.l) / w) * lastIndex))));
    };
    const onPlotKey = (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      setCursor((cur) => Math.max(0, Math.min(lastIndex, (cur ?? lastIndex) + (e.key === 'ArrowLeft' ? -1 : 1))));
    };
    const cls = (s) => `fg-s${focus ? (focus === s.id ? ' is-on' : ' is-dim') : ''}`;

    chart = (
      <svg width={layout.width} height={height} viewBox={`0 0 ${layout.width} ${height}`} role="group" aria-label={label}
        onPointerMove={onMove} onPointerLeave={() => setCursor(null)}>
        <g className="fg-plot" tabIndex={0} role="img" aria-label={`${label}. 좌우 화살표로 날짜 이동`}
          onFocus={() => setCursor((cur) => cur ?? lastIndex)} onBlur={() => setCursor(null)} onKeyDown={onPlotKey}>
          <rect x={pad.l} y={pad.t} width={w} height={h} fill="transparent" />
          {grid.map((v) => (
            <g key={v}>
              <path d={`M${pad.l} ${y(v)}H${pad.l + w}`} stroke={v ? 'var(--fg-grid)' : 'var(--fg-axis)'} />
              <text x={pad.l - 8} y={y(v) + 4} textAnchor="end">{tick(v, step)}</text>
            </g>
          ))}
          {weekTicks.map((i) => <text key={i} x={x(i)} y={height - 5} textAnchor="middle">{md(days[i])}</text>)}
          <text x={xe + 4} y={height - 5} textAnchor="end">오늘</text>
          {series.map((s) => {
            const d = linePath(s.values);
            return (
              <g key={s.id} className={cls(s)}>
                {s.area && <path d={`${d}V${y(0)}Z`} fill={s.color} opacity=".07" />}
                <path d={d} fill="none" stroke={s.color} strokeWidth={s.width} strokeDasharray={s.dash || undefined} strokeLinejoin="round" />
                {!labels && (s.shape
                  ? <Shape kind={s.shape} x={xe} y={y(s.values[lastIndex])} color={s.color} />
                  : <circle cx={xe} cy={y(s.values[lastIndex])} r="5" fill={s.color} stroke="var(--surface, #fff)" strokeWidth="2" />)}
              </g>
            );
          })}
          {cursor !== null && (
            <g>
              <path d={`M${x(cursor)} ${pad.t}V${pad.t + h}`} stroke="var(--text-muted, #64748b)" />
              {shown.map((s) => (
                <circle key={s.id} cx={x(cursor)} cy={y(s.values[cursor])} r="5" fill={s.color} stroke="var(--surface, #fff)" strokeWidth="2" />
              ))}
            </g>
          )}
        </g>
        {ends.map(({ s, at, ly }) => (
          <g key={s.id} className={cls(s)}>
            <path d={`M${xe} ${at}L${xe + 14} ${ly}`} stroke="var(--fg-axis)" fill="none" />
            <g className="fg-pick" tabIndex={0} role="button" aria-pressed={focus === s.id}
              aria-label={`${fullName(s)} ${won(s.values[lastIndex])} 선 강조`}
              onClick={() => toggle(s.id)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                toggle(s.id);
              }}>
              <title>{`${fullName(s)} ${won(s.values[lastIndex])}`}</title>
              <rect x={xe + 12} y={ly - 11} width={pad.r - 12} height="22" fill="transparent" />
              {s.shape
                ? <Shape kind={s.shape} x={xe + 20} y={ly} color={s.color} />
                : <rect x={xe + 14} y={ly - 2.5} width="12" height="5" fill={s.color} />}
              <text className={`fg-lbl${s.shape ? '' : ' is-strong'}`} x={xe + 32} y={ly + 5}>{tagText(s, room)}</text>
            </g>
          </g>
        ))}
      </svg>
    );
  }

  const rows = cursor === null ? [] : [...shown].sort((a, b) => b.values[cursor] - a.values[cursor]);
  return (
    <>
      <div className="fg-chart" ref={boxRef}>
        {chart}
        {cursor !== null && layout && (
          <div className={`fg-tip${rows.length > 10 ? ' is-wide' : ''}`} ref={tipRef} role="status">
            <b>{md(days[cursor])}({weekday(days[cursor])})까지</b>
            <div className="fg-tip-rows">
              {rows.map((s) => (
                <div key={s.id}>
                  <Key s={s} />
                  <span>{fullName(s)}</span>
                  <span>{won(s.values[cursor])}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {layout && !layout.labels && (
        <div className="fg-legend" role="group" aria-label="강조할 선 고르기">
          {series.map((s) => (
            <button key={s.id} type="button" aria-pressed={focus === s.id} onClick={() => toggle(s.id)}>
              <Key s={s} />
              <span>{fullName(s)}</span>
              <b>{won(s.values[lastIndex])}</b>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function FineEditForm({ entry, busy, onSave, onCancel }) {
  const [text, setText] = useState(entry.amount.toLocaleString('ko-KR'));
  const amount = parseWon(text);
  const error = fineAmountError(amount);
  return (
    <form
      className="fg-fine-edit"
      aria-label="벌금 금액 고치기"
      onSubmit={(e) => {
        e.preventDefault();
        if (!error && !busy) onSave(amount);
      }}
    >
      <input type="text" inputMode="numeric" className="fg-money" aria-label="벌금 금액(원)" autoFocus
        value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit" className="fg-btn is-primary" disabled={Boolean(error) || busy}>저장</button>
      <button type="button" className="fg-btn" onClick={onCancel}>취소</button>
      {error && text && <span className="fg-hint fg-fund-error">{error}</span>}
    </form>
  );
}

function FineLog({ entries, nameOf, today, groupId, run, busy }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const year = today.slice(0, 4);
  const dateText = (d) => `${d.slice(0, 4) === year ? '' : `${d.slice(0, 4)}/`}${md(d)}(${weekday(d)})`;
  const save = (e, amount) =>
    run('fine-edit', () => setFriendFineAmount(groupId, e.id, amount), `${nameOf(e.uid)}님 ${md(e.date)} 벌금을 ${won(amount)}으로 고쳤어요.`)
      .then((ok) => ok && setEditing(null));
  const remove = (e) =>
    run('fine-delete', () => setFriendFineAmount(groupId, e.id, 0), `${nameOf(e.uid)}님 ${md(e.date)} 벌금을 지웠어요.`)
      .then((ok) => ok && setConfirmDelete(null));
  const label = (e) => `${nameOf(e.uid)} ${md(e.date)} 벌금`;
  return (
    <details className="fg-box fg-fold fg-log" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>벌금 발생 내역 {entries.length}건</summary>
      {open && (entries.length ? (
        <ul>
          {entries.map((e) => (
            <li key={e.id} data-fine={e.id}>
              <time dateTime={e.date}>{dateText(e.date)}</time>
              <strong>{nameOf(e.uid)}</strong>
              {editing === e.id ? (
                <FineEditForm entry={e} busy={Boolean(busy)} onSave={(amount) => save(e, amount)} onCancel={() => setEditing(null)} />
              ) : (
                <span className="fg-plus">
                  +{won(e.amount)}
                  {e.edited && <small className="fg-fine-edited" title={`원래 ${won(e.baseAmount)}`}> 수정됨</small>}
                </span>
              )}
              <span className="fg-why">{e.reason}</span>
              {editing !== e.id && (confirmDelete === e.id ? (
                <span className="fg-fund-row-actions">
                  <button type="button" className="fg-btn is-danger" disabled={Boolean(busy)} onClick={() => remove(e)}>지우기 확인</button>
                  <button type="button" className="fg-btn" onClick={() => setConfirmDelete(null)}>취소</button>
                </span>
              ) : (
                <span className="fg-fund-row-actions">
                  <button type="button" className="fg-fund-icon" title="금액 고치기" aria-label={`${label(e)} 고치기`}
                    onClick={() => { setEditing(e.id); setConfirmDelete(null); }}>
                    <PenIcon />
                  </button>
                  <button type="button" className="fg-fund-icon is-danger" title="지우기" aria-label={`${label(e)} 지우기`}
                    onClick={() => { setConfirmDelete(e.id); setEditing(null); }}>
                    <TrashIcon />
                  </button>
                </span>
              ))}
            </li>
          ))}
        </ul>
      ) : (
        <p className="fg-muted">아직 벌금 기록이 없어요.</p>
      ))}
    </details>
  );
}

export default function GroupFineLedger({ fineAmount, detail, groupId, run, busy }) {
  const { today, members, ledger } = detail;
  const model = useMemo(() => buildFineChart({ ledger, members, today }), [ledger, members, today]);
  // 그룹 선 먼저, 이어서 멤버(금액 많은 순: 이름표·범례 순서). 색·모양·무늬는 사람에게 고정돼 있다.
  const series = useMemo(() => [
    { id: '__group', name: '그룹', values: model.values, color: 'var(--text, #0f172a)', width: 4, area: true },
    ...[...model.members]
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'ko'))
      .map((m) => ({ ...m, width: 3 })),
  ], [model]);
  const nameOf = (uid) => {
    const m = model.members.find((s) => s.id === uid);
    return m ? fullName(m) : uid;
  };

  return (
    <section className="fg-view fg-fines" aria-label="벌금">
      <div className="fg-box fg-fine-card">
        <div className="fg-total">
          <div>
            <em>그룹 누적 벌금</em>
            <strong>{won(model.total)}</strong>
          </div>
          <em>
            {ledger.latestSettled ? `${md(ledger.latestSettled)} 정산까지` : '아직 정산 전'} · 하루 미인증 {won(fineAmount)}
          </em>
        </div>
        {model.total > 0 ? (
          <FineChart days={model.days} series={series} />
        ) : (
          <div className="fg-empty">
            아직 벌금 기록이 없어요.
            <br />
            벌금이 생기면 쌓이는 흐름이 여기에 보여요.
          </div>
        )}
      </div>
      <FineLog entries={ledger.entries} nameOf={nameOf} today={today} groupId={groupId} run={run} busy={busy} />
    </section>
  );
}
