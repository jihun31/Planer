import { useEffect, useId, useMemo, useState } from 'react';
import { addDays, progressLine } from '../../features/tonkatsu/tonkatsuCore.mjs';
import {
  effectiveMemberPresence,
  formatStudyClock,
  formatStudyMinutes,
  friendSwatch,
  sharedPetOf,
  sharedWeekOf,
  sortPresenceBoard,
  swatchBackground,
} from '../../features/groups/presenceModel.mjs';
import { markOrder } from '../../features/groups/fineChart.mjs';
import { planItemsOf, planLine } from '../../features/groups/planLabels.mjs';
import PetArt from '../pet/PetArt';

const DONE_MARKS = new Set(['✅', '☑️', '🏆']);
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const BAR_HEIGHT = 46;

const weekdayOf = (date) => WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];

/** 'H:MM'(1시간 이상) 또는 'N분' — 오늘 누적 막대 조각 안의 짧은 글자 */
function shortMinutes(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}` : `${m}분`;
}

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
        <PetArt pet={pet.pet} stage={pet.stage} size={72} />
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

function WeekBars({ week, color, maxDay }) {
  if (!week.minutes) {
    return (
      <span className="fg-week">
        <span className="fg-week-empty">
          {week.legacy ? <>이전 버전을 쓰고 있어서<br />지난 기록이 아직 없어요</> : '지난 기록이 아직 없어요'}
        </span>
      </span>
    );
  }
  const last = week.minutes.length - 1;
  const sum = week.minutes.reduce((a, b) => a + b, 0);
  return (
    <span className="fg-week">
      <span className="fg-week-h">
        <span>최근 7일</span>
        <span>합계 <strong>{formatStudyMinutes(sum)}</strong></span>
      </span>
      <span className="fg-bars">
        {week.minutes.map((m, j) => (
          <i
            key={week.dates[j]}
            title={`${week.dates[j].slice(5)} (${weekdayOf(week.dates[j])}) · ${formatStudyMinutes(m)}`}
            style={{
              height: `${Math.max(2, Math.round((m / maxDay) * BAR_HEIGHT))}px`,
              background: j === last ? color : `color-mix(in srgb, ${color} 32%, #fff)`,
            }}
          />
        ))}
      </span>
      <span className="fg-days" aria-hidden="true">
        {week.dates.map((d, j) => (
          <span key={d} className={j === last ? 'is-today' : ''}>{j === last ? '오늘' : weekdayOf(d)}</span>
        ))}
      </span>
    </span>
  );
}

function FriendCard({ entry, isMe, today, checkIns, maxDay }) {
  const { member, presence, progress, pet, view, week, swatch } = entry;
  const [open, setOpen] = useState(false);
  const [dateValue, setDateValue] = useState('today');
  const detailId = useId();
  const yesterday = addDays(today, -1);
  const date = dateValue === 'yesterday' ? yesterday : today;
  const restingToday = (view.rest_history || []).includes(today);
  const restingOnDate = (view.rest_history || []).includes(date);
  const idle = activityText(presence, restingToday);
  const items = planItemsOf(view);
  const allDone = progress.total > 0 && progress.done === progress.total;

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
        <WeekBars week={week} color={swatch.color} maxDay={maxDay} />
        <span className="fg-foot">
          {items.length ? (
            <span className="fg-marks">
              {items.map(({ category, plan }) => {
                const { mark, line } = planLine(view, category, plan, today);
                return <span key={plan.id} title={`${plan.content} · ${line}`}>{mark}</span>;
              })}
            </span>
          ) : (
            <span className="fg-muted">계획 없음</span>
          )}
          {restingToday ? (
            <span className="fg-badge is-warn">휴식권</span>
          ) : allDone ? (
            <span className="fg-badge is-live">오늘 인증 끝</span>
          ) : null}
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
  const { today, members, plans, checkIns, views, presence: presenceList } = detail;
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 색은 순위가 아니라 사람에 고정: 벌금 그래프와 같은 가입 순서(탈퇴한 멤버 포함)로 정한다.
  const colorOrder = useMemo(() => markOrder(members), [members]);

  const board = useMemo(() => {
    const presenceByUid = Object.fromEntries(presenceList.map((p) => [p.uid || p.id, p]));
    const entries = members
      .filter((m) => m.status !== 'left')
      .map((member) => {
        const uid = member.uid || member.id;
        const view = views[uid] || { completed_goals: [], rest_history: [], exemptions: [] };
        const presence = effectiveMemberPresence(presenceByUid[uid], today, nowMs);
        return {
          member,
          uid,
          view,
          presence,
          swatch: friendSwatch(colorOrder.indexOf(uid)),
          week: sharedWeekOf(presenceByUid[uid], today, Math.floor(presence.totalSeconds / 60)),
          pet: sharedPetOf(presenceByUid[uid], today),
          progress: memberCheckInSummary(view, today),
        };
      });
    return sortPresenceBoard(entries);
  }, [members, presenceList, views, today, nowMs, colorOrder]);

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
  const totalSeconds = board.reduce((sum, x) => sum + x.presence.totalSeconds, 0);
  const totalGroupMinutes = Math.floor(totalSeconds / 60);
  const shares = board
    .filter((x) => x.presence.totalSeconds > 0)
    .sort((a, b) => b.presence.totalSeconds - a.presence.totalSeconds);
  const shareText = (x) => {
    const minutes = Math.floor(x.presence.totalSeconds / 60);
    return `${x.member.displayName} ${formatStudyMinutes(minutes)} (${Math.round((x.presence.totalSeconds / totalSeconds) * 100)}%)`;
  };
  const maxDay = Math.max(1, ...board.flatMap((x) => x.week.minutes || []));
  const cols = board.length <= 4 ? Math.max(1, board.length) : 3;

  return (
    <section className="fg-view fg-friends" aria-label="친구들">
      <div className="fg-box fg-head">
        <div className="fg-headline">
          <span>오늘({today.slice(5)}) 그룹 누적 <strong>{formatStudyMinutes(totalGroupMinutes)}</strong></span>
          {studyingCount > 0
            ? <b className="is-live">● {studyingCount}명 공부 중</b>
            : <span className="fg-muted">지금 공부 중인 친구 없음</span>}
        </div>
        <div
          className="fg-stack"
          role="img"
          aria-label={shares.length ? `오늘 친구별 공부 시간: ${shares.map(shareText).join(', ')}` : '오늘 아직 공부 기록이 없어요'}
        >
          {shares.map((x) => (
            <i
              key={x.uid}
              title={shareText(x)}
              style={{ flex: `${x.presence.totalSeconds / totalSeconds} 1 0`, background: swatchBackground(x.swatch) }}
            >
              {x.member.displayName} {shortMinutes(Math.floor(x.presence.totalSeconds / 60))}
            </i>
          ))}
        </div>
      </div>

      <div className="fg-grid" style={{ '--fg-cols': cols }}>
        {board.map((entry) => (
          <FriendCard
            key={entry.uid}
            entry={entry}
            isMe={entry.uid === myUid}
            today={today}
            checkIns={checkIns}
            maxDay={maxDay}
          />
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
