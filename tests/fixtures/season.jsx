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
// 공부 분야는 F랭크 40/50 pt(기록 4시간)에서 시작한다
const stats=STARTER_STATS.map(stat=>({...stat,...(stat.id==='stat-study'?{rankIdx:1,hours:4,rankHours:4,carryPts:0}:{})}));
const activeBoard=()=>normalizeSeasonBoard({
  season:{number:1,title:'겨울 시즌',startDate:addDays(today,-10),endDate:addDays(today,50),focusStatIds:['stat-study']},
  stats,
  // 공부 분야만 하위 스킬 2개, 나머지 분야는 normalizeSeasonBoard가 첫 스킬을 만든다
  skillBook:{'stat-study':[
    {id:'sk-corp',icon:'🔎',name:'기업 분석',items:[
      {id:'mi-1',title:'재무제표 읽기',difficulty:1,completed:false},
      {id:'mi-2',title:'리포트 1편',difficulty:3,completed:false},
      {id:'mi-old',title:'예전 이정표',difficulty:2,completed:true,completedAtRank:0}]},
    {id:'sk-macro',icon:'🌐',name:'매크로',items:[]}]},
  seasonPromotions:[{statId:'stat-study',skillName:'기업 분석',fromRank:0,toRank:1,date:addDays(today,-3)}],
  activeQuests:[{id:'q-main',tier:'main',statId:'stat-study',emoji:'📚',color:'#6366f1',title:'강의 완강',mode:'check',target:10,unit:'강',rewardXp:80,startDate:today,dueDate:addDays(today,30),subquests:[{id:'sq-1',title:'1~5강',done:false}]}],
});
const boards={loading:{ready:false},error:{ready:true,error:new Error('offline')},empty:{ready:true,board:normalizeSeasonBoard(null)},active:{ready:true,board:activeBoard()},
  ended:{ready:true,board:{...activeBoard(),season:{number:1,title:'기말고사',startDate:addDays(today,-5),endDate:addDays(today,-1),focusStatIds:[],compass:{toward:'끝까지 하는 사람',avoid:'',keep:''}}}}};
globalThis.seasonHistory=[];
const loadHistory=async()=>globalThis.seasonHistory;

// 스킬 도감의 활동 연결: 오늘 '인강' 1시간 기록
const learning={ready:true,blocks:[{id:'b-1',date:today,activityId:'act-lecture',startMin:600,endMin:660}],
  activities:[{id:'act-lecture',name:'인강'}],stats:learningStats([],[],new Date(),[])};

function Preview(){
  const [scenario,setScenario]=useState('active');
  const [state,setState]=useState(boards);
  globalThis.setScenario=setScenario;
  globalThis.currentBoard=()=>state[scenario].board;
  const current=state[scenario];
  const seasonBoard={board:current.board??normalizeSeasonBoard(null),ready:current.ready,error:current.error??null,
    loadHistory,
    updateBoard:async(updater,toClosedSeason)=>{
      const prev=current.board;const next=typeof updater==='function'?updater(prev):updater;
      if(globalThis.failWrites)throw new Error('offline');
      if(toClosedSeason)globalThis.seasonHistory=[toClosedSeason(prev),...globalThis.seasonHistory];
      globalThis.writes.push(next);
      setState(all=>({...all,[scenario]:{...all[scenario],board:next}}));
      return next;
    }};
  return <SeasonTab seasonBoard={seasonBoard} learning={learning} mediaItems={[{id:'m-valley',name:'Valley',done:6,total:10,unit:'회차'}]}
    onReportOpen={()=>{globalThis.reportOpened++;}}/>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
