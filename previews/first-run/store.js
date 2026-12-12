// 처음 설치 시뮬레이션용 메모리 저장소: 활동·기록·하루 목표를 한곳에 두고 기록 화면(data.jsx)과 학습 기록 화면(harness.jsx)이 같이 읽는다.
import { useSyncExternalStore } from 'react';

let state = { activities: [], blocks: [], goals: [] };
const listeners = new Set();
export const getState = () => state;
export const setState = patch => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
export const resetState = () => setState({ activities: [], blocks: [], goals: [] });
export const useStore = () => useSyncExternalStore(callback => { listeners.add(callback); return () => listeners.delete(callback); }, getState);
