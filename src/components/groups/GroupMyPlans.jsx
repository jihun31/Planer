import { useState } from 'react';
import {
  WEEKDAY_NAMES,
  addDays,
  checkInTag,
  countInMonth,
  isDawn,
} from '../../features/tonkatsu/tonkatsuCore.mjs';
import { canCheckInDate } from '../../features/groups/groupSettlement.mjs';
import { canPinFriendPlan, friendPlanInputError } from '../../features/groups/groupWrites.mjs';
import { PLAN_SLOTS } from '../../features/habits/habitCore.mjs';
import { studyMinutesForDate } from '../../features/groups/studyAutoCheckIn.mjs';
import { planItemsOf, planLine } from '../../features/groups/planLabels.mjs';
import {
  addFriendPlan,
  cancelFriendCheckIn,
  cancelFriendRest,
  checkInFriendPlan,
  deleteFriendPlan,
  renameFriendPlan,
  setFriendPlanSlot,
  takeFriendRest,
} from '../../features/groups/groupService';
import GroupMenu from './GroupMenu';

const KINDS = [
  ['Daily', '매일'],
  ['Weekly', '주간'],
  ['Monthly', '월간'],
  ['Routine', '요일'],
  ['Interval', 'N일마다'],
  ['OneTime', '목표'],
];
const millis = (v) => v?.toMillis?.() ?? 0;

