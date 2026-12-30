import React,{useCallback,useState} from 'react';
import {createRoot} from 'react-dom/client';
import PlannerTab from '../../src/components/tabs/PlannerTab.jsx';
import TimerRecovery from '../../src/components/planner/TimerRecovery.jsx';
import {useTimerHandoff} from '../../src/features/planner/useTimerHandoff.js';
import '../../src/styles/index.js';
const history=[{effectiveDate:'1000-01-01',startHour:8,endHour:3}];
const credits=[];globalThis.recoveryCredits=credits;
// App.jsx처럼 계정마다 화면을 새로 만들고, 복구 창의 '이어서 하기'를 그 타이머의 화면으로 넘긴다.
function Harness(){
  const [uid,setUid]=useState('alice');globalThis.setRecoveryUser=setUid;
  const [,setView]=useState('planner');
  const activate=useCallback(view=>setView(view),[]);
  const {resumeTimer,switchTargetFor}=useTimerHandoff({uid,viewShown:'planner',activateView:activate,openView:activate,controlVisible:true});
  // 휴대폰 웹앱처럼 타이머를 켜면 집중 화면이 전체를 덮는지
  const [focusTimer,setFocusTimer]=useState(false);globalThis.setFocusTimer=setFocusTimer;
  const props={uid,scheduleHistory:history,settingsReady:true,focusTimer};
  return <main style={{maxWidth:1280,margin:'24px auto',minHeight:2400}}>
    <TimerRecovery key={uid+'-timer'} uid={uid} onResume={resumeTimer} onRecorded={(...run)=>credits.push(run)}/>
    <section id="study"><PlannerTab key={uid} {...props} switchTarget={switchTargetFor('planner')}/></section>
    <section id="control"><PlannerTab key={uid+'-control'} {...props} control switchTarget={switchTargetFor('control')}/></section>
  </main>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
