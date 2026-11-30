import { useMemo, useState } from 'react';
import { useGroupFund } from '../../features/groups/useGroupFund';
import {
  DEFAULT_FEE,
  MAX_MEMO,
  computeFund,
  entryType,
  feeList,
  fundBalanceSeries,
  fundExpenseError,
  fundSettingsError,
  parseWon,
} from '../../features/groups/groupFund.mjs';
import { addFundExpense, deleteFundExpense, saveGroupFund, updateFundExpense } from '../../features/groups/groupService';

const won = (n) => `${n.toLocaleString('ko-KR')}원`;
const num = (n) => n.toLocaleString('ko-KR');
const parse = (d) => Date.parse(`${d}T00:00:00Z`);
const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const weekday = (d) => '일월화수목금토'[new Date(parse(d)).getUTCDay()];
const monthName = (m) => `${Number(m.slice(5, 7))}월`;
const amountText = (v) => (Number.isInteger(v) ? num(v) : '');

function SettingsForm({ fund, currentFee, today, busy, onSave, onCancel, updatedByName }) {
  const [startDate, setStartDate] = useState(fund?.startDate || `${today.slice(0, 7)}-01`);
  const [startText, setStartText] = useState(amountText(fund?.startAmount ?? 0));
  const [feeText, setFeeText] = useState(amountText(fund ? currentFee : DEFAULT_FEE));
  const input = { startDate, startAmount: parseWon(startText), fee: parseWon(feeText) };
  const error = fundSettingsError(input);
  return (
    <form
      className="fg-box fg-fund-form"
      aria-label="통장 설정"
      onSubmit={(e) => {
        e.preventDefault();
        if (!error && !busy) onSave(input);
      }}
    >
      <h3>통장 설정 <em>· 멤버 누구나 바꿀 수 있어요</em></h3>
      <div className="fg-fr fg-fund-fields">
        <label className="fg-field">
          시작일
          <input type="date" value={startDate} max={today} onChange={(e) => setStartDate(e.target.value)} />
        </label>
        <label className="fg-field">
          시작 금액(원)
          <input type="text" inputMode="numeric" className="fg-money" value={startText} onChange={(e) => setStartText(e.target.value)} />
        </label>
        <label className="fg-field">
          정기 회비(1인·월, 원)
          <input type="text" inputMode="numeric" className="fg-money" value={feeText} onChange={(e) => setFeeText(e.target.value)} />
        </label>
        {onCancel && <button type="button" className="fg-btn" onClick={onCancel}>취소</button>}
        <button type="submit" className="fg-btn is-primary" disabled={Boolean(error) || busy}>
          {fund ? '저장' : '통장 시작하기'}
        </button>
      </div>
      {error && (startText || feeText) && <p className="fg-hint fg-fund-error">{error}</p>}
      <p className="fg-hint">
        회비는 시작일 이후 매월 1일에 그날 멤버 수만큼 들어온 것으로 계산해요. 회비를 바꾸면 이번 달부터 새 금액이
        적용되고, 지난달까지는 예전 금액 그대로예요. 벌금은 시작일 이후 확정된 것만 더해요.
      </p>
      {updatedByName && <p className="fg-hint">마지막 변경: {updatedByName}</p>}
    </form>
  );
}

const TYPE_LABEL = { expense: '지출', income: '수입' };

function ExpenseForm({ expense, today, busy, onSave, onCancel }) {
  const [type, setType] = useState(expense ? entryType(expense) : 'expense');
  const [date, setDate] = useState(expense?.date || today);
  const [amountInput, setAmountInput] = useState(amountText(expense?.amount));
  const [memo, setMemo] = useState(expense?.memo || '');
  const input = { type, date, amount: parseWon(amountInput), memo };
  const error = fundExpenseError(input, today);
  const title = `${TYPE_LABEL[type]} ${expense ? '고치기' : '적기'}`;
  return (
    <form
      className="fg-box fg-fund-form"
      aria-label={title}
      onSubmit={(e) => {
        e.preventDefault();
        if (!error && !busy) onSave(input);
      }}
    >
      <h3>{title}</h3>
      <div className="fg-fr fg-fund-fields fg-fund-entry">
        <div className="fg-field">
          종류
          <div className="fg-seg" role="group" aria-label="지출·수입">
            {Object.entries(TYPE_LABEL).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={type === key} onClick={() => setType(key)}>{label}</button>
            ))}
          </div>
        </div>
        <label className="fg-field">
          날짜
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="fg-field">
          금액(원)
          <input type="text" inputMode="numeric" className="fg-money" placeholder="38,000" autoFocus={!expense}
            value={amountInput} onChange={(e) => setAmountInput(e.target.value)} />
        </label>
        <label className="fg-field">
          메모
          <input type="text" className="fg-fund-memo-input" maxLength={MAX_MEMO} placeholder={type === 'income' ? '예: 이자' : '예: 정기 모임 저녁'}
            value={memo} onChange={(e) => setMemo(e.target.value)} />
        </label>
        <button type="button" className="fg-btn" onClick={onCancel}>취소</button>
        <button type="submit" className="fg-btn is-primary" disabled={Boolean(error) || busy}>저장</button>
      </div>
      {error && amountInput && <p className="fg-hint fg-fund-error">{error}</p>}
    </form>
  );
}

