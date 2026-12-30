// 켜 둔 타이머가 있는 채 앱이 꺼지면 다시 켰을 때 묻고, 저장이 끝난 타이머는 다시 묻지 않는다.
const {once}=require('node:events');
const {runDomTest}=require('./helpers/dom-harness.cjs');

const DATA='tests/fixtures/timer-recovery-data.jsx';
const HELPERS=`
  const assert=(condition,message)=>{if(!condition)throw Error(message);};
  const wait=async(predicate,message)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const minute=60000;
  const chip=(root,name)=>[...document.querySelectorAll(root+' .act-chip-start')].find(button=>button.textContent===name);
  const dialog=()=>document.querySelector('dialog.timer-recovery-dialog[open]');
  const button=(root,name)=>[...(root?.querySelectorAll('button')||[])].find(item=>item.textContent.includes(name));
  const kept=()=>Object.keys(localStorage).filter(key=>key.startsWith('planer:timer:v1:'));
  const records=()=>JSON.parse(localStorage.getItem('fixture:records')||'[]');
  const lengthOf=record=>record.segments.reduce((sum,item)=>sum+item.endMin-item.startMin,0);
  const running=()=>document.querySelector('.timer-running .timer-activity')?.textContent;
  const seed=(uid,value)=>localStorage.setItem('planer:timer:v1:'+uid+':'+(value.control?'control':'planner')+':'+value.startTs,JSON.stringify(value));
  const lecture={activityId:'lecture',activityName:'강의',activityColor:'#ef4444'};
  await wait(()=>chip('#study','강의')&&chip('#control','이동'),'Fixture did not render');
`;

