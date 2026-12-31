// 켜 둔 타이머가 있는 채 앱이 꺼지면 다시 켰을 때 묻고, 저장이 끝난 타이머는 다시 묻지 않는다.
const {once}=require('node:events');
const {runDomTest}=require('./helpers/dom-harness.cjs');

const DATA='tests/fixtures/timer-recovery-data.jsx';
const HELPERS=`
  const assert=(condition,message)=>{if(!condition)throw Error(message);};
  const wait=async(predicate,message)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message+' '+JSON.stringify({study:document.querySelector('#study .timer-block')?.textContent.slice(0,160),dialog:dialog()?.textContent.slice(0,200),kept:kept(),records:records()}));await new Promise(resolve=>setTimeout(resolve,20));}};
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
  const alerts=()=>[...document.querySelectorAll('.timer-save-alert')];
  const asked=[];let agree=true;window.confirm=message=>{asked.push(message);return agree;};
  const segmentsOf=(start,end)=>{const base=new Date(start);base.setHours(8,0,0,0);if(new Date(start).getHours()<5)base.setDate(base.getDate()-1);
    const pad=value=>String(value).padStart(2,'0');return [{date:base.getFullYear()+'-'+pad(base.getMonth()+1)+'-'+pad(base.getDate()),startMin:Math.round((start-base)/minute),endMin:Math.round((end-base)/minute)}];};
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
    chip('#study','강의').click();await wait(()=>running()==='강의'&&kept().length===1,'Running timer was not kept on this device');`);
  await reload(win);
  await run(win,`await wait(dialog,'Recovery was not offered right after a restart');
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
    const [[start,pieces]]=recoveryCredits;
    assert(recoveryCredits.length===1&&start===records()[0].startTs&&pieces.reduce((sum,[from,to])=>sum+to-from,0)===60*minute,'Focus session credit: '+JSON.stringify(recoveryCredits));`);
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
    agree=false;button(dialog(),'버리기').click();await pause(100);
    assert(dialog()&&kept().length===1&&asked.length===1&&asked[0].includes('이동'),'Discard did not ask first: '+asked);
    agree=true;button(dialog(),'버리기').click();await wait(()=>!dialog(),'Dialog stayed after discarding');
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
    await wait(()=>watchedRecords().length===1&&document.querySelector('#study').textContent.includes('연결되면 보낼게요'),'Unsent record is not watched after restart');
    assert(!dialog(),'Unsent record was offered as a running timer');
    // 45분 전에 켰다. 정지한 초에 따라 45분이나 46분으로 반올림되므로, 다시 저장한 분량은 처음 보낸 것과 비교한다.
    const sentMinutes=lengthOf(records()[0]);assert(sentMinutes===45||sentMinutes===46,'Wrong length: '+sentMinutes);
    settleRecord(watchedRecords()[0],null);await wait(()=>document.querySelector('.timer-save-alert'),'Rejection after restart was silent');
    localStorage.removeItem('fixture:offline');
    button(document.querySelector('.timer-save-alert'),'다시 저장').click();
    await wait(()=>!document.querySelector('.timer-save-alert')&&kept().length===0,'Retry did not clear the alert');
    assert(records().length===1&&lengthOf(records()[0])===sentMinutes,'Retry duplicated the record: '+JSON.stringify(records()));`);

  // 두 기록이 함께 기다릴 때 하나만 거절되면 그것만 알린다. 지켜보지 못하게 되거나 서버에 물어볼 수 없으면 거절이라 하지 않고 다시 확인한다.
  await run(win,`const now=Date.now();
    const first={startTs:now-300*minute,control:false,metadata:lecture,seenTs:now,segments:segmentsOf(now-300*minute,now-290*minute)};
    const second={startTs:now-200*minute,control:true,metadata:{activityId:'move',activityName:'이동',activityColor:'#2563eb',group:'controlled'},seenTs:now,segments:segmentsOf(now-200*minute,now-180*minute)};
    const unsent={startTs:now-100*minute,control:false,metadata:{activityId:null,customName:'독서'},seenTs:now,segments:segmentsOf(now-100*minute,now-70*minute)};
    for(const item of [first,second,unsent])seed('alice',item);
    localStorage.setItem('fixture:offline','1');
    localStorage.setItem('fixture:records',JSON.stringify([first,second].map(item=>({uid:'alice',...item,state:'queued'}))));`);
  await reload(win);
  await run(win,`
    await wait(()=>watchedRecords().length===2&&alerts().length===1,'Two waiting records and one unknown were expected: '+alerts().map(item=>item.textContent));
    assert(alerts()[0].textContent.includes('독서')&&alerts()[0].textContent.includes('확인하지 못했어요')&&!button(alerts()[0],'다시 저장'),'Unknown result looks rejected: '+alerts()[0].textContent);
    const [first,second]=watchedRecords().sort();
    settleRecord(second,null);await wait(()=>alerts().length===2,'Rejected control record is silent');
    assert(alerts().some(item=>/통제 · 이동 .*20m.*저장되지 않았어요/.test(item.textContent)),'Wrong rejected record: '+alerts().map(item=>item.textContent));
    settleRecord(first,Error('permission-denied'));await wait(()=>alerts().length===3,'Broken watch is silent');
    assert(kept().length===3&&records().length===1,'Something was deleted or sent without asking');
    // 아래로 내려도 알림이 보인다.
    scrollTo(0,900);await pause(100);
    const box=alerts()[0].getBoundingClientRect();
    assert(scrollY>100&&box.top>=0&&box.bottom<=innerHeight,'Alert scrolled out of view: '+JSON.stringify({scrollY,top:box.top}));scrollTo(0,0);
    // 휴대폰 집중 화면이 덮어도 그 안에서 다시 확인하고 저장할 수 있다.
    setFocusTimer(true);await pause(50);
    chip('#study','강의').click();await wait(()=>document.querySelector('.timer-focus .timer-save-alert'),'Focus screen hides the failure');
    localStorage.removeItem('fixture:offline');
    const inFocus=name=>[...document.querySelectorAll('.timer-focus .timer-save-alert')].find(item=>item.textContent.includes(name));
    button(inFocus('강의'),'다시 확인').click();
    await wait(()=>watchedRecords().includes(first)&&!inFocus('강의'),'Recheck did not watch again');
    settleRecord(first,'synced');await wait(()=>!kept().some(key=>key.endsWith(':'+first)),'Accepted record is still kept');
    button(inFocus('독서'),'다시 확인').click();await wait(()=>button(inFocus('독서'),'다시 저장'),'Recheck did not find that the record is missing');
    button(inFocus('독서'),'다시 저장').click();button(inFocus('이동'),'다시 저장').click();
    await wait(()=>!document.querySelector('.timer-save-alert'),'Retry in the focus screen did not clear the alerts');
    assert(records().length===3&&records().map(lengthOf).sort().join()==='10,20,30','Records: '+JSON.stringify(records()));
    setFocusTimer(false);await wait(()=>!document.querySelector('.timer-focus'),'Focus screen stayed');
    document.querySelector('#study .timer-btn-stop').click();await wait(()=>!running()&&kept().length===0,'Short timer did not stop');
    localStorage.setItem('fixture:records','[]');`);

  // 이미 기록한 시간: 빼고 남길 분량을 먼저 보여 주고, 남길 것이 없으면 그렇게 말한다.
  // 방금 껐다 켠 타이머의 기본 끝 시각은 고를 수 있는 범위 안이고, 시계가 뒤로 가 시작이 미래인 타이머는 앱을 막지 않고 알린다.
  await run(win,`const now=Date.now();
    localStorage.setItem('fixture:records',JSON.stringify([{uid:'alice',control:false,startTs:1,segments:[...segmentsOf(now-60*minute,now-50*minute),...segmentsOf(now-40*minute,now-30*minute)],state:'synced'}]));
    seed('alice',{startTs:now-60*minute,control:false,metadata:lecture,seenTs:now-10*minute});
    seed('alice',{startTs:now-10*minute,control:false,metadata:{activityId:null,customName:'방금'},seenTs:now+20000});
    seed('alice',{startTs:now+120*minute,control:false,metadata:{activityId:null,customName:'미래'},seenTs:now+121*minute});`);
  await reload(win);
  await run(win,`
    await wait(()=>dialog()&&button(dialog(),'30m 기록'),'Overlap was not shown: '+dialog()?.textContent);
    assert(dialog().textContent.includes('이미 기록한 20m은 빼고 30m만'),'Overlap is not explained: '+dialog().textContent);
    const input=dialog().querySelector('input');
    const set=value=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
    const original=input.value;
    const local=ts=>new Date(ts-new Date(ts).getTimezoneOffset()*minute).toISOString().slice(0,16);
    set(local(Date.now()-53*minute));
    await wait(()=>dialog().textContent.includes('남길 것이 없어요'),'Zero minutes is not explained: '+dialog().textContent);
    assert(button(dialog(),'기록').disabled,'Zero minutes can be recorded');
    set(original);await wait(()=>button(dialog(),'30m 기록'),'Changed end was not planned again');
    button(dialog(),'30m 기록').click();await wait(()=>records().length===2&&dialog()?.textContent.includes('방금'),'Next question did not open');
    assert(lengthOf({segments:records()[1].segments.filter(Boolean)})===30,'Wrong overlap record: '+JSON.stringify(records()));
    const next=dialog().querySelector('input');
    assert(next.value<=next.max&&dialog().querySelector('form').checkValidity(),'Default end cannot be submitted: '+next.value+' > '+next.max);
    button(dialog(),'버리기').click();await wait(()=>!dialog(),'Discard failed');
    const early=[...document.querySelectorAll('.update-banner')].find(item=>item.textContent.includes('미래'));
    assert(early&&kept().length===1,'Timer from the future is silent');
    const realNow=Date.now;Date.now=()=>realNow()+180*minute;
    button(early,'다시 확인').click();await wait(()=>dialog()?.textContent.includes('미래'),'Clock recheck did not ask');
    button(dialog(),'버리기').click();await wait(()=>!dialog()&&kept().length===0,'Discard failed');
    Date.now=realNow;`);

  // 저장이 바로 거절된 뒤 끝난 시각을 바꾸면 안내하는 분량도, 남는 기록도 바꾼 시각까지다. 묻는 창이 알리는 동안 같은 실패를 배너로 겹쳐 알리지 않는다.
  for(const [first,second,label] of [[30,60,'1h 기록'],[60,15,'15m 기록']]){
    await run(win,`const now=Date.now();localStorage.setItem('fixture:records','[]');localStorage.setItem('fixture:reject','1');
      seed('alice',{startTs:Math.floor(now/minute)*minute-90*minute,control:false,metadata:lecture,seenTs:Math.floor(now/minute)*minute-(90-${first})*minute});`);
    await reload(win);
    await run(win,`await wait(()=>dialog()&&button(dialog(),'${first===60?'1h':'30m'} 기록'),'First plan is wrong');
      button(dialog(),' 기록').click();await wait(()=>dialog().querySelector('[role="alert"]'),'Rejection was not shown');
      assert(alerts().length===0&&records().length===0,'The dialog failure is repeated in a banner');
      localStorage.removeItem('fixture:reject');
      const input=dialog().querySelector('input'),start=JSON.parse(localStorage.getItem(kept()[0])).startTs,ts=start+${second}*minute;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,new Date(ts-new Date(ts).getTimezoneOffset()*minute).toISOString().slice(0,16));
      input.dispatchEvent(new Event('input',{bubbles:true}));
      await wait(()=>button(dialog(),'${label}'),'Changed end was not planned: '+dialog().textContent);
      button(dialog(),'${label}').click();await wait(()=>!dialog(),'Dialog stayed or reported another length: '+dialog()?.textContent);
      assert(records().length===1&&lengthOf(records()[0])===${second}&&kept().length===0,'Changed end was ignored: '+JSON.stringify(records()));`);
  }

  // 아직 서버가 받지 않은 기록과 모두 겹치면 기록을 누를 수 있고, 그 기록이 거절되면 이 타이머로 남긴다.
  await run(win,`const now=Date.now();
    localStorage.setItem('fixture:records',JSON.stringify([{uid:'alice',control:false,startTs:1,segments:segmentsOf(now-90*minute,now),state:'queued'}]));
    seed('alice',{startTs:now-60*minute,control:false,metadata:lecture,seenTs:now-30*minute});`);
  await reload(win);
  await run(win,`await wait(()=>dialog()?.textContent.includes('아직 서버로 보내지 못한 기록'),'Pending overlap is not explained: '+dialog()?.textContent);
    button(dialog(),'기록').click();await wait(()=>!dialog(),'Dialog stayed after recording');
    assert(records().length===1&&kept().length===1,'The copy was dropped before the other record was settled');
    // 지켜보지 못하게 되면 저장할 조각이 없어도 0분이 아니라 겹친 시간으로 알린다.
    settleOverlap(1,Error('unavailable'));await wait(()=>alerts().length===1,'Lost watch was silent');
    assert(alerts()[0].textContent.includes('시작, 30m)'),'Overlapped time is not shown: '+alerts()[0].textContent);
    button(alerts()[0],'다시 확인').click();await wait(()=>alerts().length===0,'Recheck did not watch again');
    settleOverlap(1,false);await wait(()=>records().length===1&&kept().length===0,'The time was lost with the rejected record');
    assert(lengthOf({segments:records()[0].segments.filter(Boolean)})===30&&records()[0].metadata.activityId==='lecture','Record: '+JSON.stringify(records()));`);

  // 계정 전환: 다른 계정에는 묻지 않고, 돌아오면 묻는다.
  await run(win,`localStorage.setItem('fixture:records','[]');
    chip('#study','강의').click();await wait(()=>running()==='강의','Timer did not start');
    setRecoveryUser('bob');await wait(()=>!running(),'Old account timer is still shown');await pause(400);
    assert(!dialog(),'Another account was asked about this timer');
    setRecoveryUser('alice');await wait(dialog,'Timer was not offered after coming back');
    button(dialog(),'버리기').click();await wait(()=>!dialog()&&kept().length===0,'Discard failed');`);
  return 'ok';
});
