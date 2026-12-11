// 할 일 탭 화면 테스트용: 계획표가 읽는 활동 목록과 계획(Firestore 대신 고정 값)
import { overlappingPlanKeys, plansForDate, routineCatalog } from '../../src/features/plans/planModel.mjs';

export const subscribeActivities = (_uid, onData) => { onData([{ id: 'study', name: '공부', color: '#6366f1' }]); return () => {}; };
export const useDayPlans = (_uid, date) => ({ plans: plansForDate([], [], date), routines: routineCatalog([]), overlaps: overlappingPlanKeys([], [], date),
  loading: false, error: null, retry() {}, saveRoutine: async () => {}, saveEntry: async () => {}, removeEntry: async () => {} });
