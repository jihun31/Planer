import { useState } from 'react';
import { remainingPlans } from '../../features/tasks/todayPlans.mjs';

// 다음 활동 창 맨 위의 남은 하루 계획. plans: useTodayPlans의 { due, setChecked }
export default function RemainingPlans({ plans }) {
  const { slot, items, failed } = plans.due;
  const [expanded, setExpanded] = useState(false);
  // 창을 연 뒤 남아 있던 계획은 체크해도 줄만 긋고 남겨, 잘못 누르면 되돌릴 수 있게 한다.
  const [seen, setSeen] = useState(() => new Set());
  const added = items.filter(item => !item.checked && !seen.has(item.key));
  if (added.length) setSeen(new Set([...seen, ...added.map(item => item.key)]));
  if (!items.length) return null;
  const { rows, left, more, earlier } = remainingPlans(items, seen, expanded);
  if (!rows.length) return <p className="remaining-plans-done">✓ {slot}까지 계획을 다 했어요</p>;
  return <section className="remaining-plans" aria-label="남은 계획">
    <h3>남은 계획<span>{left}개</span></h3>
    {rows.map(item => <label key={item.key} className={item.checked ? 'done' : undefined} title={item.title}>
      <input type="checkbox" checked={item.checked} disabled={item.locked} onChange={() => plans.setChecked(item.key, !item.checked)} />
      <span>{item.title}</span>{item.earlier && <em>{item.slot}</em>}
    </label>)}
    {more + earlier > 0 && <button type="button" onClick={() => setExpanded(true)}>
      {[more && `+${more}개 더`, earlier && `${slot === '오후' ? '오전' : '앞 시간대'}에 남은 일 ${earlier}개`].filter(Boolean).join(' · ')}</button>}
    {failed && <p role="alert">저장하지 못했습니다. 다시 시도해 주세요.</p>}
  </section>;
}
