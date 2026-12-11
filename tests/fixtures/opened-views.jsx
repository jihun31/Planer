import {useCallback,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {useOpenedViews} from '../../src/features/navigation/useOpenedViews.js';

// App.jsx와 같은 순서로 effect를 둔다: 보던 화면 맞추기 → 계정이 바뀌면 보던 화면 초기화.
const VIEWS=['today','planner','notes'];
function Harness(){
  const [uid,setUid]=useState('alice');
  const [activeView,setActiveView]=useState(null);
  const currentView=activeView??VIEWS[0];
  const [opened,open]=useOpenedViews(uid,currentView);
  const selectView=useCallback(viewId=>{setActiveView(viewId);open(viewId);},[open]);
  useEffect(()=>{if(activeView!==currentView)selectView(currentView);},[activeView,currentView,selectView]);
  useEffect(()=>{setActiveView(null);},[uid]);
  globalThis.harness={setUid,selectView};
  return <main>{VIEWS.map(id=><section key={id} id={id} hidden={currentView!==id}>{opened[id]&&<p>{id} 화면</p>}</section>)}</main>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
