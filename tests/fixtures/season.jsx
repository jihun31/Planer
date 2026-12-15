import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import SeasonTab from '../../src/components/season/SeasonTab.jsx';
import {normalizeSeasonBoard, STARTER_STATS} from '../../src/features/season/seasonModel.mjs';
import {learningStats} from '../../src/features/learning/learningStats.mjs';
import {addDays} from '../../src/features/habits/habitCore.mjs';
import {todayStr} from '../../src/features/habits/habitService';
import '../../src/styles/app.css';

// 테스트가 조작하는 곳: 시나리오 전환(loading·error·empty·active), 저장 기록, 저장 실패 스위치.
const today=todayStr();
globalThis.writes=[];globalThis.failWrites=false;globalThis.reportOpened=0;
const stats=STARTER_STATS.map(stat=>({...stat}));
const activeBoard=()=>normalizeSeasonBoard({
  season:{number:1,title:'겨울 시즌',startDate:addDays(today,-10),endDate:addDays(today,50)},
  stats,
  skillTrees:Object.fromEntries(stats.map(stat=>[stat.id,[{id:`st-${stat.id}-1`,x:40,y:120,parents:[],title:`${stat.name} 첫 단계`,desc:'',status:'ready',rewardXp:80}]])),
  activeQuests:[{id:'q-main',tier:'main',statId:'stat-study',emoji:'📚',color:'#6366f1',title:'강의 완강',mode:'check',target:10,unit:'강',rewardXp:80,startDate:today,dueDate:addDays(today,30),subquests:[{id:'sq-1',title:'1~5강',done:false}]}],
});
const boards={loading:{ready:false},error:{ready:true,error:new Error('offline')},empty:{ready:true,board:normalizeSeasonBoard(null)},active:{ready:true,board:activeBoard()}};

function Preview(){
  const [scenario,setScenario]=useState('active');
  const [state,setState]=useState(boards);
  globalThis.setScenario=setScenario;
  globalThis.currentBoard=()=>state[scenario].board;
  const current=state[scenario];
  const seasonBoard={board:current.board??normalizeSeasonBoard(null),ready:current.ready,error:current.error??null,
    updateBoard:async updater=>{
      const prev=current.board;const next=typeof updater==='function'?updater(prev):updater;
      if(globalThis.failWrites)throw new Error('offline');
      globalThis.writes.push(next);
      setState(all=>({...all,[scenario]:{...all[scenario],board:next}}));
      return next;
    }};
  return <SeasonTab seasonBoard={seasonBoard} learning={{blocks:[],activities:[],stats:learningStats([],[],new Date(),[])}} mediaItems={[]}
    onReportOpen={()=>{globalThis.reportOpened++;}}/>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
