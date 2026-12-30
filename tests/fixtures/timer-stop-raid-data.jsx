import {useSyncExternalStore} from 'react';
import {computeRaidSyncPatch} from '../../src/features/season/seasonModel.mjs';

// 타이머 정지와 협동 레이드 동기화 화면 테스트용 가짜 저장소.
// 저장한 기록은 Firestore 스냅샷처럼 저장 호출보다 한 박자 늦게 학습 통계(days)에 들어온다.
// 레이드 문서는 syncGroupRaidContribution 호출을 그대로 받아 반영하고, 호출 기록을 남긴다.
const learningListeners=new Set();
let days={};
globalThis.raidFixture={calls:[],raid:null,saves:0};
const emitLearning=()=>{learningListeners.forEach(listener=>listener());};
let cachedDays=null,cachedLearning=null;
const learningSnapshot=()=>{
  if(cachedDays!==days){cachedDays=days;cachedLearning={ready:true,error:null,stats:{days,todayMinutes:0},blocks:[],history:[],activities:[]};}
  return cachedLearning;
};
export const useFixtureLearning=()=>useSyncExternalStore(listener=>{learningListeners.add(listener);return()=>learningListeners.delete(listener);},learningSnapshot);

const raidListeners=new Map();
export const resetRaid=startDate=>{
  globalThis.raidFixture.raid={active:true,startDate,daysTotal:14,targetHours:120,contributions:{},logs:[]};
  globalThis.raidFixture.calls=[];
};
export const subscribeGroupRaid=(groupId,onNext)=>{
  raidListeners.set(groupId,onNext);
  onNext(globalThis.raidFixture.raid);
  return()=>raidListeners.delete(groupId);
};
// 서버의 레이드 문서가 바뀐 것처럼 구독자에게 다시 보낸다.
globalThis.pushRaid=()=>raidListeners.forEach(listener=>listener(globalThis.raidFixture.raid));
export const syncGroupRaidContribution=async(groupId,uid,memberName,damageOf)=>{
  const fixture=globalThis.raidFixture;
  const patch=computeRaidSyncPatch({raid:fixture.raid,uid,memberName,rawDamage:damageOf(fixture.raid)});
  if(!patch)return;
  fixture.calls.push({nextMine:patch.nextMine,logs:patch.nextLogs.length});
  fixture.raid={...fixture.raid,contributions:{...fixture.raid.contributions,[uid]:patch.nextMine},logs:patch.nextLogs};
  setTimeout(()=>raidListeners.get(groupId)?.(fixture.raid),0);
};

// PlannerTab 데이터: 저장하면 곧바로 끝나지 않고, 기록은 setTimeout 0으로 늦게 통계에 들어온다.
const activities=[{id:'lecture',name:'강의',color:'#ef4444'}];
const usePreview=()=>({activities,allActivities:activities,blocks:[],oppositeBlocks:[],oppositeActivities:[],loading:false,error:null,
  retryLoading:()=>{},addActivity:()=>{},deleteActivity:()=>{},deleteBlock:async()=>{},updateActivityOrder:()=>{},updateActivityGroup:()=>{},addBlock:async()=>{},
  saveTimer:data=>{
    globalThis.raidFixture.saves++;
    setTimeout(()=>{
      const next={...days};
      for(const segment of data.segments)next[segment.date]={minutes:(next[segment.date]?.minutes||0)+segment.endMin-segment.startMin};
      days=next;emitLearning();
    },0);
    return new Promise(resolve=>setTimeout(resolve,40));
  }});
export const usePlanner=usePreview;
export const useControl=usePreview;
export const useDayPlans=()=>({versions:[],entries:[],loading:false,error:null,retry:()=>{}});

// groupService 대용
export const writeFriendPresence=async()=>{};
export const checkInFriendPlan=async()=>{};
export const cancelFriendCheckIn=async()=>{};
export const useBaseDate=()=>globalThis.raidFixtureToday;
