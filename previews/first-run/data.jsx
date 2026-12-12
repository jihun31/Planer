// 처음 설치 시뮬레이션용 기록 데이터: 로그인·Firestore 없이 PlannerTab이 쓰는 훅을 메모리 저장소로 바꿔 끼운다.
import { getState, setState, useStore } from './store.js';

const NO_BLOCKS = [];
function usePreview(uid, control) {
  const store = useStore();
  const activities = control ? [] : store.activities;
  return {
    activities, allActivities: activities,
    blocks: control ? NO_BLOCKS : store.blocks, oppositeBlocks: NO_BLOCKS, oppositeActivities: NO_BLOCKS,
    loading: false, error: null, retryLoading: () => {},
    addActivity: async data => {
      const id = `act-${Date.now()}`;
      setState({ activities: [...getState().activities, { id, order: getState().activities.length, createdAt: { toMillis: () => Date.now() }, ...data }] });
    },
    deleteActivity: async id => setState({ activities: getState().activities.filter(item => item.id !== id) }),
    updateActivityOrder: () => {}, updateActivityGroup: () => {},
    updateActivityColor: (activity, color) => setState({ activities: getState().activities.map(item => item.id === activity.id ? { ...item, color } : item) }),
    deleteBlock: async id => setState({ blocks: getState().blocks.filter(block => block.id !== id) }),
    addBlock: async block => setState({ blocks: [...getState().blocks, { ...block, id: `block-${Date.now()}` }] }),
    saveTimer: async ({ startTs, segments, metadata }) => setState({
      blocks: [...getState().blocks, ...segments.map((segment, index) => ({ ...metadata, ...segment, id: `timer-${startTs}-${index}` }))],
    }),
  };
}
export const usePlanner = uid => usePreview(uid, false);
export const useControl = uid => usePreview(uid, true);
export const useDayPlans = () => ({ versions: [], entries: [], loading: false, error: null, retry: () => {} });
