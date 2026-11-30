import { useMemo, useState } from 'react';
import { useGroupFund } from '../../features/groups/useGroupFund';
import {
  DEFAULT_FEE,
  MAX_MEMO,
  computeFund,
  feeList,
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

function ExpenseForm({ expense, today, busy, onSave, onCancel }) {
  const [date, setDate] = useState(expense?.date || today);
  const [amountInput, setAmountInput] = useState(amountText(expense?.amount));
  const [memo, setMemo] = useState(expense?.memo || '');
  const input = { date, amount: parseWon(amountInput), memo };
  const error = fundExpenseError(input, today);
  return (
    <form
      className="fg-box fg-fund-form"
      aria-label={expense ? '지출 고치기' : '지출 적기'}
      onSubmit={(e) => {
        e.preventDefault();
        if (!error && !busy) onSave(input);
      }}
    >
      <h3>{expense ? '지출 고치기' : '지출 적기'}</h3>
      <div className="fg-fr fg-fund-fields">
        <label className="fg-field">
          날짜
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="fg-field">
          금액(원)
          <input type="text" inputMode="numeric" className="fg-money" placeholder="38,000" autoFocus={!expense}
            value={amountInput} onChange={(e) => setAmountInput(e.target.value)} />
        </label>
        <label className="fg-field fg-grow">
          메모
          <input type="text" maxLength={MAX_MEMO} placeholder="예: 정기 모임 저녁" value={memo} onChange={(e) => setMemo(e.target.value)} />
        </label>
        <button type="button" className="fg-btn" onClick={onCancel}>취소</button>
        <button type="submit" className="fg-btn is-primary" disabled={Boolean(error) || busy}>저장</button>
      </div>
      {error && amountInput && <p className="fg-hint fg-fund-error">{error}</p>}
    </form>
  );
}

function RowText({ row, model, nameOf }) {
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
  const writer = nameOf(row.createdBy);
  const editor = row.updatedBy && row.updatedBy !== row.createdBy ? nameOf(row.updatedBy) : '';
  return (
    <span>
      {row.memo || '지출'}
      <span className="fg-who"> — {writer} 적음{editor && ` · ${editor} 고침`}</span>
    </span>
  );
}

const TAGS = { start: ['시작', 'is-start'], fee: ['회비', 'is-fee'], fine: ['벌금', 'is-fine'], expense: ['지출', 'is-exp'] };

export default function GroupFund({ groupId, uid, detail, run, busy }) {
  const { today, members, ledger } = detail;
  const fundState = useGroupFund(groupId);
  const { fund } = fundState;
  const [form, setForm] = useState(null); // 'settings' | 'add' | { edit: id }
  const [confirmDelete, setConfirmDelete] = useState(null);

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
      editing ? '지출을 고쳤어요.' : '지출을 적었어요.'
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
  const amountClass = { start: '', fee: 'fg-in', fine: 'fg-fine-num', expense: 'fg-out' };
  const renderRow = (row) => (
    <li key={row.id} className={`is-${row.kind}${row.counted === false ? ' is-outside' : ''}`}>
      <time dateTime={row.kind === 'fine' ? row.month : row.date}>{dateText(row)}</time>
      <span className={`fg-fund-tag ${TAGS[row.kind][1]}`}>{TAGS[row.kind][0]}</span>
      <RowText row={row} model={model} nameOf={nameOf} />
      <span className={`fg-fund-amt ${amountClass[row.kind]}`}>
        {row.kind === 'start' ? num(row.amount) : `${row.kind === 'expense' ? '−' : '+'}${num(row.amount)}`}
      </span>
      <span className="fg-fund-bal" title="이 줄까지 잔액">{row.counted === false ? '잔액 미포함' : num(row.balance)}</span>
      {row.kind === 'expense' && (
        <span className="fg-fr fg-fund-row-actions">
          {confirmDelete === row.id ? (
            <>
              <button
                type="button"
                className="fg-btn is-danger"
                disabled={Boolean(busy)}
                onClick={() =>
                  run('fund-delete', () => deleteFundExpense(groupId, row.id), '지출을 지웠어요.')
                    .then((ok) => ok && setConfirmDelete(null))
                }
              >
                지우기 확인
              </button>
              <button type="button" className="fg-btn" onClick={() => setConfirmDelete(null)}>취소</button>
            </>
          ) : (
            <>
              <button type="button" className="fg-btn" aria-label={`${row.memo || '지출'} 고치기`} onClick={() => setForm({ edit: row.id })}>고치기</button>
              <button type="button" className="fg-btn is-danger" aria-label={`${row.memo || '지출'} 지우기`} onClick={() => setConfirmDelete(row.id)}>지우기</button>
            </>
          )}
        </span>
      )}
    </li>
  );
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
        <p className="fg-formula" aria-label="잔액 계산">
          <span>시작 <b>{num(model.startAmount)}</b></span><i>+</i>
          <span>회비 <b className="fg-in">{num(model.feeTotal)}</b></span><i>+</i>
          <span>벌금 <b className="fg-fine-num">{num(model.fineTotal)}</b></span><i>−</i>
          <span>지출 <b className="fg-out">{num(model.expenseTotal)}</b></span>
          <span>· {md(model.startDate)}부터 · 회비 매월 1일 {won(model.currentFee)} × {model.currentCount}명</span>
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
          <em>최신순 · 벌금은 달마다 묶음</em>
        </div>
        <ul>
          {model.rows.map(renderRow)}
          {model.outside.map(renderRow)}
        </ul>
        {model.outside.length > 0 && (
          <p className="fg-hint">시작일({md(model.startDate)}) 전 지출 {model.outside.length}건은 잔액에 넣지 않았어요.</p>
        )}
      </div>
    </section>
  );
}
