import { useState } from 'react';
import {
  LIMIT_PERIOD_KR,
  PLAN_CATEGORIES,
  WEEKDAY_NAMES,
  addDays,
  checkInTag,
  countInMonth,
  isDawn,
  progressLine,
} from '../../features/tonkatsu/tonkatsuCore.mjs';
import { canCheckInDate } from '../../features/groups/groupSettlement.mjs';
import { friendPlanInputError } from '../../features/groups/groupWrites.mjs';
import { studyMinutesForDate } from '../../features/groups/studyAutoCheckIn.mjs';
import {
  addFriendPlan,
  cancelFriendCheckIn,
  cancelFriendRest,
  checkInFriendPlan,
  deleteFriendPlan,
  renameFriendPlan,
  takeFriendRest,
} from '../../features/groups/groupService';

const TITLES = {
  Daily: '🌞 매일',
  Routine: '🔄 요일',
  Weekly: '📅 주간',
  Monthly: '🗓️ 월간',
  Interval: '🔁 반복',
  OneTime: '🎯 목표',
  Limit: '🚫 제한',
};
const millis = (v) => v?.toMillis?.() ?? 0;

function planDetail(plan) {
  if (plan.category === 'Weekly') return `주 ${plan.count}회`;
  if (plan.category === 'Monthly') return `월 ${plan.count}회`;
  if (plan.category === 'Routine') return `${(plan.days || []).join('')}요일`;
  if (plan.category === 'Interval') return `${plan.interval}일마다`;
  if (plan.category === 'OneTime') return `${plan.deadline}까지`;
  if (plan.category === 'Limit') return `${LIMIT_PERIOD_KR[plan.period]} ${plan.limit}회 이하`;
  return '';
}

