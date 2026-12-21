import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import LearningSummary from '../../src/components/learning/LearningSummary.jsx';
import LearningGoalDialog from '../../src/components/learning/LearningGoalDialog.jsx';
import '../../src/styles/index.js';

// App.jsx처럼 학습 요약을 누르면 하루 목표 창이 뜬다. 저장은 받은 인자만 남긴다.
const activities=[{id:'math',name:'수학',color:'#2563eb'},{id:'game',name:'게임',color:'#dc2626'}];
const stats={today:'2026-12-21',streak:2,todayMinutes:30,weekMinutes:120,activityMinutes:{math:30},goal:{minutes:60},days:{}};
const history=[{id:'g1',minutes:60,effectiveDate:'2026-12-01',changedAt:1,includedActivityIds:['math','game'],activityTargets:{math:30}}];
function Harness(){
  const [open,setOpen]=useState(false);
  window.saved=window.saved??[];
  const learning={stats,history,blocks:[],activities,ready:true,error:null,
    saveGoal:async(minutes,ids)=>{window.saved.push([minutes,ids]);return {minutes,includedActivityIds:ids,effectiveDate:stats.today,changedAt:Date.now()};},
    setCustomLearning:async()=>{},permanentlyDeleteArchivedActivity:async()=>{}};
  return <div>
    <LearningSummary learning={learning} onOpen={()=>setOpen(true)}/>
    {open&&<LearningGoalDialog learning={learning} onClose={()=>setOpen(false)}/>}
  </div>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
