import React,{useCallback,useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import PlannerTab from '../../src/components/tabs/PlannerTab.jsx';
import FocusSessionPopup from '../../src/components/groups/FocusSessionPopup.jsx';
import {studyActivities} from './focus-popup-data.jsx';
import '../../src/styles/index.js';

// App.jsx처럼 세션 팝업의 '시작'은 기록 타이머의 시작 경로(switchTarget, quick)로 보내고,
// 같이 집중 화면을 여는 대신 focusPopupOpened에 그룹 id를 남긴다. focusTest.mobile()은 휴대폰 웹앱의 집중 화면을 켠다.
// 같이 집중 세션(useFocusSessions 결과)은 focusTest.set/refresh로 바꾼다. 서버 시각 차이는 0.
const history=[{effectiveDate:'1000-01-01',startHour:8,endHour:3}];
const opened=[];globalThis.focusPopupOpened=opened;
// 마지막에 한 학습 활동 = 수학
const blocks=[{activityId:'math',date:'2026-12-10',startMin:0,endMin:100,kind:'study'},{activityId:'lecture',date:'2026-12-09',startMin:0,endMin:900,kind:'study'}];
function Harness(){
  const [target,setTarget]=useState(null);
  const [state,setState]=useState({byGroup:{},now:Date.now()});
  const [mobile,setMobile]=useState(false);
  globalThis.focusTest={
    set:(session,joined=true)=>setState({now:Date.now(),byGroup:session?{g1:{ready:true,session,participants:[],
      mine:joined?{uid:'popup-user',sessionId:session.sessionId}:null}}:{}}),
    refresh:()=>setState(previous=>({...previous,now:Date.now()})),
    mobile:()=>setMobile(true),
  };
  const focus=useMemo(()=>({...state,offsetMs:0}),[state]);
  const props={uid:'popup-user',scheduleHistory:history,settingsReady:true,onTimerSwitch:(view,activityId)=>setTarget({view,activityId}),onFlowRest:()=>{}};
  const onStart=useCallback(activityId=>setTarget({view:'planner',activityId,quick:true}),[]);
  const onOpen=useCallback(groupId=>opened.push(groupId),[]);
  return <main style={{maxWidth:1280,margin:'24px auto'}}>
    <section id="study"><PlannerTab {...props} focusTimer={mobile} switchTarget={target?.view==='planner'?target:null}/></section>
    <section id="control" style={{marginTop:30}}><PlannerTab {...props} control switchTarget={target?.view==='control'?target:null}/></section>
    <FocusSessionPopup uid="popup-user" focus={focus} activities={studyActivities} blocks={blocks} onStart={onStart} onOpenSession={onOpen}/>
  </main>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
