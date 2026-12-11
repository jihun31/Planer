import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import FeatureDialog from '../../src/components/FeatureDialog.jsx';
import {orderTabs,visibleTabs} from '../../src/features/navigation/appTabs.mjs';
import {useTabVisibility} from '../../src/features/navigation/useTabVisibility.js';
import {useTabOrder} from '../../src/features/navigation/useTabOrder.js';
import '../../src/styles/index.js';

// 새 계정의 탭 줄(켠 기능만)과 ＋ 기능 추가 창을 App.jsx와 같은 방식으로 잇는다.
function Harness(){
  const [visibility,setVisible]=useTabVisibility('new-user',true);
  const [order,setOrder]=useTabOrder('new-user',true);
  const [open,setOpen]=useState(false);
  const context={desktop:true};
  const tabs=visibleTabs(visibility,context,orderTabs(order));
  return <div className="app">
    <nav className="tab-nav">{tabs.map(tab=><button key={tab.id} type="button" className="tab-btn">{tab.label}</button>)}
      <button type="button" className="tab-btn tab-add" onClick={()=>setOpen(true)}>＋ 기능 추가</button></nav>
    <p id="views">{tabs.flatMap(tab=>tab.views.map(view=>view.id)).join()}</p>
    {open&&<FeatureDialog tabs={orderTabs(order)} context={context} visibility={visibility} onChange={setVisible} order={order} onOrderChange={setOrder} onClose={()=>setOpen(false)}/>}
  </div>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
