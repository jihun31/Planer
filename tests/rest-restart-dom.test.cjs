// 휴식을 켠 채 앱을 끄고 정한 시간이 지난 뒤 다시 켜면, 꺼 둔 시간은 휴식으로 기록하지 않는다.
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/timer-switch.html',
  stubs:{'/features/planner/usePlanner':'tests/fixtures/timer-switch-data.jsx','/features/planner/useControl':'tests/fixtures/timer-switch-data.jsx','/features/plans/useDayPlans':'tests/fixtures/timer-switch-data.jsx'},
  timeout:60000,
  window:{width:1360,height:980,offscreen:true},
},async({win})=>{
  // 2시간 전에 시작한 10분 휴식을 남긴 채 앱을 다시 켠다.
  await win.webContents.executeJavaScript(`(()=>{const startTs=Date.now()-120*60000;
    localStorage.setItem('planer:rest-plan:v1:switch-user',JSON.stringify({minutes:10,session:{startTs,endTs:startTs+10*60000,name:'휴식',action:''}}));})()`);
  const loaded=once(win.webContents,'did-finish-load');
  win.webContents.reload();
  await loaded;
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const wait=async(predicate,message)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const button=name=>[...document.querySelectorAll('dialog.planer-rest-review[open] button')].find(item=>item.textContent===name);
    await wait(()=>button('종료'),'Rest review did not open after restart');
    const extendDisabled=button('휴식 연장').disabled;
    button('종료').click();
    await wait(()=>timerSwitchSaves.length===1,'Rest was not saved');
    return {extendDisabled,minutes:timerSwitchSaves[0].segments.reduce((sum,item)=>sum+item.endMin-item.startMin,0)};
  })()`);
  assert.deepEqual(result,{extendDisabled:true,minutes:10});
  return result;
});
