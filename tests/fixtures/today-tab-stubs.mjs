// 할 일 탭 화면 테스트용: 캘린더 일정과 활동 목록 스텁
export const subscribeActivities = (_uid, onData) => { onData([{ id: 'study', name: '공부', color: '#6366f1' }]); return () => {}; };
export const useCalendar = (_uid, month) => ({
  dates: Array.from({ length: 28 }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  events: [],
  ready: true,
  error: null,
  retry() {},
  add: async () => {},
  update: async () => {},
  remove: async () => {},
});
