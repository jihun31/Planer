import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { groupDayPlanAction } from '../../features/groups/groupDayPlan.mjs';
import { useTodayPlans } from '../../features/tasks/useTodayPlans';

function useFittingCount(measureRef, items) {
  const [count, setCount] = useState(0);
  useLayoutEffect(() => {
    const row = measureRef.current;
    if (!row) return;
    // 접힌 한 줄에 들어갈 항목을 실제 글자 너비와 버튼 너비로 계산한다.
    const children = Array.from(row.children);
    const more = children.pop();

    const measure = () => {
      const available = row.getBoundingClientRect().width;
      const gap = parseFloat(getComputedStyle(row).columnGap);
      const widths = children.map(item => item.getBoundingClientRect().width + gap);
      const total = widths.reduce((sum, width) => sum + width, 0) - gap;
      if (total <= available) {
        setCount(children.length);
        return;
      }

      const buttonWidth = more.getBoundingClientRect().width;
      const digits = String(children.length).length;
      const digitWidth = more.firstElementChild.getBoundingClientRect().width / digits;
      let used = 0;
      let nextCount = 0;
      for (const width of widths) {
        used += width;
        const remainingDigits = String(children.length - nextCount - 1).length;
        if (used + buttonWidth - (digits - remainingDigits) * digitWidth > available) break;
        nextCount++;
      }
      setCount(nextCount);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    for (const item of row.children) observer.observe(item);
    return () => observer.disconnect();
  }, [measureRef, items]);
  return count;
}

function ReminderItem({ item, measuring, pending, onToggle, forceSlot }) {
  const details = <>
    {(item.showSlot || forceSlot) && item.timeSlot && <span className="task-reminder-slot">{item.timeSlot}</span>}
    {measuring ? <span className="task-reminder-check" />
      : <input type="checkbox" className="task-reminder-check" aria-label={item.label + (item.group ? ' 그룹 인증' : ' 완료')}
          checked={item.checked} disabled={pending || (item.group && !groupDayPlanAction(item.group, item.date))}
          onChange={() => onToggle(item)} />}
    <span className="task-reminder-title" title={measuring ? undefined : item.title}>{item.title}</span>
  </>;
  return measuring ? <span className="task-reminder-item">{details}</span>
    : <label className="task-reminder-item">{details}</label>;
}

const NO_HABITS = [];

// 값의 뜻은 useTodayPlans와 같다.
export default function TaskReminder({ tasks, onToggle, habits = NO_HABITS, onSetHabitLog, uid, groupPlans, onToggleGroupPlan }) {
  const { date, items: planItems, pendingIds, failed, toggle } = useTodayPlans({ tasks, onToggle, habits, onSetHabitLog, uid, groupPlans, onToggleGroupPlan });
  // 같은 칸이 이어지면 칸 이름(오전·저녁)은 그 칸의 첫 항목에만 붙인다.
  const items = useMemo(() => planItems.map((item, i) => ({ ...item, showSlot: Boolean(item.timeSlot) && item.timeSlot !== planItems[i - 1]?.timeSlot })),
    [planItems]);

  const expandedId = useId();
  const [expandedDate, setExpandedDate] = useState(null);
  const measureRef = useRef(null);
  const count = useFittingCount(measureRef, items);
  const extra = items.slice(count);
  const expanded = expandedDate === date && extra.length > 0;

  if (!items.length && !failed) return null;
  return (
    <section className="task-reminder" aria-label="오늘 할 일"
      onKeyDown={event => { if (event.key === 'Tab') event.stopPropagation(); }}>
      {items.length > 0 && <>
        <div className="task-reminder-line task-reminder-measure" ref={measureRef} aria-hidden="true">
          {items.map(item => <ReminderItem key={item.key} item={item} measuring />)}
          <span className="task-reminder-more">+<span>{items.length}</span>개 더 보기</span>
        </div>
        <div className="task-reminder-line">
          {items.slice(0, count).map(item => <ReminderItem key={item.key} item={item}
            pending={pendingIds.has(item.key)} onToggle={toggle} />)}
          {extra.length > 0 && <button type="button" className="task-reminder-more"
            aria-expanded={expanded} aria-controls={expandedId} onClick={() => setExpandedDate(expanded ? null : date)}>
            {expanded ? '접기' : '+' + extra.length + '개 더 보기'}
          </button>}
        </div>
        <div className="task-reminder-extra" id={expandedId} hidden={!expanded}>
          {expanded && extra.map((item, i) => <ReminderItem key={item.key} item={item} forceSlot={i === 0}
            pending={pendingIds.has(item.key)} onToggle={toggle} />)}
        </div>
      </>}
      {failed && <p className="task-reminder-error" role="alert">할 일 상태를 저장하지 못했습니다. 다시 시도해 주세요.</p>}
    </section>
  );
}
