import { useCallback, useEffect, useMemo, useState } from 'react';
import { isWebApp, onOpenViewRequest, takeOpenViewFromUrl } from '../../lib/platform';
import { resolveView, tabOfView, viewOrder } from './appTabs.mjs';
import { availableServices, serviceOfView } from './mobileServices.mjs';
import { useOpenedViews } from './useOpenedViews';

// 지금 보는 화면(보기)과 휴대폰 웹앱의 홈·서비스 이동. tabs는 보이는 탭 목록(visibleTabs)이다.
// activeView가 null이면 홈(맨 앞 탭)이다.
export function useAppNavigation(uid, tabs) {
  const [activeView, setActiveView] = useState(null);
  const currentView = resolveView(tabs, activeView);
  const currentTab = tabOfView(tabs, currentView);
  const [openedViews, openView] = useOpenedViews(uid, currentView);
  const [lastViewByTab, setLastViewByTab] = useState({});
  // 휴대폰 웹앱의 화면: 홈·전체 서비스·서비스 하나(back은 서비스에서 돌아갈 곳).
  const [mobileRoute, setMobileRoute] = useState({ page: 'home' });
  const services = useMemo(() => availableServices(viewOrder(tabs)), [tabs]);
  const selectView = useCallback(viewId => {
    setActiveView(viewId);
    openView(viewId);
  }, [openView]);
  // 알림·타이머 전환처럼 화면을 직접 여는 곳은 웹앱에서도 그 서비스 화면으로 옮긴다.
  const activateView = useCallback(viewId => {
    selectView(viewId);
    const service = isWebApp ? serviceOfView(viewId) : null;
    if (service) setMobileRoute(route => ({ page: 'service', service, back: route.page === 'service' ? route.back : route.page }));
  }, [selectView]);
  // 웹앱: 휴대폰 알림을 눌러 이미 열린 앱으로 돌아오면 그 화면을 연다.
  useEffect(() => onOpenViewRequest(activateView), [activateView]);
  // 보던 화면이 숨겨지면 같은 탭의 다른 화면(없으면 맨 앞 탭)으로 옮긴다.
  useEffect(() => { if (activeView !== currentView) selectView(currentView); }, [activeView, currentView, selectView]);
  const currentTabId = currentTab?.id;
  useEffect(() => {
    if (currentTabId) setLastViewByTab(last => last[currentTabId] === currentView ? last : { ...last, [currentTabId]: currentView });
  }, [currentTabId, currentView]);
  // 계정이 바뀌면 이전 계정에서 보던 화면 선택을 초기화한다.
  useEffect(() => {
    setLastViewByTab({});
    setActiveView(null);
    setMobileRoute({ page: 'home' });
  }, [uid]);
  // 웹앱: 휴대폰 알림을 눌러 앱을 새로 열었으면(주소의 ?open=) 로그인 뒤 그 화면을 연다.
  useEffect(() => {
    if (!uid) return;
    const view = takeOpenViewFromUrl();
    if (view) activateView(view);
  }, [uid, activateView]);
  // 웹앱에서 지금 보이는 보기(홈·전체 서비스면 null). PC 앱은 언제나 currentView다.
  const routeService = mobileRoute.page === 'service' ? services.find(service => service.id === mobileRoute.service) : null;
  const mobilePage = mobileRoute.page === 'service' && !routeService ? 'home' : mobileRoute.page;
  const viewShown = !isWebApp ? currentView
    : routeService?.views.includes(currentView) ? currentView : null;
  const openService = id => {
    const service = services.find(item => item.id === id);
    if (!service) return;
    selectView(service.views.includes(currentView) ? currentView
      : service.views.find(view => view === lastViewByTab[tabOfView(tabs, view)?.id]) ?? service.views[0]);
    setMobileRoute(route => ({ page: 'service', service: id, back: route.page === 'service' ? route.back : route.page }));
  };
  return { currentView, currentTab, openedViews, openView, lastViewByTab, selectView, activateView,
    services, mobileRoute, setMobileRoute, routeService, mobilePage, viewShown, openService };
}
