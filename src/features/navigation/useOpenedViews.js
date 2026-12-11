import { useCallback, useState } from 'react';

// 한 번 연 화면 목록(숨겨도 붙여 두어 타이머 등 상태를 지킨다). 계정마다 따로 두고, 지금 화면은 늘 포함한다.
// 지금 화면을 effect로 열면 계정 초기화 effect와의 순서에 따라 첫 화면이 비는 일이 생겨, 그리는 시점에 바로 넣는다.
export function useOpenedViews(uid, currentView) {
  const [state, setState] = useState({ uid, views: {} });
  const own = state.uid === uid ? state.views : {};
  const opened = !currentView || own[currentView] ? own : { ...own, [currentView]: true };
  const open = useCallback(viewId => setState(prev => {
    const views = prev.uid === uid ? prev.views : {};
    return prev.uid === uid && views[viewId] ? prev : { uid, views: { ...views, [viewId]: true } };
  }), [uid]);
  return [opened, open];
}