function AddFriendPlanForm({ groupId, uid, today, activities, onDone, run, busy }) {
  const activeActivities = (activities || []).filter((a) => !a.archived);
  const [form, setForm] = useState({
    kind: 'Daily',
    content: '',
    count: 3,
    limit: 2,
    limitOn: false,
    days: [],
    interval: 3,
    deadline: addDays(today, 7),
    verifyMode: 'manual',
    targetMinutes: 60,
    activityId: '',
  });
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const periodKind = ['Daily', 'Weekly', 'Monthly'].includes(form.kind);
  const isLimit = periodKind && form.limitOn;
  const selectedAct = activeActivities.find((a) => a.id === form.activityId);

  const input = isLimit
    ? {
        category: 'Limit',
        content: form.content,
        verifyMode: 'manual',
        period: { Daily: 'day', Weekly: 'week', Monthly: 'month' }[form.kind],
        limit: Number(form.limit),
      }
    : {
        category: form.kind,
        content: form.content,
        verifyMode: form.verifyMode,
        targetMinutes: form.verifyMode === 'study' ? Number(form.targetMinutes) : undefined,
        activityId: form.verifyMode === 'study' ? (form.activityId || null) : undefined,
        activityName: form.verifyMode === 'study' ? (selectedAct?.name || '전체 학습') : undefined,
        count: Number(form.count),
        days: form.days,
        interval: Number(form.interval),
        deadline: form.deadline,
      };
  const error = friendPlanInputError(input);

  const submit = (e) => {
    e.preventDefault();
    if (error || busy) return;
    run('add-plan', () => addFriendPlan(groupId, uid, input, today), '계획을 등록했어요.').then((ok) => ok && onDone());
  };

  return (
    <form className="tk-add" onSubmit={submit}>
      <div className="tk-add-row">
        <select value={form.kind} onChange={(e) => set('kind', e.target.value)} aria-label="계획 종류">
          <option value="Daily">매일</option>
          <option value="Weekly">주간</option>
          <option value="Monthly">월간</option>
          <option value="Routine">요일</option>
          <option value="Interval">N일마다</option>
          <option value="OneTime">목표 (마감일)</option>
        </select>
        <input
          value={form.content}
          maxLength={80}
          placeholder="계획 내용 (예: 매일 공부 2시간, 영단어)"
          onChange={(e) => set('content', e.target.value)}
          aria-label="계획 내용"
        />
      </div>

      <div className="tk-add-row">
        {periodKind && (
          <label className="tk-check">
            <input type="checkbox" checked={form.limitOn} onChange={(e) => set('limitOn', e.target.checked)} />
            제한 (N회 넘기면 벌금)
          </label>
        )}
        {isLimit && (
          <label>
            최대 <input type="number" min={0} max={50} value={form.limit} onChange={(e) => set('limit', e.target.value)} />회
          </label>
        )}
        {!isLimit && (form.kind === 'Weekly' || form.kind === 'Monthly') && (
          <label>
            목표 <input type="number" min={1} max={form.kind === 'Weekly' ? 7 : 31} value={form.count} onChange={(e) => set('count', e.target.value)} />회
          </label>
        )}
        {form.kind === 'Routine' && (
          <span className="tk-days">
            {WEEKDAY_NAMES.map((d) => (
              <label key={d} className="tk-check tk-day">
                <input
                  type="checkbox"
                  checked={form.days.includes(d)}
                  onChange={(e) => set('days', e.target.checked ? [...form.days, d] : form.days.filter((x) => x !== d))}
                />
                {d}
              </label>
            ))}
          </span>
        )}
        {form.kind === 'Interval' && (
          <label>
            <input type="number" min={1} max={365} value={form.interval} onChange={(e) => set('interval', e.target.value)} />일마다
          </label>
        )}
        {form.kind === 'OneTime' && (
          <label>
            마감 <input type="date" value={form.deadline} onChange={(e) => set('deadline', e.target.value)} />
          </label>
        )}
      </div>

      {!isLimit && (
        <div className="tk-add-row">
          <label className="tk-check">
            <input
              type="radio"
              name="fg-verify-mode"
              checked={form.verifyMode === 'manual'}
              onChange={() => set('verifyMode', 'manual')}
            />
            양심 버튼 인증
          </label>
          <label className="tk-check">
            <input
              type="radio"
              name="fg-verify-mode"
              checked={form.verifyMode === 'study'}
              onChange={() => set('verifyMode', 'study')}
            />
            ⏱️ 타이머·학습 기록 자동 인증
          </label>
          {form.verifyMode === 'study' && (
            <>
              <select
                value={form.activityId}
                onChange={(e) => set('activityId', e.target.value)}
                aria-label="연동할 학습 활동"
              >
                <option value="">전체 학습 시간</option>
                {activeActivities.map((act) => (
                  <option key={act.id} value={act.id}>{act.name}</option>
                ))}
              </select>
              <label>
                목표 <input type="number" min={1} max={1440} value={form.targetMinutes} onChange={(e) => set('targetMinutes', e.target.value)} />분
              </label>
            </>
          )}
        </div>
      )}

      <div className="tk-add-row">
        {form.content && error && <span className="tk-note">{error}</span>}
        <span className="fg-muted">등록 후 조건은 바꿀 수 없어요(과거 정산 조작 방지).</span>
        <button type="submit" className="btn btn-login" disabled={Boolean(error) || busy}>등록</button>
        <button type="button" className="btn-signout" onClick={onDone}>닫기</button>
      </div>
    </form>
  );
}

