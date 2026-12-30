import React, {useCallback, useState} from 'react';
import {createRoot} from 'react-dom/client';
import SeasonProblem from '../../src/components/season/SeasonProblem.jsx';
import SeasonTab from '../../src/components/season/SeasonTab.jsx';
import {normalizeSeasonBoard} from '../../src/features/season/seasonModel.mjs';
import {todayStr} from '../../src/features/habits/habitService';
import '../../src/styles/app.css';

// 테스트가 조작하는 곳: patch로 화면 상태를, server로 저장 요청에 답할 서버 보드를, answer로 저장 결과('save'·'offline'·'refuse')를 바꾼다.
const today=todayStr();
const season=(number,title)=>({number,title,startDate:today,endDate:today,focusStatIds:[]});
const board=normalizeSeasonBoard({
  season:season(1,'겨울 시즌'),
  stats:[{id:'study',name:'공부',emoji:'📚',kind:'multi',rankIdx:1,activityId:'act',linkedFrom:today,syncedHours:0}],
  activeQuests:[{id:'q1',tier:'main',statId:'study',title:'강의 완강',mode:'check',subquests:[]}],
});
const nextBoard={...board,season:season(2,'다른 기기의 봄')};
Object.assign(globalThis,{board,nextBoard,emptyBoard:normalizeSeasonBoard(null),server:board,answer:'save',requests:0});

function Preview(){
  const [state,setState]=useState({board,error:null,blocks:[]});
  globalThis.patch=next=>setState(prev=>({...prev,...next}));
  // useSeasonBoard처럼 먼저 보여 주고(서버 확인이 필요한 작업은 빼고), 거절되면 되돌린다.
  const updateBoard=useCallback(async change=>{
    globalThis.requests++;
    const next=change(globalThis.server);
    if(globalThis.answer==='offline')throw Object.assign(new Error('offline'),{code:'season-board-offline'});
    if(next&&!change.serverOnly)setState(prev=>({...prev,board:next}));
    await new Promise(resolve=>setTimeout(resolve,40));
    if(globalThis.answer==='refuse'){
      setState(prev=>({...prev,board:structuredClone(globalThis.server)}));
      throw new Error('permission-denied');
    }
    if(next){globalThis.server=next;setState(prev=>({...prev,board:next}));}
    return next;
  },[]);
  return <><SeasonProblem problem={state.problem} onDismiss={()=>globalThis.patch({problem:null})}/><SeasonTab seasonBoard={{board:state.board,ready:true,error:state.error,updateBoard,loadHistory:async()=>[]}}
    learning={{ready:true,blocks:state.blocks,activities:[]}}/></>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