runDomTest(__filename,{
  fixture:'tests/fixtures/timer-recovery.html',
  stubs:{'/features/planner/usePlanner':DATA,'/features/planner/useControl':DATA,'/features/plans/useDayPlans':DATA,'/timerRecords':DATA},
  timeout:150000,
  window:{width:1360,height:980,offscreen:true},
},async({win})=>{
  const run=(target,body)=>target.webContents.executeJavaScript(`(async()=>{${HELPERS}${body}})()`);
  const reload=async target=>{const loaded=once(target.webContents,'did-finish-load');target.webContents.reload();await loaded;};

  // 타이머를 켜면 기기에 남는다. 90분 전에 켜서 30분 전까지 켜져 있던 것으로 바꾼 뒤 화면을 새로 불러온다.
  await run(win,`
    chip('#study','강의').click();await wait(()=>running()==='강의'&&kept().length===1,'Running timer was not kept on this device');
    const value=JSON.parse(localStorage.getItem(kept()[0]));localStorage.removeItem(kept()[0]);
    seed('alice',{...value,startTs:value.startTs-90*minute,seenTs:value.seenTs-30*minute});`);
  await reload(win);
  await run(win,`
    await wait(dialog,'Recovery was not offered after restart');
    assert(records().length===0&&!running(),'Something was recorded before the user answered');
    assert(dialog().textContent.includes('강의'),'Dialog does not name the activity');
    const submit=button(dialog(),'기록');
    // 기본 끝난 시각은 마지막으로 켜져 있던 시각이라 꺼져 있던 30분은 들어가지 않는다.
    assert(submit.textContent==='1h 기록','Default end includes the time the app was off: '+submit.textContent);
    submit.click();await wait(()=>!dialog(),'Dialog stayed after recording');
    assert(records().length===1&&lengthOf(records()[0])===60&&kept().length===0,'Record: '+JSON.stringify(records()));
    assert(recoveryCredits.length===1,'Focus session credit was not requested');`);
  await reload(win);
  await run(win,`await pause(400);assert(!dialog()&&records().length===1,'A recorded timer was offered again');`);

  // 이어서 하기: 처음 시작 시각 그대로 재고, 정지하면 기록은 한 건이다.
  await run(win,`localStorage.setItem('fixture:records','[]');const now=Date.now();
    seed('alice',{startTs:now-90*minute,control:false,metadata:{activityId:null,customName:'독서',customColor:'#22c55e',learningIncluded:true},seenTs:now-30*minute});`);
  await reload(win);
  await run(win,`
    await wait(dialog,'Second recovery was not offered');
    button(dialog(),'이어서 하기').click();
    await wait(()=>running()==='독서','Timer did not resume');
    assert(!dialog()&&kept().length===1&&records().length===0,'Resume left the wrong state');
    await wait(()=>document.querySelector('#study .timer-display').textContent.startsWith('1:30:'),'Resumed clock: '+document.querySelector('#study .timer-display').textContent);
    document.querySelector('#study .timer-btn-stop').click();
    await wait(()=>records().length===1&&kept().length===0,'Resumed timer was not saved once');
    assert(lengthOf(records()[0])===90&&records()[0].metadata.learningIncluded===true,'Resumed record: '+JSON.stringify(records()));`);
  await reload(win);
  await run(win,`await pause(400);assert(!dialog(),'A saved timer was offered again');`);

  // 버리기, 깨진 값, 저장이 끝났는데 남은 값(저장 직후 강제 종료).
  await run(win,`const now=Date.now();
    seed('alice',{startTs:now-20*minute,control:true,metadata:{activityId:'move',activityName:'이동',activityColor:'#2563eb',group:'controlled'},seenTs:now-10*minute});
    seed('alice',{startTs:now-50*minute,control:false,metadata:lecture,seenTs:now-40*minute});
    localStorage.setItem('fixture:records',JSON.stringify([{uid:'alice',control:false,startTs:now-50*minute,segments:[{date:'2026-01-01',startMin:0,endMin:10}],state:'synced'}]));
    localStorage.setItem('planer:timer:v1:alice:planner:1','{broken');
    localStorage.setItem('planer:timer:v1:alice:planner:2',JSON.stringify({startTs:2,control:false,seenTs:3,metadata:{activityId:7}}));`);
  await reload(win);
  await run(win,`
    await wait(dialog,'Control timer was not offered');
    assert(dialog().textContent.includes('이동'),'Asked about the wrong timer: '+dialog().textContent);
    await wait(()=>kept().length===1,'Broken or already saved values were kept: '+kept());
    button(dialog(),'버리기').click();await wait(()=>!dialog(),'Dialog stayed after discarding');
    assert(kept().length===0&&records().length===1&&!running(),'Discard left something behind');`);

  // 오프라인에서 정지하고 앱을 껐다 켜면 결과를 이어서 지켜보고, 거절되면 알린다.
  await run(win,`localStorage.setItem('fixture:records','[]');localStorage.setItem('fixture:offline','1');const now=Date.now();
    seed('alice',{startTs:now-45*minute,control:false,metadata:lecture,seenTs:now});`);
  await reload(win);
  await run(win,`
    await wait(dialog,'Offline recovery was not offered');button(dialog(),'이어서 하기').click();
    await wait(()=>running()==='강의','Offline timer did not resume');
    document.querySelector('#study .timer-btn-stop').click();
    await wait(()=>document.querySelector('#study').textContent.includes('연결되면 보낼게요'),'Offline stop did not finish');
    assert(kept().length===1,'Unsent record is not remembered on this device');`);
  await reload(win);
  await run(win,`
    await wait(()=>globalThis.settleRecord&&document.querySelector('#study').textContent.includes('연결되면 보낼게요'),'Unsent record is not watched after restart');
    assert(!dialog(),'Unsent record was offered as a running timer');
    settleRecord(null);await wait(()=>document.querySelector('.timer-save-alert'),'Rejection after restart was silent');
    localStorage.removeItem('fixture:offline');
    button(document.querySelector('.timer-save-alert'),'다시 저장').click();
    await wait(()=>!document.querySelector('.timer-save-alert')&&kept().length===0,'Retry did not clear the alert');
    assert(records().length===1&&lengthOf(records()[0])===45,'Retry duplicated the record: '+JSON.stringify(records()));`);

  // 계정 전환: 다른 계정에는 묻지 않고, 돌아오면 묻는다.
  await run(win,`localStorage.setItem('fixture:records','[]');
    chip('#study','강의').click();await wait(()=>running()==='강의','Timer did not start');
    setRecoveryUser('bob');await wait(()=>!running(),'Old account timer is still shown');await pause(400);
    assert(!dialog(),'Another account was asked about this timer');
    setRecoveryUser('alice');await wait(dialog,'Timer was not offered after coming back');
    button(dialog(),'버리기').click();await wait(()=>!dialog()&&kept().length===0,'Discard failed');`);
  return 'ok';
});
