import { viewForTab } from '../../features/navigation/appTabs.mjs';

// PC 앱의 탭 줄. 선택한 탭에 하위 화면이 있으면 탭 줄 오른쪽 끝에서 전환한다(본문 위에 줄을 더 만들지 않는다).
export default function AppTabNav({ tabs, currentTab, currentView, lastViewByTab, activateView, showTabHint, onAddFeature }) {
  return <nav className="tab-nav">
    {tabs.map((tab) => (
      <button
        key={tab.id}
        className={`tab-btn ${currentTab?.id === tab.id ? "tab-active" : ""}`}
        onClick={() => activateView(viewForTab(tab, lastViewByTab))}
      >
        {tab.label}
      </button>
    ))}
    <button type="button" className="tab-btn tab-add" onClick={onAddFeature}>＋ 기능 추가</button>
    {currentTab && currentTab.views.length > 1 && <div className="subtab-nav" role="group" aria-label={`${currentTab.label} 화면 선택`}>
      {currentTab.views.map(view => <button key={view.id} type="button" aria-pressed={currentView === view.id} data-view={view.id}
        className={`subtab-btn ${currentView === view.id ? 'subtab-active' : ''}`} onClick={() => activateView(view.id)}>
        {view.label}
      </button>)}
      {showTabHint && <kbd className="key-hint" title="키보드 Tab 키로도 화면을 바꿀 수 있어요">Tab</kbd>}
    </div>}
  </nav>;
}
