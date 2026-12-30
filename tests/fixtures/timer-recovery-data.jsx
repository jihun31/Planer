// 꺼진 타이머 복구 화면 테스트용 데이터. 저장한 기록은 화면을 새로 불러와도 남게 localStorage('fixture:records')에 둔다.
// localStorage('fixture:reject')이 있으면 저장이 바로 거절된다.
// localStorage('fixture:offline')이 있으면 기록이 기기에만 들어가고(queued) 서버 응답이 오지 않으며, 서버에 물어볼 수도 없다.
import {excludeStudyTime} from '../../src/features/planner/controlTime.mjs';
const studyActivities=[{id:'lecture',name:'강의',color:'#ef4444'}];
const controlActivities=[{id:'move',name:'이동',group:'controlled',color:'#2563eb'}];
const readRecords=()=>JSON.parse(localStorage.getItem('fixture:records')||'[]');
const writeRecords=records=>localStorage.setItem('fixture:records',JSON.stringify(records));
const offline=()=>Boolean(localStorage.getItem('fixture:offline'));
const same=(uid,timer)=>record=>record.uid===uid&&record.control===timer.control&&record.startTs===timer.startTs;
export async function previewTimerRecord(uid,data){
  const others=readRecords().filter(record=>record.uid===uid&&!record.control&&!same(uid,data)(record))
    .flatMap(record=>record.segments.filter(Boolean).map(segment=>({...segment,id:String(record.startTs),pending:record.state==='queued'})));
  // 실제(timerRecords)처럼 조각 번호를 지키고, 가운데가 겹쳐 둘로 나뉘면 뒤쪽은 끝에 붙인다.
  const source=data.source??data.segments,parts=source.map(segment=>segment?excludeStudyTime([segment],[...others,...(data.cut??[])]):[]);
  return {source,taken:source.flatMap(segment=>segment?others.filter(({date,startMin,endMin})=>date===segment.date&&startMin<segment.endMin&&segment.startMin<endMin)
      .map(other=>({...other,startMin:Math.max(other.startMin,segment.startMin),endMin:Math.min(other.endMin,segment.endMin)})):[]),
    segments:[...parts.map(([first=null])=>first),...parts.flatMap(([,...rest])=>rest)]};
}
export async function saveTimerRecord(uid,data,options){
  globalThis.recordSends=(globalThis.recordSends??0)+1; // 이 창이 보낸 횟수
  const plan=await previewTimerRecord(uid,data),{segments}=plan;
  options?.onPlan?.(plan);
  if(localStorage.getItem('fixture:reject'))throw Error('permission-denied');
  if(!segments.some(Boolean))return;
  const queued=offline();
  // 문서 ID가 시작 시각 기준이라 같은 타이머를 다시 저장하면 덮어쓴다.
  writeRecords([...readRecords().filter(record=>!same(uid,data)(record)),{uid,...data,segments,state:queued?'queued':'synced'}]);
  if(!queued)return;
  options?.onQueued?.();
  await new Promise(()=>{});
}
export const findTimerRecord=async(uid,timer,{server=false}={})=>{
  if(server&&offline())throw Error('unavailable');
  return readRecords().find(same(uid,timer))?.state??null;
};
// 지켜보는 기록마다 결과를 따로 준다: settleRecord(시작 시각, 'synced' | null(거절) | Error(지켜보지 못함))
const watches=new Map(),overlaps=new Set();
globalThis.watchedRecords=()=>[...watches.keys()];
globalThis.settleRecord=(startTs,state)=>{
  const {uid,timer,onState,onError}=watches.get(startTs);
  if(state instanceof Error){onError(state);return;}
  writeRecords(readRecords().flatMap(record=>!same(uid,timer)(record)?[record]:state?[{...record,state}]:[]));
  onState(state);
};
// 겹친 상대 기록(시작 시각으로 가리킨다)을 서버가 받거나(true) 거절한다(false). Error면 지켜보지 못하게 된다.
globalThis.settleOverlap=(startTs,accepted)=>{
  if(accepted instanceof Error){overlaps.forEach(check=>check(accepted));return;}
  writeRecords(readRecords().flatMap(record=>record.startTs!==startTs?[record]:accepted?[{...record,state:'synced'}]:[]));
  overlaps.forEach(check=>check());
};
export const watchOverlaps=(uid,timer,onSettled,onError)=>{
  const waiting=timer.taken.filter(item=>item.pending),find=({id})=>readRecords().find(record=>String(record.startTs)===id);
  const check=error=>{if(error){onError(error);return;}if(!waiting.some(item=>find(item)?.state==='queued'))onSettled(waiting.filter(item=>!find(item)));};
  overlaps.add(check);queueMicrotask(()=>check());
  return()=>overlaps.delete(check);
};
export const watchTimerRecord=(uid,timer,onState,onError)=>{watches.set(timer.startTs,{uid,timer,onState,onError});return()=>watches.delete(timer.startTs);};
export const pendingWritesSettled=()=>new Promise(()=>{});
const usePreview=(uid,control)=>{
  const own=control?controlActivities:studyActivities;
  return {activities:own,allActivities:own,blocks:[],oppositeBlocks:[],oppositeActivities:control?studyActivities:controlActivities,loading:false,error:null,
    retryLoading:()=>{},addActivity:()=>{},deleteActivity:()=>{},deleteBlock:async()=>{},updateActivityOrder:()=>{},updateActivityGroup:()=>{},addBlock:async()=>{},
    saveTimer:(data,options)=>saveTimerRecord(uid,data,options)};
};
export const usePlanner=uid=>usePreview(uid,false);
export const useControl=uid=>usePreview(uid,true);
export const useDayPlans=()=>({versions:[],entries:[],loading:false,error:null,retry:()=>{}});
