import {
  addActivity, deleteActivity, addBlock, deleteBlock, updateActivityOrder, updateActivityColor, saveTimer,
} from "./plannerService";
import { readStudyBlocks } from './controlService';
import { excludeStudyTime } from './controlTime.mjs';
import { usePlannerRecords } from './usePlannerRecords';

export const usePlanner = (uid, year, month, selectedDate) => {
  const records = usePlannerRecords(uid, year, month, selectedDate);
  const allActivities = records.studyActivities;
  return {
    activities: allActivities.filter(activity => !activity.archived),
    allActivities,
    blocks: records.studyBlocks,
    oppositeBlocks: records.controlBlocks,
    oppositeActivities: records.controlActivities,
    loading: records.loading,
    error: records.error,
    retryLoading: records.retryLoading,
    addActivity: (data) => addActivity(uid, data),
    deleteActivity: (activityId) => deleteActivity(uid, activityId),
    addBlock: (data) => {
      const activity = allActivities.find(item => item.id === data.activityId);
      return addBlock(uid, activity ? {
        ...data, activityName: activity.name, activityColor: activity.color,
      } : data);
    },
    // 타이머가 도는 동안 손으로 넣은 공부 기록과 겹친 시간은 뺀다. 확인하지 못해도 저장은 한다.
    saveTimer: async (data, options) => {
      const recorded = await readStudyBlocks(uid, data.segments.map(segment => segment.date), { cached: true }).catch(() => []);
      // 저장을 재시도할 때 같은 타이머가 이미 저장한 문서는 겹침이 아니다.
      const others = recorded.filter(block => !block.id.startsWith(`${uid}_timer_${data.startTs}_`));
      return saveTimer(uid, { ...data, segments: excludeStudyTime(data.segments, others) }, options);
    },
    deleteBlock,
    updateActivityOrder: (ids) => updateActivityOrder(ids),
    updateActivityColor: (activity, color) => updateActivityColor(activity, color),
  };
};
