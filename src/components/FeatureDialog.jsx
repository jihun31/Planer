import { useEffect, useRef, useState } from 'react';
import { DEFAULT_TAB_ORDER, meetsRequirement, placeTab, tabViews } from '../features/navigation/appTabs.mjs';

// "＋ 기능 추가" 창: 기능(탭)마다 한 줄 설명과 켜기·끄기, 그 안의 하위 화면(통제·캘린더 등)을 따로 켜고 끈다.
// 줄 왼쪽 손잡이를 끌어(키보드는 ↑↓) 탭 순서도 여기서 바꾼다. 꺼도 데이터는 지우지 않는다.
// tabs: 탭 순서대로 놓은 탭, context: 연동 조건(appTabs.mjs의 requires), visibility·onChange: useTabVisibility, order·onOrderChange: useTabOrder
export default function FeatureDialog({ tabs, context, visibility, onChange, order, onOrderChange, onClose }) {
  const dialog = useRef(null);
  const list = useRef(null);
  // 끄는 중인 탭과 놓일 자리. 놓기 전까지는 화면에서만 자리를 바꿔 보여 준다.
  const [drag, setDrag] = useState(null);
  // 끌다가 창 밖에서 놓으면 뒤따르는 클릭이 바깥 클릭(창 닫기)으로 읽히므로 그 한 번은 넘긴다.
  const justDropped = useRef(false);
  const [failure, setFailure] = useState('');
  useEffect(() => { if (!dialog.current.open) dialog.current.showModal(); }, []);
  const close = () => dialog.current?.close();
  const attempt = apply => {
    try { apply(); setFailure(''); }
    catch { setFailure('설정을 저장하지 못했습니다. 이 기기의 저장 공간 접근을 확인해 주세요.'); }
  };
  const save = changes => attempt(() => onChange(changes));
  const tabIds = tabs.map(tab => tab.id);
  const place = (tabId, to) => attempt(() => onOrderChange(placeTab(order, tabId, to, tabIds)));
  const isDefaultOrder = tabIds.join() === DEFAULT_TAB_ORDER.filter(id => tabIds.includes(id)).join();
  const shownIds = drag ? placeTab(tabIds, drag.id, drag.to, tabIds).filter(id => tabIds.includes(id)) : tabIds;
  // 놓일 자리: 끄는 줄을 뺀 나머지 줄 중 가운데가 포인터보다 위에 있는 줄 수
  const dropIndex = (tabId, y) => [...list.current.children]
    .filter(row => row.dataset.tab !== tabId)
    .filter(row => { const box = row.getBoundingClientRect(); return box.top + box.height / 2 < y; }).length;
  const startDrag = (event, tabId) => {
    if (event.button !== 0) return;
    event.preventDefault();
    setDrag({ id: tabId, from: tabIds.indexOf(tabId), to: tabIds.indexOf(tabId) });
  };
  // 끄는 동안 줄이 DOM에서 자리를 옮기므로 손잡이 대신 창(window)에서 포인터를 따라간다.
  useEffect(() => {
    if (!drag) return undefined;
    const follow = event => {
      const to = dropIndex(drag.id, event.clientY);
      if (to !== drag.to) setDrag({ ...drag, to });
    };
    const drop = () => {
      if (drag.to !== drag.from) place(drag.id, drag.to);
      setDrag(null);
      justDropped.current = true;
      setTimeout(() => { justDropped.current = false; });
    };
    const cancel = () => setDrag(null);
    window.addEventListener('pointermove', follow);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', follow);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', cancel);
    };
  });

  return <dialog ref={dialog} className="help-dialog feature-dialog" aria-labelledby="feature-dialog-title" onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget && !justDropped.current) close(); }}>
    <div className="help-dialog-heading">
      <h2 id="feature-dialog-title">＋ 기능 추가</h2>
      <button type="button" className="help-dialog-close" aria-label="닫기" onClick={close}>×</button>
    </div>
    <p className="feature-dialog-note">필요한 기능만 켜서 쓰세요. 꺼도 그동안의 기록은 지워지지 않고, 다시 켜면 그대로 돌아와요.</p>
    <ul ref={list} className="feature-list">
      {shownIds.map(id => tabs.find(tab => tab.id === id)).map((tab, index) => {
        const views = tabViews(tab).filter(view => meetsRequirement(view, context));
        // 켜고 끌 때는 이 기기에서 못 여는 보기(웹앱의 작품 등)까지 함께 바꾼다.
        const hideable = tabViews(tab).filter(view => view.hideable);
        const on = views.some(view => !view.hideable || visibility[view.id]);
        // 첫 보기는 기능 자체라서 스위치로, 나머지 보기는 아래 작은 칸으로 켜고 끈다(everyViewOptional이면 모든 보기를 칸으로).
        // 스위치를 켜면 첫 보기(everyViewOptional이면 전부)를 켠다.
        const options = (tab.everyViewOptional ? views : views.slice(1)).filter(view => view.hideable);
        const turnOn = tab.everyViewOptional ? hideable : views.slice(0, 1);
        const nameId = `feature-${tab.id}`;
        return <li key={tab.id} data-tab={tab.id} className={`feature-row${drag?.id === tab.id ? ' dragging' : ''}`}>
          <button type="button" className="feature-handle" aria-label={`${tab.label} 순서 옮기기`} title="끌어서 순서 바꾸기"
            onPointerDown={event => startDrag(event, tab.id)}
            onKeyDown={event => {
              const delta = { ArrowUp: -1, ArrowDown: 1 }[event.key];
              if (!delta) return;
              event.preventDefault();
              if (index + delta >= 0 && index + delta < tabs.length) place(tab.id, index + delta);
            }}>⠿</button>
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
              onChange={event => save(Object.fromEntries((event.target.checked ? turnOn : hideable).map(view => [view.id, event.target.checked])))} />
            : <span className="feature-always">항상 켜짐</span>}
        </li>;
      })}
    </ul>
    {failure && <p role="alert">{failure}</p>}
    <div className="feature-dialog-footer">
      <p className="feature-dialog-note">왼쪽 ⠿를 끌어서 탭 순서를 바꿔요.</p>
      <button type="button" className="feature-order-reset" disabled={isDefaultOrder}
        onClick={() => attempt(() => onOrderChange(DEFAULT_TAB_ORDER))}>기본 순서로</button>
    </div>
  </dialog>;
}
