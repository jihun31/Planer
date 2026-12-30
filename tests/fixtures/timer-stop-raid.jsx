import React from 'react';
import {createRoot} from 'react-dom/client';
import PlannerTab from '../../src/components/tabs/PlannerTab.jsx';
import {useGroupBackgroundSync} from '../../src/features/groups/useGroupBackgroundSync';
import {publishTimerQuestion} from '../../src/features/planner/runningTimer';
import {plannerDate} from '../../src/features/planner/scheduleTime.mjs';
import {resetRaid,useFixtureLearning} from './timer-stop-raid-data.jsx';
import '../../src/styles/index.js';

// 1분 간격 타이머(레이드 동기화의 timerNowMs 갱신)를 테스트가 직접 돌릴 수 있게 모아 둔다.
globalThis.minuteTicks=[];
const realSetInterval=window.setInterval;
window.setInterval=(callback,delay,...args)=>{if(delay===60000)globalThis.minuteTicks.push(callback);return realSetInterval(callback,delay,...args);};
globalThis.raidFixtureToday=plannerDate();
resetRaid(globalThis.raidFixtureToday);
// 앱이 꺼지며 남은 타이머를 묻는 창이 떠 있는 동안(TimerRecovery)을 흉내 낸다.
globalThis.openTimerQuestion=publishTimerQuestion;
const history=[{effectiveDate:'1000-01-01',startHour:8,endHour:3}];
const groups=[{id:'g1'}];
function Harness(){
  const learning=useFixtureLearning();
  useGroupBackgroundSync({uid:'raid-user',displayName:'지민',groups,learning});
  return <main style={{maxWidth:1280,margin:'24px auto'}}><PlannerTab uid="raid-user" scheduleHistory={history} settingsReady/></main>;
}
createRoot(document.getElementById('root')).render(<Harness/>);
