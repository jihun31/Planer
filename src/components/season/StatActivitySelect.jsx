import { useCollection } from '../../lib/useCollection';
import { subscribeControlActivities } from '../../features/planner/controlService';

// 분야에 연결할 수 있는 기록·통제 활동 묶음. 통제 활동은 '어리석음' 묶음을 뺀다.
export function useStatActivityGroups(uid, activities) {
  const [controlActivities] = useCollection(uid, subscribeControlActivities);
  return [
    { label: '기록', activities },
    { label: '통제', activities: controlActivities.filter(a => a.group !== 'foolish') },
  ];
}

// 분야에 연결할 기록·통제 활동. 보관한 활동은 지금 연결된 것만 보인다.
export default function StatActivitySelect({ groups, value, onChange, label, className = 'mabi-activity-select' }) {
  return (
    <select className={className} aria-label={label} title="캘린더에 이 활동을 기록한 시간만큼 분야 XP가 오른다 (1시간 = +15 XP). 하위 스킬은 이정표로 올린다." value={value} onChange={e => onChange(e.target.value)}>
      <option value="">기록 연결 안 함</option>
      {groups.map(g => (
        <optgroup key={g.label} label={g.label}>
          {g.activities.filter(a => !a.archived || a.id === value).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