function RowText({ row, model, actions }) {
  if (row.kind === 'start') return <span>시작 금액</span>;
  if (row.kind === 'fee') return <span>{monthName(row.month)} 회비 {num(row.perPerson)} × {row.count}명</span>;
  if (row.kind === 'fine') {
    const open = model.latestSettled && model.latestSettled.slice(0, 7) === row.month;
    return (
      <span>
        {monthName(row.month)} 확정 벌금 {row.count}건
        {open && <span className="fg-who"> ({md(model.latestSettled)} 정산까지)</span>}
      </span>
    );
  }
  return (
    <span className="fg-fund-memo">
      {row.memo || TYPE_LABEL[row.kind]}
      {actions}
    </span>
  );
}

const CW = 760;
const CH = 170;
const PAD = { l: 52, r: 12, t: 14, b: 26 };
const manText = (v) => `${num(Math.round(v / 10000))}만`;

/** 잔액 추이 계단 그래프. 마우스를 올리면 그날 마감 잔액을 보여준다. */
function BalanceChart({ series }) {
  const [hover, setHover] = useState(null);
  const { before, points } = series;
  if (!points.length) return null;
  const values = [before, ...points.map((p) => p.balance)];
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const span = Math.max(hi - lo, Math.abs(hi) * 0.1, 10000);
  lo -= span * 0.25;
  hi += span * 0.15;
  const n = points.length;
  const pw = CW - PAD.l - PAD.r;
  const ph = CH - PAD.t - PAD.b;
  const x = (i) => PAD.l + (n === 1 ? pw / 2 : (i / (n - 1)) * pw);
  const y = (v) => PAD.t + ((hi - v) / (hi - lo)) * ph;
  const step = n === 1 ? 0 : pw / (n - 1);
  // 그날 움직임은 그 날짜 칸의 왼쪽 반 칸에서 계단으로 바뀐다
  let d = `M${x(0)},${y(before)}`;
  points.forEach((p, i) => {
    const cx = i === 0 ? x(0) : x(i) - step / 2;
    d += ` L${cx},${y(i === 0 ? before : points[i - 1].balance)} L${cx},${y(p.balance)}`;
  });
  d += ` L${x(n - 1)},${y(points[n - 1].balance)}`;
  const area = `${d} L${x(n - 1)},${PAD.t + ph} L${x(0)},${PAD.t + ph}Z`;
  const ticks = [0, 0.5, 1].map((t) => lo + (hi - lo) * t);
  const labelIdx = n <= 1 ? [0] : [...new Set([0, 1, 2, 3, 4].map((k) => Math.round((k * (n - 1)) / 4)))];
  const onMove = (e) => {
    const r = e.currentTarget.ownerSVGElement.getBoundingClientRect();
    const sx = ((e.clientX - r.left) * CW) / r.width;
    setHover(Math.max(0, Math.min(n - 1, Math.round((sx - PAD.l) / (step || 1)))));
  };
  const hp = hover == null ? null : points[hover];
  const label = hp ? `${md(hp.date)} · ${won(hp.balance)}` : '';
  const tw = label.length * 7 + 14;
  const last = points[n - 1];
  return (
    <svg className="fg-fund-graph" viewBox={`0 0 ${CW} ${CH}`} role="img"
      aria-label={`잔액 추이: ${md(points[0].date)} ${won(points[0].balance)}에서 ${md(last.date)} ${won(last.balance)}`}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={CW - PAD.r} y1={y(v)} y2={y(v)} className="fg-fund-grid" />
          <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" className="fg-fund-axis">{manText(v)}</text>
        </g>
      ))}
      {labelIdx.map((i) => (
        <text key={i} x={x(i)} y={CH - 8} textAnchor="middle" className="fg-fund-axis">{md(points[i].date)}</text>
      ))}
      <path d={area} className="fg-fund-area" />
      <path d={d} className="fg-fund-line" />
      <circle cx={x(n - 1)} cy={y(last.balance)} r="4.5" className="fg-fund-dot" />
      {hp && (
        <g pointerEvents="none">
          <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + ph} className="fg-fund-cursor" />
          <circle cx={x(hover)} cy={y(hp.balance)} r="4" className="fg-fund-dot" />
          <rect x={Math.min(x(hover) + 8, CW - PAD.r - tw)} y={y(hp.balance) - 32} width={tw} height="22" rx="6" className="fg-fund-tip" />
          <text x={Math.min(x(hover) + 8, CW - PAD.r - tw) + 7} y={y(hp.balance) - 17} className="fg-fund-tip-text">{label}</text>
        </g>
      )}
      <rect x={PAD.l} y={PAD.t} width={pw} height={ph} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
    </svg>
  );
}

const PenIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);
const TrashIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" />
  </svg>
);

const TAGS = { start: ['시작', 'is-start'], fee: ['회비', 'is-fee'], fine: ['벌금', 'is-fine'], income: ['수입', 'is-inc'], expense: ['지출', 'is-exp'] };

export default function GroupFund({ groupId, uid, detail, run, busy }) {
  const { today, members, ledger } = detail;
  const fundState = useGroupFund(groupId);
  const { fund } = fundState;
  const [form, setForm] = useState(null); // 'settings' | 'add' | { edit: id }
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [editMode, setEditMode] = useState(false);

  const model = useMemo(
    () => (fund
      ? computeFund({
          fund,
          fees: feeList(fundState.fees),
          expenses: fundState.expenses,
          members,
          fineEntries: ledger.entries,
          today,
          latestSettled: ledger.latestSettled,
        })
      : null),
    [fund, fundState.fees, fundState.expenses, members, ledger, today]
  );
  const series = useMemo(() => fundBalanceSeries(model, today), [model, today]);

  const nameOf = (id) => members.find((m) => (m.uid || m.id) === id)?.displayName || '알 수 없음';
  const year = today.slice(0, 4);
  const dateText = (row) => {
    if (row.kind === 'fine') return monthName(row.month);
    return `${row.date.slice(0, 4) === year ? '' : `${row.date.slice(0, 4)}/`}${md(row.date)}(${weekday(row.date)})`;
  };

  const saveSettings = (input) =>
    run(
      'fund-settings',
      () => saveGroupFund(groupId, {
        uid,
        exists: Boolean(fund),
        ...input,
        feeChanged: !model || input.fee !== model.currentFee,
        today,
      }),
      fund ? '통장 설정을 저장했어요.' : '모임 통장을 시작했어요.'
    ).then((ok) => ok && setForm(null));

  const saveExpense = (input) => {
    const editing = form?.edit;
    return run(
      'fund-expense',
      () => (editing ? updateFundExpense(groupId, editing, uid, input) : addFundExpense(groupId, uid, input)),
      `${TYPE_LABEL[input.type]}${editing ? '을 고쳤어요.' : '을 적었어요.'}`
    ).then((ok) => ok && setForm(null));
  };

  if (fundState.error) return <p role="alert">모임 통장을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>;
  if (!fundState.ready) return <p role="status">모임 통장을 불러오는 중…</p>;

  if (!fund) {
    return (
      <section className="fg-view fg-fund" aria-label="모임 통장">
        {form === 'settings' ? (
          <SettingsForm today={today} busy={Boolean(busy)} onSave={saveSettings} onCancel={() => setForm(null)} />
        ) : (
          <div className="fg-box fg-fund-empty">
            <strong>모임 통장을 시작해 볼까요?</strong>
            <p>
              시작일·시작 금액·정기 회비를 정하면 매달 회비와 확정 벌금이 저절로 쌓이고, 지출을 적으면 잔액이 바로 바뀌어요.
              <br />
              실제 돈은 앱 밖 계좌에서 관리하고, 여기서는 장부만 같이 봐요.
            </p>
            <button type="button" className="fg-btn is-primary" onClick={() => setForm('settings')}>통장 시작하기</button>
          </div>
        )}
      </section>
    );
  }

  const editing = form?.edit ? fundState.expenses.find((x) => x.id === form.edit) : null;
  const amountClass = { start: '', fee: 'fg-in', fine: 'fg-fine-num', income: 'fg-in', expense: 'fg-out' };
  const rowActions = (row) => {
    if (row.kind !== 'expense' && row.kind !== 'income') return null;
    const label = row.memo || TYPE_LABEL[row.kind];
    if (confirmDelete === row.id) {
      return (
        <span className="fg-fund-row-actions">
          <button
            type="button"
            className="fg-btn is-danger"
            disabled={Boolean(busy)}
            onClick={() =>
              run('fund-delete', () => deleteFundExpense(groupId, row.id), `${TYPE_LABEL[row.kind]}을 지웠어요.`)
                .then((ok) => ok && setConfirmDelete(null))
            }
          >
            지우기 확인
          </button>
          <button type="button" className="fg-btn" onClick={() => setConfirmDelete(null)}>취소</button>
        </span>
      );
    }
    if (!editMode) return null;
    return (
      <span className="fg-fund-row-actions">
        <button type="button" className="fg-fund-icon" title="고치기" aria-label={`${label} 고치기`} onClick={() => setForm({ edit: row.id })}>
          <PenIcon />
        </button>
        <button type="button" className="fg-fund-icon is-danger" title="지우기" aria-label={`${label} 지우기`} onClick={() => setConfirmDelete(row.id)}>
          <TrashIcon />
        </button>
      </span>
    );
  };
  const renderRow = (row) => (
    <li key={row.id} className={`is-${row.kind}${row.counted === false ? ' is-outside' : ''}`}>
      <time dateTime={row.kind === 'fine' ? row.month : row.date}>{dateText(row)}</time>
      <span className={`fg-fund-tag ${TAGS[row.kind][1]}`}>{TAGS[row.kind][0]}</span>
      <RowText row={row} model={model} actions={rowActions(row)} />
      <span className={`fg-fund-amt ${amountClass[row.kind]}`}>
        {row.kind === 'start' ? num(row.amount) : `${row.kind === 'expense' ? '−' : '+'}${num(row.amount)}`}
      </span>
      <span className="fg-fund-bal" title="이 줄까지 잔액">{row.counted === false ? '잔액 미포함' : num(row.balance)}</span>
    </li>
  );
  const hasExpenses = fundState.expenses.length > 0;
  return (
    <section className="fg-view fg-fund" aria-label="모임 통장">
      <div className="fg-box fg-fund-card">
        <div className="fg-total">
          <div>
            <em>모임 통장 잔액</em>
            <strong className={model.balance < 0 ? 'is-minus' : ''}>{won(model.balance)}</strong>
          </div>
          <span className="fg-fr">
            <button type="button" className="fg-btn is-primary" onClick={() => setForm('add')}>＋ 지출 적기</button>
            <button type="button" className="fg-btn" aria-expanded={form === 'settings'} onClick={() => setForm(form === 'settings' ? null : 'settings')}>
              통장 설정
            </button>
          </span>
        </div>
        <BalanceChart series={series} />
        <p className="fg-formula" aria-label="잔액 계산">
          <span>시작 <b>{num(model.startAmount)}</b></span><i>+</i>
          <span>회비 <b className="fg-in">{num(model.feeTotal)}</b></span><i>+</i>
          <span>벌금 <b className="fg-fine-num">{num(model.fineTotal)}</b></span><i>{model.incomeTotal > 0 ? '+' : '−'}</i>
          {model.incomeTotal > 0 && <><span>수입 <b className="fg-in">{num(model.incomeTotal)}</b></span><i>−</i></>}
          <span>지출 <b className="fg-out">{num(model.expenseTotal)}</b></span>
        </p>
      </div>

      {form === 'settings' && (
        <SettingsForm
          fund={fund}
          currentFee={model.currentFee}
          today={today}
          busy={Boolean(busy)}
          onSave={saveSettings}
          onCancel={() => setForm(null)}
          updatedByName={fund.updatedBy ? nameOf(fund.updatedBy) : ''}
        />
      )}
      {(form === 'add' || editing) && (
        <ExpenseForm
          key={editing?.id || 'new'}
          expense={editing}
          today={today}
          busy={Boolean(busy)}
          onSave={saveExpense}
          onCancel={() => setForm(null)}
        />
      )}

      <div className="fg-box fg-fund-log">
        <div className="fg-line">
          <h3>내역</h3>
          <span className="fg-fr fg-fund-log-meta">
            {hasExpenses && (
              <button
                type="button"
                className="fg-fund-icon fg-fund-pen"
                aria-pressed={editMode}
                aria-label="지출·수입 고치기·지우기"
                title="지출·수입 고치기·지우기"
                onClick={() => { setEditMode(!editMode); setConfirmDelete(null); }}
              >
                <PenIcon />
              </button>
            )}
            <em>최신순 · 벌금은 달마다 묶음</em>
          </span>
        </div>
        <ul>
          {model.rows.map(renderRow)}
          {model.outside.map(renderRow)}
        </ul>
        {model.outside.length > 0 && (
          <p className="fg-hint">시작일({md(model.startDate)}) 전 지출·수입 {model.outside.length}건은 잔액에 넣지 않았어요.</p>
        )}
      </div>
    </section>
  );
}
