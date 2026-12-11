import { useEffect, useRef, useState } from 'react';
import { DEFAULT_TAB_ORDER, moveTab, tabViews } from '../features/navigation/appTabs.mjs';

// "＋ 기능 추가" 창: 기능(탭)마다 한 줄 설명과 켜기·끄기, 그 안의 하위 화면(통제·캘린더 등)을 따로 켜고 끈다.
// 탭 순서도 여기서 바꾼다. 꺼도 데이터는 지우지 않는다.
// tabs: 탭 순서대로 놓은 탭, visibility·onChange: useTabVisibility, order·onOrderChange: useTabOrder
export default function FeatureDialog({ tabs, visibility, onChange, order, onOrderChange, onClose }) {
  const dialog = useRef(null);
  const [failure, setFailure] = useState('');
  useEffect(() => { if (!dialog.current.open) dialog.current.showModal(); }, []);
  const close = () => dialog.current?.close();
  const attempt = apply => {
    try { apply(); setFailure(''); }
    catch { setFailure('설정을 저장하지 못했습니다. 이 기기의 저장 공간 접근을 확인해 주세요.'); }
  };
  const save = changes => attempt(() => onChange(changes));
  const tabIds = tabs.map(tab => tab.id);
  const move = (tabId, delta) => attempt(() => onOrderChange(moveTab(order, tabId, delta, tabIds)));
  const isDefaultOrder = tabIds.join() === DEFAULT_TAB_ORDER.filter(id => tabIds.includes(id)).join();

  return <dialog ref={dialog} className="help-dialog feature-dialog" aria-labelledby="feature-dialog-title" onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="help-dialog-heading">
      <h2 id="feature-dialog-title">＋ 기능 추가</h2>
      <button type="button" className="help-dialog-close" aria-label="닫기" onClick={close}>×</button>
    </div>
    <p className="feature-dialog-note">필요한 기능만 켜서 쓰세요. 꺼도 그동안의 기록은 지워지지 않고, 다시 켜면 그대로 돌아와요.</p>
    <ul className="feature-list">
      {tabs.map((tab, index) => {
        const views = tabViews(tab);
        const hideable = views.filter(view => view.hideable);
        const on = views.some(view => !view.hideable || visibility[view.id]);
        // 첫 보기는 기능 자체라서 스위치로, 나머지 보기는 아래 작은 칸으로 켜고 끈다.
        const options = views.slice(1).filter(view => view.hideable);
        const nameId = `feature-${tab.id}`;
        return <li key={tab.id} className="feature-row">
          <div className="feature-move">
            <button type="button" aria-label={`${tab.label} 앞으로`} title="앞으로" disabled={index === 0} onClick={() => move(tab.id, -1)}>↑</button>
            <button type="button" aria-label={`${tab.label} 뒤로`} title="뒤로" disabled={index === tabs.length - 1} onClick={() => move(tab.id, 1)}>↓</button>
          </div>
          <div className="feature-text">
            <strong id={nameId}>{tab.label}</strong>
            <small>{tab.desc}</small>
            {options.length > 0 && <div className="feature-options" role="group" aria-label={`${tab.label} 안에서 보일 것`}>
              {options.map(option => <label key={option.id} className="feature-option">
                <input type="checkbox" checked={visibility[option.id]} disabled={!on}
                  onChange={event => save({ [option.id]: event.target.checked })} />{option.label}
              </label>)}
            </div>}
          </div>
          {views[0].hideable
            ? <input type="checkbox" role="switch" className="feature-switch" aria-labelledby={nameId} checked={on}
              onChange={event => save(event.target.checked ? { [views[0].id]: true }
                : Object.fromEntries(hideable.map(view => [view.id, false])))} />
            : <span className="feature-always">항상 켜짐</span>}
        </li>;
      })}
    </ul>
    {failure && <p role="alert">{failure}</p>}
    <div className="feature-dialog-footer">
      <p className="feature-dialog-note">화살표로 탭 순서를 바꿔요.</p>
      <button type="button" className="feature-order-reset" disabled={isDefaultOrder}
        onClick={() => attempt(() => onOrderChange(null))}>기본 순서로</button>
    </div>
  </dialog>;
}
