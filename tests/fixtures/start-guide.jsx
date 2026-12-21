import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import StartChecklist from '../../src/components/guide/StartChecklist.jsx';
import CoachBubble from '../../src/components/guide/CoachBubble.jsx';
import FeatureIntro from '../../src/components/guide/FeatureIntro.jsx';
import {useCoachMarks} from '../../src/features/guide/useCoachMarks.js';
import {useGuideState} from '../../src/features/guide/useGuideState.js';
import {useStartGuide} from '../../src/features/guide/useStartGuide.js';
import {introsForChanges} from '../../src/features/guide/startGuide.mjs';
import '../../src/styles/index.js';

// App.jsx가 시작 체크리스트·말풍선·기능 소개·안내 진행 상태를 잇는 방식을 같은 모듈로 확인한다.
function Harness(){
  const [guide,update]=useGuideState('guide-user');
  const [counts,setCounts]=useState({activityCount:0,blockCount:0,goalCount:0});
  const [view,setView]=useState('planner');
  const [log,setLog]=useState('');
  const [running,setRunning]=useState(null);
  const [intros,setIntros]=useState([]);
  // App.jsx처럼 학습 데이터(활동·기록·목표)와 켜 둔 타이머로 단계를 계산한다.
  const learning={activities:counts.activityCount?[{id:'a'},{id:'old',archived:true}]:[{id:'old',archived:true}],blocks:Array(counts.blockCount).fill({}),history:Array(counts.goalCount).fill({})};
  const steps=useStartGuide({enabled:!guide.startClosed,guide,updateGuide:update,learning,runningTimerStart:running});
  const current=steps.find(step=>!step.done)?.id??null;
  const marks=useCoachMarks(!guide.startClosed,current,view);
  window.setCounts=setCounts;window.setView=setView;window.showIntro=changes=>setIntros(introsForChanges(changes,{},guide.introsSeen).intros);
  window.updateGuide=update;window.setRunning=setRunning;window.stopSignals=window.stopSignals??0;
  return <div>
    {!guide.startClosed&&<StartChecklist steps={steps} actions={{record:()=>setLog('record'),goal:()=>setLog('goal')}} onClose={()=>update({startClosed:true})}/>}
    <div className="act-manager"><form><button type="submit">+ 추가</button></form><span className="act-chip">강의</span></div>
    <div style={{height:1400}}/>
    <div data-schedule-minute="480" style={{width:20,height:20}}>칸</div>
    <button type="button" className="learning-summary">학습 기록</button>
    {view==='goal-dialog'&&<form className="learning-goal"><button type="button" className="learning-primary">목표 저장</button></form>}
    {marks.map(mark=><CoachBubble key={mark.text} mark={mark}/>)}
    {intros[0]&&<FeatureIntro intro={intros[0]} onGo={()=>setLog('go:'+intros[0].view)} onClose={()=>setIntros(previous=>previous.slice(1))}/>}
    <p id="state">{JSON.stringify(guide)}</p><p id="log">{log}</p>
  </div>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
