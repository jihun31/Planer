import { useState } from 'react';
import { paymentInputError } from '../../features/groups/groupWrites.mjs';
import { cancelFriendPayment, reviewFriendPayment, submitFriendPayment } from '../../features/groups/groupService';

export default function GroupFineLedger({ groupId, fineAmount, uid, detail, run, busy }) {
  const { today, members, payments, ledger } = detail;
  const mySummary = ledger.byMember[uid] || { totalFines: 0, confirmedPaid: 0, pendingPaid: 0, balance: 0 };
  const [paying, setPaying] = useState(false);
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
      if (!ok) return;
      setMemo('');
      setPaying(false);
    });
  };

  return (
    <section className="fg-view" aria-label="벌금">
      <div className="fg-box fg-hero">
        <div>
          <em>내 남은 벌금</em>
          <strong className={mySummary.balance > 0 ? 'is-owed' : ''}>{mySummary.balance.toLocaleString()}원</strong>
          <em>
            {ledger.latestSettled ? `${ledger.latestSettled.slice(5)} 정산까지` : '아직 정산 전'} · 하루 미인증 {fineAmount.toLocaleString()}원
            {mySummary.pendingPaid > 0 && ` · 확인 대기 ${mySummary.pendingPaid.toLocaleString()}원`}
          </em>
        </div>
        <button type="button" className="fg-btn is-primary" aria-expanded={paying} onClick={() => setPaying((v) => !v)}>
          납부 신고
        </button>
      </div>

      {paying && (
        <form className="fg-box fg-addform" onSubmit={handleSubmitPayment} aria-label="납부 신고">
          <em>카카오페이·토스 등으로 송금한 뒤 신고하면, 다른 친구가 확인해야 장부에서 차감돼요.</em>
          <div className="fg-fr">
            <input
              type="number"
              className="fg-inline-input fg-amount"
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
              className="fg-inline-input fg-grow"
              maxLength={120}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              aria-label="납부 메모"
              placeholder="메모 (예: 카카오페이 송금)"
              disabled={Boolean(busy)}
            />
            <button type="submit" className="fg-btn is-primary" disabled={Boolean(payErr) || Boolean(busy)}>
              신고하기
            </button>
          </div>
        </form>
      )}

      {pendingPayments.length > 0 && (
        <div className="fg-pending-wrap">
          <em>실제 송금을 확인한 다른 멤버가 확인을 눌러 주세요. 본인은 자기 납부를 승인할 수 없어요.</em>
          {pendingPayments.map((p) => {
            const isMine = p.payerUid === uid;
            return (
              <div key={p.id} className="fg-box fg-pending-item">
                <span>
                  <strong>{memberName(p.payerUid)}</strong> · {Number(p.amount).toLocaleString()}원 납부 확인 요청
                  <br />
                  <em>{p.date?.slice(5)}{p.memo ? ` · ${p.memo}` : ''}</em>
                </span>
                <span className="fg-fr">
                  {isMine ? (
                    <>
                      <span className="fg-badge is-warn">친구 확인 대기 중</span>
                      <button
                        type="button"
                        className="fg-btn"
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
                        className="fg-btn is-primary"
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
                        className="fg-btn is-danger"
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
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="fg-box fg-table-wrap">
        <table className="fg-table">
          <thead>
            <tr>
              <th>멤버</th>
              <th className="num">누적</th>
              <th className="num">납부</th>
              <th className="num">대기</th>
              <th className="num">남은 벌금</th>
            </tr>
          </thead>
          <tbody>
            {ledger.summaries.map((row) => (
              <tr key={row.uid}>
                <td>
                  <strong>{row.displayName}</strong>
                  {row.uid === uid && <em> 나</em>}
                  {row.status === 'left' && <em> (탈퇴)</em>}
                </td>
                <td className="num">{row.totalFines.toLocaleString()}원</td>
                <td className="num">{row.confirmedPaid.toLocaleString()}원</td>
                <td className="num">{row.pendingPaid > 0 ? `${row.pendingPaid.toLocaleString()}원` : '-'}</td>
                <td className={`num ${row.balance > 0 ? 'is-owed' : ''}`}>
                  <strong>{row.balance.toLocaleString()}원</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <details className="fg-box fg-fold">
        <summary>전체 정산·납부 내역</summary>
        {ledger.entries.length ? (
          <ul className="fg-ledger-list">
            {ledger.entries.slice(0, 60).map((entry) => (
              <li key={entry.id}>
                <span className="fg-muted">{entry.date}</span>
                <strong>{memberName(entry.uid)}</strong>
                <span className={entry.amount > 0 ? 'is-owed' : 'is-paid'}>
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
      </details>
    </section>
  );
}
