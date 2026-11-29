import { useEffect, useMemo, useState } from 'react';
import { PLAN_CATEGORIES, progressLine } from '../../features/tonkatsu/tonkatsuCore.mjs';
import {
  effectiveMemberPresence,
  formatStudyClock,
  formatStudyMinutes,
  sortPresenceBoard,
} from '../../features/groups/presenceModel.mjs';

function memberCheckInSummary(view, today) {
  if (!view) return { done: 0, total: 0 };
  let done = 0;
  let total = 0;
  for (const cat of PLAN_CATEGORIES) {
    if (cat === 'Limit') continue;
    for (const plan of view[cat] || []) {
      total += 1;
      const [mark] = progressLine(view, cat, plan, today);
      if (mark === '✅' || mark === '☑️' || mark === '🏆') done += 1;
    }
  }
  return { done, total };
}

export default function GroupStudyBoard({ members, presenceList, views, today, myUid }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const board = useMemo(() => {
    const presenceByUid = Object.fromEntries(presenceList.map((p) => [p.uid || p.id, p]));
    const activeMembers = members.filter((m) => m.status !== 'left');
    const entries = activeMembers.map((member) => {
      const uid = member.uid || member.id;
      return {
        member,
        uid,
        presence: effectiveMemberPresence(presenceByUid[uid], today, nowMs),
        progress: memberCheckInSummary(views[uid], today),
        resting: (views[uid]?.rest_history || []).includes(today),
      };
    });
    return sortPresenceBoard(entries);
  }, [members, presenceList, views, today, nowMs]);

  const studyingCount = board.filter((x) => x.presence.studying).length;
  const totalGroupMinutes = Math.floor(board.reduce((sum, x) => sum + x.presence.totalSeconds, 0) / 60);

  return (
    <div className="fg">
      <div className="fg-board-summary">
        <div>
          <strong>🔥 실시간 공부 현황</strong>{' '}
          <span className={`fg-badge ${studyingCount > 0 ? 'is-live' : ''}`}>
            {studyingCount > 0 ? `🟢 ${studyingCount}명 공부 중` : '💤 지금 공부 중인 친구 없음'}
          </span>
        </div>
        <span className="fg-muted">
          오늘({today.slice(5)}) 그룹 누적 공부 <strong>{formatStudyMinutes(totalGroupMinutes)}</strong>
        </span>
      </div>

      <div className="fg-board-grid">
        {board.map(({ member, uid, presence, progress, resting }) => {
          const isMe = uid === myUid;
          const initial = (member.displayName || '?').slice(0, 1);
          return (
            <article key={uid} className={`fg-study-card ${presence.studying ? 'is-studying' : ''}`}>
              <div className="fg-study-top">
                {member.photoURL ? (
                  <img src={member.photoURL} alt="" className="fg-avatar" />
                ) : (
                  <span className="fg-avatar" aria-hidden="true">{initial}</span>
                )}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="fg-study-name">
                    {member.displayName} {isMe && <span className="fg-muted">(나)</span>}
                  </div>
                  <div className="fg-muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className={`fg-live-dot ${presence.studying ? 'is-on' : ''}`} />
                    {presence.studying ? '공부 중' : resting ? '휴식권 사용 중' : '휴식 · 대기'}
                  </div>
                </div>
              </div>

              <div className="fg-clock" aria-label={`${member.displayName} 오늘 공부 시간`}>
                {formatStudyClock(presence.totalSeconds)}
              </div>

              {presence.studying ? (
                <div className="fg-activity-tag">
                  <span className="fg-color-dot" style={{ background: presence.activityColor || '#6366f1' }} />
                  {presence.activityName || '공부 중'}
                  <span className="fg-muted">({formatStudyMinutes(Math.floor(presence.sessionSeconds / 60))}째)</span>
                </div>
              ) : (
                <div className="fg-muted">
                  {presence.totalSeconds > 0
                    ? `오늘 ${formatStudyMinutes(Math.floor(presence.totalSeconds / 60))} 기록`
                    : '아직 오늘 공부 기록이 없어요'}
                </div>
              )}

              <div className="fg-study-foot">
                <span>오늘 계획 인증</span>
                <strong>{progress.total > 0 ? `${progress.done} / ${progress.total}` : '계획 없음'}</strong>
              </div>
            </article>
          );
        })}
      </div>

      <p className="fg-muted">
        시간 관리의 <strong>기록</strong> 탭 타이머를 켜면 자동으로 공부 중으로 표시돼요. 통제 탭(휴식·딴짓) 타이머는 표시되지 않아요.
      </p>
    </div>
  );
}
