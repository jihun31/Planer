import { useState } from 'react';
import { PLAN_CATEGORIES, addDays, progressLine } from '../../features/tonkatsu/tonkatsuCore.mjs';

export default function GroupFriendsStatus({ detail, myUid }) {
  const [dateValue, setDateValue] = useState('today');
  const { today, members, plans, checkIns, views, ledger } = detail;
  const date = dateValue === 'yesterday' ? addDays(today, -1) : today;
  const activeMembers = members.filter((m) => m.status !== 'left');
  const memberNameByUid = Object.fromEntries(members.map((m) => [m.uid || m.id, m.displayName || m.uid || m.id]));

  const recentChanges = [...plans]
    .filter((p) => p.startDate >= addDays(today, -14) || (p.deletedDate && p.deletedDate >= addDays(today, -14)))
    .flatMap((p) => {
      const items = [];
      if (p.startDate >= addDays(today, -14)) {
        items.push({ id: `${p.id}-add`, date: p.startDate, uid: p.ownerId, text: `'${p.content}' 등록` });
      }
      if (p.deletedDate && p.deletedDate >= addDays(today, -14)) {
        items.push({ id: `${p.id}-del`, date: p.deletedDate, uid: p.ownerId, text: `'${p.content}' 종료` });
      }
      return items;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, 12);

  return (
    <div className="fg">
      <div className="tk-toolbar">
        <div className="tk-date">
          <button
            type="button"
            className={dateValue === 'today' ? 'tab-btn tab-active' : 'tab-btn'}
            onClick={() => setDateValue('today')}
          >
            오늘 {today.slice(5)}
          </button>
          <button
            type="button"
            className={dateValue === 'yesterday' ? 'tab-btn tab-active' : 'tab-btn'}
            onClick={() => setDateValue('yesterday')}
          >
            어제 {addDays(today, -1).slice(5)}
          </button>
        </div>
        <span className="fg-muted">그룹 멤버 {activeMembers.length}명의 인증 현황</span>
      </div>

      <div className="fg-friends-grid">
        {activeMembers.map((member) => {
          const uid = member.uid || member.id;
          const view = views[uid] || { completed_goals: [], rest_history: [], exemptions: [] };
          const resting = (view.rest_history || []).includes(date);
          const balance = ledger.byMember[uid]?.balance ?? 0;
          const items = PLAN_CATEGORIES.flatMap((cat) => (view[cat] || []).map((plan) => ({ cat, plan })));
          return (
            <section key={uid} className="fg-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <h3>
                  {member.displayName} {uid === myUid && <span className="fg-muted">(나)</span>}
                </h3>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {resting && <span className="fg-badge is-warn">🛌 휴식</span>}
                  {balance > 0 && <span className="fg-badge is-fine">미납 {balance.toLocaleString()}원</span>}
                </div>
              </div>

              {items.length ? (
                <ul className="fg-friend-plans">
                  {items.map(({ cat, plan }) => {
                    const [mark, text] = progressLine(view, cat, plan, date);
                    const autoRec = checkIns.find((c) => c.planId === plan.id && c.date === date && c.source === 'auto');
                    return (
                      <li key={plan.id}>
                        <span>{mark}</span>
                        <span style={{ flex: 1 }}>
                          <strong>{plan.content}</strong> <span className="fg-muted">{text}</span>
                          {plan.verifyMode === 'study' && (
                            <span className="fg-muted">
                              {' '}· {autoRec ? `자동 ${autoRec.achievedMinutes}분` : `목표 ${plan.targetMinutes}분`}
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="fg-muted">등록된 활성 계획이 없어요.</p>
              )}
            </section>
          );
        })}
      </div>

      {recentChanges.length > 0 && (
        <section className="fg-card">
          <h3>📋 최근 14일 계획 등록·종료 기록</h3>
          <ul className="fg-ledger-list">
            {recentChanges.map((item) => (
              <li key={item.id}>
                <span className="fg-muted">{item.date}</span>
                <strong>{memberNameByUid[item.uid] || item.uid}</strong>
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