/* 하루 계획에 고정: 습관과 같은 구성(켜기 → 오전·오후·저녁 중 한 칸). 버튼 인증 계획에만 보인다. */
function PlanSlotPicker({ value, onChange, disabled }) {
  return (
    <span className="fg-fr">
      <label className="fg-check">
        <input type="checkbox" checked={Boolean(value)} disabled={disabled}
          onChange={(e) => onChange(e.target.checked ? PLAN_SLOTS[0] : '')} />
        하루 계획에 고정 <em>인증할 날마다 하루 계획의 정한 칸에 올라와요</em>
      </label>
      {value && (
        <span className="fg-seg is-small" role="group" aria-label="하루 계획 칸">
          {PLAN_SLOTS.map((slot) => (
            <button key={slot} type="button" aria-pressed={value === slot} disabled={disabled} onClick={() => onChange(slot)}>
              {slot}
            </button>
          ))}
        </span>
      )}
    </span>
  );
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
    planSlot: PLAN_SLOTS[0],
  });
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  // 제한 계획은 기간이 있는 매일·주간·월간에서만 고를 수 있다.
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
        planSlot: form.verifyMode === 'manual' ? form.planSlot : '',
      };
  const error = friendPlanInputError(input);

  const submit = (e) => {
    e.preventDefault();
    if (error || busy) return;
    run('add-plan', () => addFriendPlan(groupId, uid, input, today), '계획을 등록했어요.').then((ok) => ok && onDone());
  };

  return (
    <form className="fg-box fg-addform" onSubmit={submit} aria-label="계획 등록">
      <div className="fg-seg" role="group" aria-label="계획 종류">
        {KINDS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={form.kind === id} onClick={() => set('kind', id)}>
            {label}
          </button>
        ))}
      </div>

      <div className="fg-fr">
        <input
          type="text"
          className="fg-inline-input fg-grow"
          value={form.content}
          maxLength={80}
          placeholder="계획 내용 (예: 매일 공부 2시간, 영단어)"
          onChange={(e) => set('content', e.target.value)}
          aria-label="계획 내용"
        />
      </div>

      {(isLimit || form.kind !== 'Daily') && (
        <div className="fg-fr">
          {isLimit && (
            <label>
              최대 <input type="number" className="fg-inline-input fg-num" min={0} max={50} value={form.limit} onChange={(e) => set('limit', e.target.value)} />회
            </label>
          )}
          {!isLimit && (form.kind === 'Weekly' || form.kind === 'Monthly') && (
            <label>
              목표 <input type="number" className="fg-inline-input fg-num" min={1} max={form.kind === 'Weekly' ? 7 : 31} value={form.count} onChange={(e) => set('count', e.target.value)} />회
            </label>
          )}
          {form.kind === 'Routine' && (
            <span className="fg-days" role="group" aria-label="요일">
              {WEEKDAY_NAMES.map((d) => (
                <label key={d} className="fg-check">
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
              <input type="number" className="fg-inline-input fg-num" min={1} max={365} value={form.interval} onChange={(e) => set('interval', e.target.value)} />일마다
            </label>
          )}
          {form.kind === 'OneTime' && (
            <label>
              마감 <input type="date" className="fg-inline-input" value={form.deadline} onChange={(e) => set('deadline', e.target.value)} />
            </label>
          )}
        </div>
      )}

      {!isLimit && (
        <div className="fg-fr">
          <div className="fg-seg" role="group" aria-label="인증 방법">
            <button type="button" aria-pressed={form.verifyMode === 'manual'} onClick={() => set('verifyMode', 'manual')}>
              ✋ 양심 버튼
            </button>
            <button type="button" aria-pressed={form.verifyMode === 'study'} onClick={() => set('verifyMode', 'study')}>
              ⏱ 학습 기록 자동
            </button>
          </div>
          {form.verifyMode === 'study' && (
            <span className="fg-fr">
              <select
                className="fg-inline-input"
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
                목표 <input type="number" className="fg-inline-input fg-num" min={1} max={1440} value={form.targetMinutes} onChange={(e) => set('targetMinutes', e.target.value)} aria-label="목표 분" />분
              </label>
            </span>
          )}
        </div>
      )}

      {!isLimit && form.verifyMode === 'manual' && (
        <div className="fg-fr">
          <PlanSlotPicker value={form.planSlot} onChange={(slot) => set('planSlot', slot)} />
        </div>
      )}

      {periodKind && (
        <label className="fg-check">
          <input type="checkbox" checked={form.limitOn} onChange={(e) => set('limitOn', e.target.checked)} />
          <em>제한 계획 (N회를 넘기면 벌금)</em>
        </label>
      )}

      <div className="fg-line">
        <span className="fg-fr">
          {form.content && error && <span className="fg-note">{error}</span>}
          <em>등록한 뒤에는 조건을 바꿀 수 없어요(과거 정산 조작 방지).</em>
        </span>
        <span className="fg-fr">
          <button type="button" className="fg-btn" onClick={onDone}>닫기</button>
          <button type="submit" className="fg-btn is-primary" disabled={Boolean(error) || busy}>등록</button>
        </span>
      </div>
    </form>
  );
}

export default function GroupMyPlans({ groupId, uid, detail, learning, run, busy }) {
  const [dateValue, setDateValue] = useState('today');
  const [adding, setAdding] = useState(false);
  const [menuId, setMenuId] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [slotEditId, setSlotEditId] = useState(null);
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
  const items = planItemsOf(me);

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
    const { mark, line } = planLine(me, category, plan, date);
    const tag = checkInTag(me, category, plan, date);
    const records = myRecords(plan.id);
    const beforeStart = date < (plan.created_at || '2000-01-01');
    const isStudyAuto = plan.verifyMode === 'study';
    const canManualCheck = tag !== null && !isStudyAuto && !beforeStart && dateOpen;
    const currentMin = isStudyAuto ? studyMinutes(plan.activityId) : 0;
    const ratio = isStudyAuto ? Math.min(100, Math.round((currentMin / (plan.targetMinutes || 1)) * 100)) : 0;
    const autoRec = records.find((r) => r.source === 'auto');
    const autoText = isStudyAuto ? `${plan.activityName || '전체 학습'} ${plan.targetMinutes}분 자동 인증` : '';

    return (
      <li key={plan.id} className="fg-plan">
        <div className="fg-plan-row">
          <span className="fg-mark">{mark}</span>
          <span className="fg-plan-main">
            <strong>{plan.content}</strong>
            <em>{[line, autoText, plan.planSlot && canPinFriendPlan(plan) ? `📅 ${plan.planSlot}` : ''].filter(Boolean).join(' · ')}</em>
          </span>
          <span className="fg-fr fg-plan-actions">
            {isStudyAuto && !beforeStart && (
              autoRec ? (
                <span className="fg-badge is-live">자동 인증됨 ({autoRec.achievedMinutes}분)</span>
              ) : (
                <span className="fg-progress-wrap">
                  <span className="fg-progress-bar" aria-hidden="true">
                    <span className={`fg-progress-fill ${ratio >= 100 ? 'is-done' : ''}`} style={{ width: `${ratio}%` }} />
                  </span>
                  <em>{currentMin}/{plan.targetMinutes}분</em>
                </span>
              )
            )}
            {canManualCheck && (
              <button
                type="button"
                className="fg-btn is-primary"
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
                className="fg-btn"
                disabled={Boolean(busy)}
                onClick={() => run(plan.id, () => cancelFriendCheckIn(groupId, plan, records.at(-1).id), '인증을 취소했어요.')}
              >
                인증 취소
              </button>
            )}
            <GroupMenu
              open={menuId === plan.id}
              onOpenChange={(v) => setMenuId(v ? plan.id : null)}
              label="⋯"
              ariaLabel={`${plan.content} 더보기`}
              buttonClassName="fg-icon"
            >
              <button
                type="button"
                role="menuitem"
                disabled={Boolean(busy)}
                onClick={() => {
                  setMenuId(null);
                  setConfirmDeleteId(null);
                  setSlotEditId(null);
                  setRenamingId(plan.id);
                  setRenameText(plan.content);
                }}
              >
                이름 수정
              </button>
              {canPinFriendPlan(plan) && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={Boolean(busy)}
                  onClick={() => {
                    setMenuId(null);
                    setRenamingId(null);
                    setConfirmDeleteId(null);
                    setSlotEditId(plan.id);
                  }}
                >
                  하루 계획 칸
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="is-danger"
                disabled={Boolean(busy)}
                onClick={() => {
                  setMenuId(null);
                  setRenamingId(null);
                  setSlotEditId(null);
                  setConfirmDeleteId(plan.id);
                }}
              >
                계획 종료
              </button>
            </GroupMenu>
          </span>
        </div>

        {confirmDeleteId === plan.id && (
          <div className="fg-confirm" role="group" aria-label={`${plan.content} 종료 확인`}>
            <em>'{plan.content}' 계획을 종료할까요? 종료한 계획은 되살릴 수 없어요.</em>
            <span className="fg-fr">
              <button
                type="button"
                className="fg-btn is-danger"
                autoFocus
                disabled={Boolean(busy)}
                onClick={() =>
                  run(plan.id, () => deleteFriendPlan(groupId, plan.id, today), '계획을 종료했어요.').then((ok) => ok && setConfirmDeleteId(null))
                }
              >
                종료 확인
              </button>
              <button type="button" className="fg-btn" disabled={Boolean(busy)} onClick={() => setConfirmDeleteId(null)}>
                취소
              </button>
            </span>
          </div>
        )}

        {slotEditId === plan.id && (
          <div className="fg-confirm" role="group" aria-label={`${plan.content} 하루 계획 칸`}>
            <span className="fg-fr">
              <PlanSlotPicker
                value={plan.planSlot || ''}
                disabled={Boolean(busy)}
                onChange={(slot) => run(plan.id, () => setFriendPlanSlot(groupId, plan, slot),
                  slot ? `하루 계획 ${slot} 칸에 고정했어요.` : '하루 계획 고정을 풀었어요.')}
              />
              <button type="button" className="fg-btn" onClick={() => setSlotEditId(null)}>닫기</button>
            </span>
            <em>칸은 언제든 바꿀 수 있고 벌금 정산에는 영향이 없어요.</em>
          </div>
        )}

        {renamingId === plan.id && (
          <form
            className="fg-confirm"
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = renameText.trim();
              if (!trimmed || trimmed.length > 80 || busy) return;
              run(plan.id, () => renameFriendPlan(groupId, plan.id, trimmed), '계획 이름을 바꿨어요.').then((ok) => ok && setRenamingId(null));
            }}
          >
            <span className="fg-fr">
              <input
                type="text"
                className="fg-inline-input fg-grow"
                value={renameText}
                maxLength={80}
                autoFocus
                onChange={(e) => setRenameText(e.target.value)}
                aria-label="새 이름"
              />
              <button type="submit" className="fg-btn is-primary" disabled={!renameText.trim() || Boolean(busy)}>저장</button>
              <button type="button" className="fg-btn" onClick={() => setRenamingId(null)}>취소</button>
            </span>
            <em>조건을 바꾸려면 이 계획을 종료하고 새 계획을 등록해 주세요.</em>
          </form>
        )}
      </li>
    );
  };

  return (
    <section className="fg-view" aria-label="내 계획">
      <div className="fg-line">
        <div className="fg-seg" role="group" aria-label="인증 날짜">
          <button type="button" aria-pressed={dateValue === 'today'} onClick={() => setDateValue('today')}>
            오늘 {today.slice(5)}
          </button>
          <button type="button" aria-pressed={dateValue === 'yesterday'} onClick={() => setDateValue('yesterday')}>
            어제 {yesterday.slice(5)}
          </button>
        </div>
        <button type="button" className="fg-btn is-primary" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
          ＋ 계획 등록
        </button>
      </div>

      {isDawn() && dateValue === 'today' && (
        <p className="fg-note">🌙 새벽 5시 전이라 어제 날짜 기준으로 인증돼요</p>
      )}
      {dateValue === 'yesterday' && (
        yesterdayOpen
          ? <p className="fg-note">⏰ 낮 12시 정산 전까지 어제 인증을 바꿀 수 있어요</p>
          : <p className="fg-note">🔒 낮 12시 정산이 끝나 어제 인증은 변경할 수 없어요</p>
      )}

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

      {items.length || doneGoals.length ? (
        <div className="fg-box">
          <ul className="fg-mine">
            {items.map(({ category, plan }) => renderRow(category, plan))}
            {doneGoals.map((g) => (
              <li key={g.id} className="fg-plan">
                <div className="fg-plan-row">
                  <span className="fg-mark">🏆</span>
                  <span className="fg-plan-main">
                    <strong>{g.content}</strong>
                    <em>이날 달성한 목표</em>
                  </span>
                  {dateOpen && (
                    <button
                      type="button"
                      className="fg-btn"
                      disabled={Boolean(busy)}
                      onClick={() => run(g.id, () => cancelFriendCheckIn(groupId, g, `${g.id}_${date}`), '목표를 다시 진행 중으로 되돌렸어요.')}
                    >
                      되돌리기
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="fg-muted">
          아직 등록한 계획이 없어요. <strong>＋ 계획 등록</strong>으로 양심 인증이나 타이머 자동 인증 계획을 추가해 보세요.
        </p>
      )}

      <div className="fg-box fg-line fg-rest">
        <span>
          🛌 <strong>휴식권</strong>{' '}
          <em>
            {restToday
              ? `오늘(${today.slice(5)}) 휴식 중이에요`
              : restUsed
                ? '이번 달 휴식권을 이미 사용했어요'
                : '이번 달 1장 남음 · 미인증 벌금만 면제되고 제한 초과는 면제되지 않아요'}
          </em>
        </span>
        {restToday ? (
          <button
            type="button"
            className="fg-btn"
            disabled={Boolean(busy)}
            onClick={() => run('rest', () => cancelFriendRest(groupId, restToday.id), '휴식을 취소했어요.')}
          >
            휴식 취소
          </button>
        ) : restUsed ? null : confirmRest ? (
          <span className="fg-fr" role="group" aria-label="휴식권 사용 확인">
            <em>오늘({today.slice(5)}) 휴식권을 쓸까요?</em>
            <button
              type="button"
              className="fg-btn is-primary"
              autoFocus
              disabled={Boolean(busy)}
              onClick={() =>
                run('rest', () => takeFriendRest(groupId, uid, today), '휴식권을 썼어요. 푹 쉬세요!').then((ok) => ok && setConfirmRest(false))
              }
            >
              휴식 확정
            </button>
            <button type="button" className="fg-btn" disabled={Boolean(busy)} onClick={() => setConfirmRest(false)}>
              취소
            </button>
          </span>
        ) : (
          <button type="button" className="fg-btn" disabled={Boolean(busy)} onClick={() => setConfirmRest(true)}>
            오늘 휴식하기
          </button>
        )}
      </div>
    </section>
  );
}
