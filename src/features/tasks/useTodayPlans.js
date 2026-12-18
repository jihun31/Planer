import { useEffect, useMemo, useState } from 'react';
import { plannerDate } from '../planner/scheduleTime.mjs';
import { planToggleValue } from '../habits/habitCore.mjs';
import { groupDayPlanAction, groupDayPlanItems } from '../groups/groupDayPlan.mjs';
import { daySlot, duePlans, nextSlotChange, todayPlanItems } from './todayPlans.mjs';

function useNow() {
  const read = value => `${plannerDate(value)} ${daySlot(value)}`;
  const [now, setNow] = useState(() => read(new Date()));
  useEffect(() => {
    let timer;
    const refresh = () => {
      clearTimeout(timer);
      const current = new Date();
      setNow(read(current));
      timer = setTimeout(refresh, nextSlotChange(current) - current);
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return now.split(' ');
}

// 오늘 계획 목록과 완료 저장. 기록·통제 화면 위의 할 일 줄, 다음 활동 창, 타이머 팝업이 같이 쓴다.
// habits·onSetHabitLog: 하루 계획에 고정한 습관. 체크하면 습관 기록(logs)에 저장한다.
// groupPlans·onToggleGroupPlan: 하루 계획에 고정한 친구 그룹 계획. 체크하면 그룹 인증·인증 취소를 한다.
export function useTodayPlans({ tasks, onToggle, habits, onSetHabitLog, uid, groupPlans, onToggleGroupPlan }) {
  const [date, slot] = useNow();
  const groupItems = useMemo(() => (onToggleGroupPlan
    ? groupDayPlanItems({ groups: groupPlans?.groups, dataById: groupPlans?.dataById, uid, date }) : []),
  [onToggleGroupPlan, groupPlans?.groups, groupPlans?.dataById, uid, date]);
  const items = useMemo(() => todayPlanItems(tasks, habits, date, groupItems), [tasks, habits, date, groupItems]);
  const [pendingIds, setPendingIds] = useState(() => new Set());
  const [errorDate, setErrorDate] = useState(null);

  const toggle = async item => {
    setPendingIds(ids => new Set(ids).add(item.key));
    setErrorDate(null);
    try {
      if (item.habit) {
        if (!onSetHabitLog) throw new Error('Habit log is unavailable');
        await onSetHabitLog(item.habit.id, date, planToggleValue(item.habit, date));
      } else if (item.group) {
        const action = groupDayPlanAction(item.group, date);
        if (!action) throw new Error('Group check-in is closed');
        await onToggleGroupPlan(item.group, action, date);
      } else await onToggle(item.task.id, item.checked, item.task);
    } catch {
      setErrorDate(date);
    } finally {
      setPendingIds(ids => {
        const next = new Set(ids);
        next.delete(item.key);
        return next;
      });
    }
  };

  const failed = errorDate === date;
  // 다음 활동 창과 타이머 팝업(다른 창으로 보낸다)에 넘길 값
  const due = useMemo(() => ({
    slot, failed,
    items: duePlans(items, slot).map(item => ({
      key: item.key, title: item.title, slot: item.timeSlot ?? null, earlier: item.earlier, checked: item.checked,
      locked: pendingIds.has(item.key) || Boolean(item.group && !groupDayPlanAction(item.group, date)),
    })),
  }), [items, slot, date, pendingIds, failed]);
  // checked: 바꾸려는 상태. 이미 그 상태거나 저장 중이면 아무것도 하지 않는다.
  const setChecked = (key, checked) => {
    const item = items.find(entry => entry.key === key);
    if (item && item.checked !== checked && !pendingIds.has(key)) toggle(item);
  };
  return { date, items, pendingIds, failed, toggle, due, setChecked };
}
