import { useState } from 'react';
import { paymentInputError } from '../../features/groups/groupWrites.mjs';
import { cancelFriendPayment, reviewFriendPayment, submitFriendPayment } from '../../features/groups/groupService';

export default function GroupFineLedger({ groupId, fineAmount, uid, detail, run, busy }) {
  const { today, members, payments, ledger } = detail;
  const mySummary = ledger.byMember[uid] || { totalFines: 0, confirmedPaid: 0, pendingPaid: 0, balance: 0 };
  const [amount, setAmount] = useState(() => String(mySummary.balance > 0 ? mySummary.balance : fineAmount));
  const [memo, setMemo] = useState('');

  const memberName = (id) => {
    const m = members.find((x) => (x.uid || x.id) === id);
    return m?.displayName || id;
  };

  const pendingPayments = payments
    .filter((p) => p.status === 'pending')
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const payErr = paymentInputError({ amount: Number(amount), memo });

  const handleSubmitPayment = (e) => {
    e.preventDefault();
    if (payErr || busy) return;
    run(
      'submit-pay',
      () => submitFriendPayment(groupId, { payerUid: uid, amount: Number(amount), date: today, memo }),
      '납부 신고를 등록했어요. 다른 친구가 확인하면 장부에 반영돼요.'
    ).then((ok) => {
      if (ok) setMemo('');
    });
  };

  return (
    <div className="fg">
      <section className="fg-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
          <h3>💸 멤버별 벌금 장부</h3>
          <span className="fg-muted">
            정산 마감 기준일: <strong>{ledger.latestSettled || '-'}</strong> · 1일 미인증 {fineAmount.toLocaleString()}원
          </span>
        </div>

        <table className="fg-table">
          <thead>
            <tr>
              <th>멤버</th>
              <th className="num">누적 벌금</th>
              <th className="num">납부 완료</th>
              <th className="num">확인 대기</th>
              <th className="num">남은 벌금</th>
            </tr>
          </thead>
          <tbody>
            {ledger.summaries.map((row) => (
              <tr key={row.uid}>
                <td>
                  <strong>{row.displayName}</strong>
                  {row.uid === uid && <span className="fg-muted"> (나)</span>}
                  {row.status === 'left' && <span className="fg-muted"> (탈퇴)</span>}
                </td>
                <td className="num">{row.totalFines.toLocaleString()}원</td>
                <td className="num tk-minus">{row.confirmedPaid.toLocaleString()}원</td>
                <td className="num">{row.pendingPaid > 0 ? `${row.pendingPaid.toLocaleString()}원` : '-'}</td>
                <td className={`num ${row.balance > 0 ? 'tk-plus' : ''}`}>
                  <strong>{row.balance.toLocaleString()}원</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {pendingPayments.length > 0 && (
        <section className="fg-card">
          <h3>⏳ 납부 확인 대기 ({pendingPayments.length}건)</h3>
          <p className="fg-muted">실제 송금을 확인한 다른 그룹 멤버가 확인을 눌러 주세요. 본인은 자기 납부를 승인할 수 없어요.</p>
          <ul className="fg-pending-list">
            {pendingPayments.map((p) => {
              const isMine = p.payerUid === uid;
              return (
                <li key={p.id} className="fg-pending-item">
                  <div>
                    <strong>{memberName(p.payerUid)}</strong> ·{' '}
                    <span className="tk-minus">{Number(p.amount).toLocaleString()}원</span>{' '}
                    <span className="fg-muted">({p.date}{p.memo ? ` · ${p.memo}` : ''})</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {isMine ? (
                      <>
                        <span className="fg-badge is-warn">친구 확인 대기 중</span>
                        <button
                          type="button"
                          className="fg-mini-btn fg-danger"
                          disabled={Boolean(busy)}
                          onClick={() => run(p.id, () => cancelFriendPayment(groupId, p.id), '납부 신고를 취소했어요.')}
                        >
                          신고 취소
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-login"
                          disabled={Boolean(busy)}
                          onClick={() =>
                            run(
                              p.id,
                              () => reviewFriendPayment(groupId, p.id, { status: 'confirmed', reviewerUid: uid }),
                              `${memberName(p.payerUid)}님의 납부를 확인했어요.`
                            )
                          }
                        >
                          ✓ 납부 확인
                        </button>
                        <button
                          type="button"
                          className="fg-mini-btn fg-danger"
                          disabled={Boolean(busy)}
                          onClick={() =>
                            run(
                              p.id,
                              () => reviewFriendPayment(groupId, p.id, { status: 'rejected', reviewerUid: uid }),
                              '납부 신고를 반려했어요.'
                            )
                          }
                        >
                          반려
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="fg-card">
        <h3>🧾 내 벌금 납부 신고</h3>
        <p className="fg-muted">
          카카오페이·토스 등 밖에서 송금한 뒤 여기에서 신고하면, 다른 친구가 확인을 눌러 장부에서 차감돼요.
          {mySummary.balance > 0 && ` (현재 남은 벌금: ${mySummary.balance.toLocaleString()}원)`}
        </p>
        <form className="fg-pay-row" onSubmit={handleSubmitPayment}>
          <input
            type="number"
            className="fg-inline-input"
            min={1}
            max={1000000}
            step={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-label="납부 금액"
            placeholder="금액(원)"
            disabled={Boolean(busy)}
          />
          <input
            type="text"
            className="fg-inline-input"
            maxLength={120}
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            aria-label="납부 메모"
            placeholder="메모 (예: 카카오페이 송금)"
            disabled={Boolean(busy)}
          />
          <button type="submit" className="btn btn-login" disabled={Boolean(payErr) || Boolean(busy)}>
            납부 신고
          </button>
        </form>
      </section>

      <section className="fg-card">
        <h3>📒 전체 정산·납부 내역</h3>
        {ledger.entries.length ? (
          <ul className="fg-ledger-list">
            {ledger.entries.slice(0, 60).map((entry) => (
              <li key={entry.id}>
                <span className="fg-muted">{entry.date}</span>
                <strong>{memberName(entry.uid)}</strong>
                <span className={entry.amount > 0 ? 'tk-plus' : 'tk-minus'}>
                  {entry.amount > 0 ? '+' : ''}{entry.amount.toLocaleString()}원
                </span>
                <span>{entry.reason}</span>
                {entry.entryType === 'payment' && (
                  <span className={`fg-badge ${entry.status === 'confirmed' ? 'is-live' : entry.status === 'rejected' ? 'is-fine' : 'is-warn'}`}>
                    {entry.status === 'confirmed'
                      ? `확인됨 (${memberName(entry.confirmedBy)})`
                      : entry.status === 'rejected'
                        ? `반려됨 (${memberName(entry.confirmedBy)})`
                        : '확인 대기'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="fg-muted">아직 정산된 벌금이나 납부 내역이 없어요.</p>
        )}
      </section>
    </div>
  );
}
