// 꺼진 타이머 복구 화면 테스트용 데이터. 저장한 기록은 화면을 새로 불러와도 남게 localStorage('fixture:records')에 둔다.
// localStorage('fixture:offline')이 있으면 기록이 기기에만 들어가고(queued) 서버 응답이 오지 않는다.
const studyActivities=[{id:'lecture',name:'강의',color:'#ef4444'}];
const controlActivities=[{id:'move',name:'이동',group:'controlled',color:'#2563eb'}];
const readRecords=()=>JSON.parse(localStorage.getItem('fixture:records')||'[]');
const writeRecords=records=>localStorage.setItem('fixture:records',JSON.stringify(records));
const same=(uid,timer)=>record=>record.uid===uid&&record.control===timer.control&&record.startTs===timer.startTs;
export async function saveTimerRecord(uid,data,options){
  const offline=Boolean(localStorage.getItem('fixture:offline'));
  // 문서 ID가 시작 시각 기준이라 같은 타이머를 다시 저장하면 덮어쓴다.
  writeRecords([...readRecords().filter(record=>!same(uid,data)(record)),{uid,...data,state:offline?'queued':'synced'}]);
  if(!offline)return;
  options?.onQueued?.();
  await new Promise(()=>{});
}
export const findTimerRecord=async(uid,timer)=>readRecords().find(same(uid,timer))?.state??null;
export const watchTimerRecord=(uid,timer,onState)=>{globalThis.settleRecord=onState;return()=>{globalThis.settleRecord=null;};};
const usePreview=(uid,control)=>{
  const own=control?controlActivities:studyActivities;
  return {activities:own,allActivities:own,blocks:[],oppositeBlocks:[],oppositeActivities:control?studyActivities:controlActivities,loading:false,error:null,
    retryLoading:()=>{},addActivity:()=>{},deleteActivity:()=>{},deleteBlock:async()=>{},updateActivityOrder:()=>{},updateActivityGroup:()=>{},addBlock:async()=>{},
    saveTimer:(data,options)=>saveTimerRecord(uid,data,options)};
};
export const usePlanner=uid=>usePreview(uid,false);
export const useControl=uid=>usePreview(uid,true);
export const useDayPlans=()=>({versions:[],entries:[],loading:false,error:null,retry:()=>{}});