export default function GroupMyPlans({ groupId, uid, detail, learning, run, busy }) {
  const [dateValue, setDateValue] = useState('today');
  const [adding, setAdding] = useState(false);
  const [renamingId, setRenamingId] = useState(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [confirmRest, setConfirmRest] = useState(false);

  const { today, nowMs, views, checkIns, offDays } = detail;
  const yesterday = addDays(today, -1);
  const yesterdayOpen = canCheckInDate(yesterday, nowMs);
  const date = dateValue === 'yesterday' ? yesterday : today;
  const dateOpen = canCheckInDate(date, nowMs);
  const me = views[uid] || { completed_goals: [], rest_history: [], exemptions: [] };

  const myRecords = (planId) =>
    checkIns
      .filter((c) => c.planId === planId && c.date === date && c.ownerId === uid)
      .sort((a, b) => millis(a.createdAt) - millis(b.createdAt));

  const restToday = offDays.find((o) => o.ownerId === uid && o.type === 'rest' && o.date === today);
  const restUsed = countInMonth(me.rest_history || [], today) > 0;
  const doneGoals = (me.completed_goals || []).filter((g) => g.completed_at === date);
  const sections = PLAN_CATEGORIES.map((c) => [c, me[c] || []]).filter(([, list]) => list.length);

  const studyMinutes = (activityId) =>
    studyMinutesForDate({
      blocks: learning?.blocks || [],
      history: learning?.history || [],
      activities: learning?.activities || [],
      date,
      now: Math.max(nowMs, Date.now()),
      activityId: activityId || null,
    });

  const renderRow = (category, plan) => {
    const [mark, text] = progressLine(me, category, plan, date);
    const tag = checkInTag(me, category, plan, date);
    const records = myRecords(plan.id);
    const beforeStart = date < (plan.created_at || '2000-01-01');
    const isStudyAuto = plan.verifyMode === 'study';
    const canManualCheck = tag !== null && !isStudyAuto && !beforeStart && dateOpen;
    const currentMin = isStudyAuto ? studyMinutes(plan.activityId) : 0;
    const ratio = isStudyAuto ? Math.min(100, Math.round((currentMin / (plan.targetMinutes || 1)) * 100)) : 0;
    const autoRec = records.find((r) => r.source === 'auto');

    return (
      <li key={plan.id} className="tk-plan">
        <span className="tk-mark">{mark}</span>
        <span className="tk-plan-main">
          <strong>{plan.content}</strong>{' '}
          <span className="tk-muted">{planDetail(plan)} {text}</span>
          {isStudyAuto && (
            <>
              {' '}
              <span className="fg-badge is-auto">
                ⏱️ {plan.activityName || '전체 학습'} {plan.targetMinutes}분 자동
              </span>
            </>
          )}
        </span>

        <span className="tk-actions">
          {isStudyAuto && !beforeStart && (
            autoRec ? (
              <span className="fg-badge is-live">자동 인증됨 ({autoRec.achievedMinutes}분)</span>
            ) : (
              <span className="fg-progress-wrap">
                <span className="fg-progress-bar" aria-hidden="true">
                  <span className={`fg-progress-fill ${ratio >= 100 ? 'is-done' : ''}`} style={{ width: `${ratio}%` }} />
                </span>
                <span className="fg-muted">{currentMin}/{plan.targetMinutes}분</span>
              </span>
            )
          )}
          {canManualCheck && (
            <button
              type="button"
              className="btn btn-login"
              disabled={Boolean(busy)}
              onClick={() =>
                run(
                  plan.id,
                  () => checkInFriendPlan(groupId, plan, uid, date),
                  category === 'OneTime' ? '🎉 목표를 달성했어요!' : '인증했어요.'
                )
              }
            >
              {category === 'Limit' ? '+1 기록' : '인증'}
            </button>
          )}
          {records.length > 0 && !isStudyAuto && dateOpen && (
            <button
              type="button"
              className="btn-signout"
              disabled={Boolean(busy)}
              onClick={() => run(plan.id, () => cancelFriendCheckIn(groupId, plan, records.at(-1).id), '인증을 취소했어요.')}
            >
              취소
            </button>
          )}
          <button
            type="button"
            className="tk-icon"
            title="이름 수정"
            aria-label={`${plan.content} 이름 수정`}
            disabled={Boolean(busy)}
            onClick={() => {
              if (renamingId === plan.id) setRenamingId(null);
              else { setRenamingId(plan.id); setRenameText(plan.content); }
            }}
          >
            ✏️
          </button>
          {confirmDeleteId === plan.id ? (
            <>
              <button
                type="button"
                className="fg-mini-btn fg-danger"
                disabled={Boolean(busy)}
                onClick={() =>
                  run(plan.id, () => deleteFriendPlan(groupId, plan.id, today), '계획을 종료했어요.').then((ok) => ok && setConfirmDeleteId(null))
                }
              >
                종료 확인
              </button>
              <button type="button" className="fg-mini-btn" disabled={Boolean(busy)} onClick={() => setConfirmDeleteId(null)}>
                취소
              </button>
            </>
          ) : (
            <button
              type="button"
              className="tk-icon"
              title="계획 종료"
              aria-label={`${plan.content} 계획 종료`}
              disabled={Boolean(busy)}
              onClick={() => { setRenamingId(null); setConfirmDeleteId(plan.id); }}
            >
              🗑
            </button>
          )}
        </span>

        {renamingId === plan.id && (
          <form
            className="tk-add tk-edit"
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = renameText.trim();
              if (!trimmed || trimmed.length > 80 || busy) return;
              run(plan.id, () => renameFriendPlan(groupId, plan.id, trimmed), '계획 이름을 바꿨어요.').then((ok) => ok && setRenamingId(null));
            }}
          >
            <div className="tk-add-row">
              <input value={renameText} maxLength={80} onChange={(e) => setRenameText(e.target.value)} aria-label="새 이름" />
              <button type="submit" className="btn btn-login" disabled={!renameText.trim() || Boolean(busy)}>저장</button>
              <button type="button" className="btn-signout" onClick={() => setRenamingId(null)}>취소</button>
            </div>
            <span className="fg-muted">조건을 바꾸려면 이 계획을 종료하고 새 계획을 등록해 주세요.</span>
          </form>
        )}
      </li>
    );
  };

  return (
    <div className="tk">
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
            어제 {yesterdayOpen ? '(12시 전 인증 가능)' : '(정산 마감됨)'}
          </button>
          {isDawn() && dateValue === 'today' && (
            <span className="tk-note">🌙 새벽 5시 전이라 어제 날짜 기준으로 인증돼요</span>
          )}
          {dateValue === 'yesterday' && !yesterdayOpen && (
            <span className="tk-note">🔒 낮 12시 정산이 끝나 어제 인증은 변경할 수 없어요</span>
          )}
        </div>
        <button type="button" className="btn btn-login" onClick={() => setAdding((v) => !v)}>
          + 계획 등록
        </button>
      </div>

      {adding && (
        <AddFriendPlanForm
          groupId={groupId}
          uid={uid}
          today={today}
          activities={learning?.activities || []}
          run={run}
          busy={Boolean(busy)}
          onDone={() => setAdding(false)}
        />
      )}

      {!sections.length && (
        <p className="fg-muted">
          아직 등록한 계획이 없어요. <strong>+ 계획 등록</strong>으로 양심 인증이나 타이머 자동 인증 계획을 추가해 보세요.
        </p>
      )}

      {sections.map(([category, list]) => (
        <section key={category} className="tk-section">
          <h3>{TITLES[category]}</h3>
          <ul className="tk-list">{list.map((p) => renderRow(category, p))}</ul>
        </section>
      ))}

      {doneGoals.length > 0 && (
        <section className="tk-section">
          <h3>🏆 이날 달성한 목표</h3>
          <ul className="tk-list">
            {doneGoals.map((g) => (
              <li key={g.id} className="tk-plan">
                <span className="tk-mark">🏆</span>
                <span className="tk-plan-main"><strong>{g.content}</strong></span>
                {dateOpen && (
                  <span className="tk-actions">
                    <button
                      type="button"
                      className="btn-signout"
                      disabled={Boolean(busy)}
                      onClick={() => run(g.id, () => cancelFriendCheckIn(groupId, g, `${g.id}_${date}`), '목표를 다시 진행 중으로 되돌렸어요.')}
                    >
                      되돌리기
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="tk-side">
        <section className="tk-card">
          <h3>🛌 휴식권 (월 1회)</h3>
          {restToday ? (
            <>
              <p>오늘({today}) 휴식 중이에요.</p>
              <button
                type="button"
                className="btn-signout"
                disabled={Boolean(busy)}
                onClick={() => run('rest', () => cancelFriendRest(groupId, restToday.id), '휴식을 취소했어요.')}
              >
                휴식 취소
              </button>
            </>
          ) : restUsed ? (
            <p className="fg-muted">이번 달 휴식권을 이미 사용했어요.</p>
          ) : confirmRest ? (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="fg-muted">오늘({today}) 휴식권을 쓸까요?</span>
              <button
                type="button"
                className="btn btn-login"
                disabled={Boolean(busy)}
                onClick={() =>
                  run('rest', () => takeFriendRest(groupId, uid, today), '휴식권을 썼어요. 푹 쉬세요!').then((ok) => ok && setConfirmRest(false))
                }
              >
                휴식 확정
              </button>
              <button type="button" className="btn-signout" disabled={Boolean(busy)} onClick={() => setConfirmRest(false)}>
                취소
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-login"
              disabled={Boolean(busy)}
              onClick={() => setConfirmRest(true)}
            >
              오늘 휴식하기
            </button>
          )}
          <p className="fg-muted">휴식일은 미인증 벌금을 면제해 줘요(제한 계획 초과는 제외).</p>
        </section>
      </div>
    </div>
  );
}
