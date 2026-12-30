// 오프라인에서 타이머를 정지해도 다음 타이머를 쓸 수 있고, 뒤늦게 온 거절은 알린다.
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/timer-switch.html',
  stubs:{'/features/planner/usePlanner':'tests/fixtures/timer-switch-data.jsx','/features/planner/useControl':'tests/fixtures/timer-switch-data.jsx','/features/plans/useDayPlans':'tests/fixtures/timer-switch-data.jsx'},
  timeout:90000,
  window:{width:1360,height:980,offscreen:true},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message,limit=8000)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>limit)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}return performance.now()-start;};
    const chip=(root,name)=>[...document.querySelectorAll(root+' .act-chip-start')].find(button=>button.textContent===name);
    const floatName=()=>document.querySelector('.float-timer .ft-name')?.textContent;
    const stop=()=>document.querySelector('.float-timer .ft-stop').click();
    const prompt=()=>document.querySelector('dialog.timer-switch-dialog[open]');
    const closePrompt=()=>[...prompt().querySelectorAll('button')].find(button=>button.textContent==='종료').click();
    const alertBox=()=>document.querySelector('.timer-save-alert');
    const alertButton=name=>[...alertBox().querySelectorAll('button')].find(button=>button.textContent===name);
    await wait(()=>chip('#study','강의')&&chip('#control','유튜브'),'Fixture did not render');

    // 정각 직후의 정지는 저장할 구간이 없다. 켠 뒤 2분이 지난 것으로 시계를 옮겨 실제로 저장하는 정지를 만든다.
    const realNow=Date.now;let shift=0;Date.now=()=>realNow()+shift;
    const minutesOf=data=>data.segments.reduce((sum,item)=>sum+item.endMin-item.startMin,0);
    // 저장은 기기에만 들어가고(onQueued) 서버 응답은 오지 않는다.
    const sends=[];
    globalThis.timerSwitchBeforeSave=(data,options)=>new Promise((resolve,reject)=>{sends.push({data,resolve,reject});options?.onQueued?.();});
    chip('#study','강의').click();await wait(()=>floatName()==='강의','Study timer did not start');
    shift+=120000;stop();
    const waited=await wait(prompt,'Next activity prompt is blocked by the unanswered save',5000);
    assert(minutesOf(sends[0].data)===2,'Stop did not save a real interval: '+JSON.stringify(sends[0].data.segments));
    assert(prompt().textContent.includes('기기에 저장했어요'),'Prompt does not say the record is only on this device: '+prompt().textContent);
    closePrompt();await wait(()=>!prompt(),'Prompt did not close');
    assert(document.querySelector('#study .timer-block').textContent.includes('연결되면 보낼게요'),'Queued note is missing');
    chip('#control','유튜브').click();await wait(()=>floatName()==='유튜브','Next timer did not start after an offline stop');
    assert(sends.length===1&&!alertBox(),'Unexpected save or alert');

    // 연결된 뒤 서버가 거절하면, 다른 타이머가 도는 중에도 알리고 다시 저장할 수 있다.
    sends[0].reject(Error('permission-denied'));
    await wait(alertBox,'Late rejection was silent');
    assert(/기록 · 강의 \\(\\d+월 \\d+일 \\d\\d:\\d\\d 시작, 2m\\)/.test(alertBox().textContent),'Alert does not name the record: '+alertBox().textContent);
    assert(!document.querySelector('#study .timer-block').textContent.includes('연결되면 보낼게요'),'Rejected record still looks queued');
    alertButton('다시 저장').click();
    await wait(()=>sends.length===2,'Retry did not save again');
    assert(sends[1].data.startTs===sends[0].data.startTs&&JSON.stringify(sends[1].data.segments)===JSON.stringify(sends[0].data.segments),'Retry changed the record');
    sends[1].resolve();
    await wait(()=>!alertBox(),'Alert stayed after the retry succeeded');
    assert(timerSwitchSaves.length===1,'Record was duplicated: '+timerSwitchSaves.length);

    // 기기에도 아직 들어가지 않은 저장(onQueued 전)은 저장했다고 하지 않는다.
    globalThis.timerSwitchBeforeSave=()=>new Promise(()=>{});
    shift+=120000;stop();
    await new Promise(resolve=>setTimeout(resolve,4500));
    assert(!prompt()&&document.querySelector('#control .timer-btn').textContent.includes('저장 중'),'Unstored record was reported as stored');
    return {waited:Math.round(waited)};
  })()`);
  assert.ok(result.waited<5000);

  // 저장 공간이 없어 기기 사본을 쓰지 못하면, Firestore가 받아 두었다고 해도 기기에 저장했다고 하지 않고 서버를 기다린다.
  const loaded=once(win.webContents,'did-finish-load');win.webContents.reload();await loaded;
  await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const lecture=()=>[...document.querySelectorAll('#study .act-chip-start')].find(button=>button.textContent==='강의');
    const block=()=>document.querySelector('#study .timer-block').textContent;
    const prompt=()=>document.querySelector('dialog.timer-switch-dialog[open]');
    await wait(lecture,'Fixture did not render');
    const realNow=Date.now;let shift=0;Date.now=()=>realNow()+shift;
    let accept;
    globalThis.timerSwitchBeforeSave=(data,options)=>new Promise(resolve=>{accept=resolve;options?.onQueued?.();});
    Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError');};
    await new Promise(resolve=>setTimeout(resolve,300));
    lecture().click();await wait(()=>document.querySelector('.float-timer'),'Timer did not start');
    shift+=120000;document.querySelector('.float-timer .ft-stop').click();
    await new Promise(resolve=>setTimeout(resolve,4500));
    assert(!prompt()&&block().includes('저장할 공간이 없어')&&!block().includes('기기에 저장했어요'),'Unkept record was reported as stored: '+block());
    accept();await wait(prompt,'Prompt did not open after the server accepted');
    assert(!prompt().textContent.includes('기기에 저장했어요')&&!block().includes('저장할 공간이 없어'),'Wrong note after saving');
  })()`);
  return result;
});
