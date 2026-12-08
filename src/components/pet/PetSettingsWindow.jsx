import { useMemo } from 'react';
import { useCollection } from '../../lib/useCollection';
import { subscribeActivities } from '../../features/planner/plannerService';
import { subscribeControlActivities } from '../../features/planner/controlService';
import { controlColor, orderControlActivities } from '../../features/planner/controlColors.mjs';
import PetSettingsDialog from './PetSettingsDialog';

// 펫 설정 창에 기록·통제 활동 목록(보관한 활동 제외)을 붙인다. 창을 연 동안만 활동을 구독한다.
export default function PetSettingsWindow({ uid, showControl, ...props }) {
  const [studyActivities] = useCollection(uid, subscribeActivities);
  const [controlActivities] = useCollection(showControl ? uid : null, subscribeControlActivities);
  const activityGroups = useMemo(() => {
    const live = list => list.filter(activity => !activity.archived);
    const controlled = orderControlActivities(live(controlActivities).map(activity => ({ ...activity, color: controlColor(activity.group) })));
    return [
      { id: 'study', label: '기록', activities: live(studyActivities) },
      ...(showControl ? [{ id: 'control', label: '통제', activities: controlled }] : []),
    ];
  }, [studyActivities, controlActivities, showControl]);
  return <PetSettingsDialog {...props} activityGroups={activityGroups} />;
}
