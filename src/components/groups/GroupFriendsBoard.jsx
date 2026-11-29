import { useEffect, useId, useMemo, useState } from 'react';
import { addDays, progressLine } from '../../features/tonkatsu/tonkatsuCore.mjs';
import {
  effectiveMemberPresence,
  formatStudyClock,
  formatStudyMinutes,
  sharedPetOf,
  sortPresenceBoard,
} from '../../features/groups/presenceModel.mjs';
import { planItemsOf, planLine } from '../../features/groups/planLabels.mjs';
import PetArt from '../pet/PetArt';

const DONE_MARKS = new Set(['✅', '☑️', '🏆']);
const MAX_SEGMENTS = 10;

function memberCheckInSummary(view, today) {
  let done = 0;
  let total = 0;
  for (const { category, plan } of planItemsOf(view)) {
    if (category === 'Limit') continue;
    total += 1;
    if (DONE_MARKS.has(progressLine(view, category, plan, today)[0])) done += 1;
  }
  return { done, total };
}

function activityText(presence, resting) {
  if (presence.studying) return null;
  if (resting) return '🛌 휴식권 사용 중';
  return presence.totalSeconds > 0 ? '쉬는 중' : '오늘 기록 전';
}

function MemberFace({ member, pet }) {
  if (pet) {
    return (
      <span className="fg-face" title={`${pet.type.label} ${pet.stage}단계 · ${pet.stageName}`}>
        <PetArt pet={pet.pet} stage={pet.stage} size={76} />
      </span>
    );
  }
  if (member.photoURL) return <img src={member.photoURL} alt="" className="fg-face fg-face-photo" />;
  return (
    <span className="fg-face fg-face-initial" aria-hidden="true">
      {(member.displayName || '?').slice(0, 1)}
    </span>
  );
}

function FriendCard({ entry, isMe, today, checkIns }) {
  const { member, presence, progress, pet, view, balance } = entry;
  const [open, setOpen] = useState(false);
  const [dateValue, setDateValue] = useState('today');
  const detailId = useId();
  const yesterday = addDays(today, -1);
  const date = dateValue === 'yesterday' ? yesterday : today;
  const restingToday = (view.rest_history || []).includes(today);
  const restingOnDate = (view.rest_history || []).includes(date);
  const idle = activityText(presence, restingToday);
  const items = planItemsOf(view);
  const segments = Math.min(progress.total, MAX_SEGMENTS);
  const doneSegments = Math.round(progress.total ? (progress.done / progress.total) * segments : 0);

  return (
    <article className={`fg-fcard ${presence.studying ? 'is-live' : ''}`}>
      <button
        type="button"
        className="fg-open"
        aria-expanded={open}
        aria-controls={detailId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="fg-top">
          <MemberFace member={member} pet={pet} />
          <span className="fg-info">
            <span className="fg-name">
              {member.displayName} {isMe && <small>나</small>}
            </span>
            <span className="fg-clock" aria-label={`${member.displayName} 오늘 공부 시간`}>
              {formatStudyClock(presence.totalSeconds)}
            </span>
            {idle ? (
              <span className="fg-act is-idle">{idle}</span>
            ) : (
              <span className="fg-act">
                <b style={{ background: presence.activityColor || '#6366f1' }} />
                {presence.activityName || '공부 중'}
                <em>{formatStudyMinutes(Math.floor(presence.sessionSeconds / 60))}째</em>
              </span>
            )}
          </span>
        </span>
        <span className="fg-petline">
          {pet ? (
            <>
              <span>{pet.stageName} · {pet.stage}단계</span>
              <span className="fg-steps" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= pet.stage ? 'is-on' : ''} />)}
              </span>
            </>
          ) : (
            <span>펫 정보 없음</span>
          )}
        </span>
        <span className="fg-foot">
          <span className="fg-cert">
            {segments > 0 && (
              <span className="fg-segs" aria-hidden="true">
                {Array.from({ length: segments }, (_, i) => <i key={i} className={i < doneSegments ? 'is-on' : ''} />)}
              </span>
            )}
            <span>{progress.total > 0 ? <>인증 <strong>{progress.done}/{progress.total}</strong></> : '계획 없음'}</span>
          </span>
          {balance > 0 && <span className="fg-badge is-fine">미납 {balance.toLocaleString()}원</span>}
          <span className="fg-chev" aria-hidden="true">▾</span>
        </span>
      </button>

      <div className="fg-detail" id={detailId} hidden={!open}>
        {open && (
          <>
            <div className="fg-seg is-small" role="group" aria-label={`${member.displayName} 계획 날짜`}>
              <button type="button" aria-pressed={dateValue === 'today'} onClick={() => setDateValue('today')}>
                오늘 {today.slice(5)}
              </button>
              <button type="button" aria-pressed={dateValue === 'yesterday'} onClick={() => setDateValue('yesterday')}>
                어제 {yesterday.slice(5)}
              </button>
            </div>
            {restingOnDate && <span className="fg-badge is-warn">🛌 이날 휴식권 사용</span>}
            {items.length ? (
              <ul className="fg-plans">
                {items.map(({ category, plan }) => {
                  const { mark, line } = planLine(view, category, plan, date);
                  const autoRec = plan.verifyMode === 'study'
                    ? checkIns.find((c) => c.planId === plan.id && c.date === date && c.source === 'auto')
                    : null;
                  const study = plan.verifyMode === 'study'
                    ? (autoRec ? `자동 ${autoRec.achievedMinutes}분` : `목표 ${plan.targetMinutes}분`)
                    : '';
                  return (
                    <li key={plan.id}>
                      <span>{mark}</span>
                      <strong>{plan.content}</strong>
                      <em>{[line, study].filter(Boolean).join(' · ')}</em>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="fg-muted">등록된 활성 계획이 없어요.</p>
            )}
          </>
        )}
      </div>
    </article>
  );
}

export default function GroupFriendsBoard({ detail, myUid }) {
  const { today, members, plans, checkIns, views, ledger, presence: presenceList } = detail;
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const board = useMemo(() => {
    const presenceByUid = Object.fromEntries(presenceList.map((p) => [p.uid || p.id, p]));
    const entries = members
      .filter((m) => m.status !== 'left')
      .map((member) => {
        const uid = member.uid || member.id;
        const view = views[uid] || { completed_goals: [], rest_history: [], exemptions: [] };
        return {
          member,
          uid,
          view,
          presence: effectiveMemberPresence(presenceByUid[uid], today, nowMs),
          pet: sharedPetOf(presenceByUid[uid], today),
          progress: memberCheckInSummary(view, today),
          balance: ledger.byMember[uid]?.balance ?? 0,
        };
      });
    return sortPresenceBoard(entries);
  }, [members, presenceList, views, ledger, today, nowMs]);

  const memberNameByUid = Object.fromEntries(members.map((m) => [m.uid || m.id, m.displayName || m.uid || m.id]));
  const since = addDays(today, -14);
  const recentChanges = plans
    .flatMap((p) => {
      const items = [];
      if (p.startDate >= since) items.push({ id: `${p.id}-add`, date: p.startDate, uid: p.ownerId, text: `'${p.content}' 등록` });
      if (p.deletedDate && p.deletedDate >= since) items.push({ id: `${p.id}-del`, date: p.deletedDate, uid: p.ownerId, text: `'${p.content}' 종료` });
      return items;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
    .slice(0, 12);

  const studyingCount = board.filter((x) => x.presence.studying).length;
  const totalGroupMinutes = Math.floor(board.reduce((sum, x) => sum + x.presence.totalSeconds, 0) / 60);

  return (
    <section className="fg-view" aria-label="친구들">
      <div className="fg-sum">
        <span>
          {studyingCount > 0
            ? <b className="is-live">● {studyingCount}명 공부 중</b>
            : '지금 공부 중인 친구 없음'}
        </span>
        <span>오늘({today.slice(5)}) 그룹 누적 <strong>{formatStudyMinutes(totalGroupMinutes)}</strong></span>
      </div>

      <div className="fg-grid">
        {board.map((entry) => (
          <FriendCard key={entry.uid} entry={entry} isMe={entry.uid === myUid} today={today} checkIns={checkIns} />
        ))}
      </div>

      {recentChanges.length > 0 && (
        <details className="fg-box fg-fold">
          <summary>최근 14일 계획 등록·종료 기록</summary>
          <ul className="fg-ledger-list">
            {recentChanges.map((item) => (
              <li key={item.id}>
                <span className="fg-muted">{item.date}</span>
                <strong>{memberNameByUid[item.uid] || item.uid}</strong>
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="fg-hint">
        카드를 누르면 오늘·어제 계획이 펼쳐져요. 시간 관리의 <strong>기록</strong> 탭 타이머를 켜면 자동으로 공부 중으로 표시돼요(통제 탭 타이머는 제외).
        펫을 껐거나 이전 버전을 쓰는 친구는 프로필 사진이나 이름 첫 글자로 보여요.
      </p>
    </section>
  );
}
