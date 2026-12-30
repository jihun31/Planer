const {runDomTest}=require('./helpers/dom-harness.cjs');

// 공부 타이머를 멈추는 순간 협동 레이드 기여도가 잠깐 줄었다 늘며 "데미지" 로그가 한 번 더 붙지 않는지 본다.
runDomTest(__filename,{
  fixture:'tests/fixtures/timer-stop-raid.html',
  stubs:{
    '/features/planner/usePlanner':'tests/fixtures/timer-stop-raid-data.jsx','/features/planner/useControl':'tests/fixtures/timer-stop-raid-data.jsx',
    '/features/plans/useDayPlans':'tests/fixtures/timer-stop-raid-data.jsx',
    '/useGroupRaid':'tests/fixtures/timer-stop-raid-data.jsx','/groupService':'tests/fixtures/timer-stop-raid-data.jsx',
    '/tonkatsu/useTonkatsu':'tests/fixtures/timer-stop-raid-data.jsx',
  },
  timeout:60000,
  window:{width:1360,height:980,offscreen:true},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message='UI timed out',limit=8000)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>limit)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const fixture=globalThis.raidFixture;
    const chip=[...document.querySelectorAll('.act-chip-start')].find(button=>button.textContent==='강의');
    await wait(()=>chip,'Activity chip missing');
    chip.click();await wait(()=>document.querySelector('.timer-running'),'Timer did not start');
    await wait(()=>minuteTicks.length>0,'Raid sync did not register its minute tick');

    // 12분 지난 것처럼 시계를 옮기고 1분 갱신을 돌린다: 12분 = 0.2 데미지.
    const realNow=Date.now,shift=12*60000;
    Date.now=()=>realNow()+shift;
    minuteTicks.forEach(tick=>tick());
    await wait(()=>fixture.raid.contributions['raid-user']===0.2,'Running minutes were not counted: '+JSON.stringify(fixture.calls));
    await new Promise(resolve=>setTimeout(resolve,300));
    const beforeStop=fixture.calls.length;

    [...document.querySelectorAll('button')].find(button=>button.textContent.includes('정지 & 기록')).click();
    await wait(()=>fixture.saves===1,'Stop did not save');
    await new Promise(resolve=>setTimeout(resolve,500));
    Date.now=realNow;
    const after=fixture.calls.slice(beforeStop),logs=fixture.raid.logs;

    // 켜 둔 채 꺼진 타이머를 묻는 동안에는 그 타이머로 쌓은 기여도를 줄이지 않고, 버리면 기록에 맞춘다.
    const answer=openTimerQuestion();
    fixture.raid={...fixture.raid,contributions:{'raid-user':1.5}};pushRaid();
    await new Promise(resolve=>setTimeout(resolve,3600));
    const asking=fixture.raid.contributions['raid-user'];
    answer();
    await wait(()=>fixture.raid.contributions['raid-user']===0.2,'Contribution was not corrected after the answer');
    return JSON.stringify({after,contribution:fixture.raid.contributions['raid-user'],logs,asking});
  })()`);
  const {after,contribution,logs,asking}=JSON.parse(result);
  const assert=require('node:assert/strict');
  assert.deepEqual(after.filter(call=>call.nextMine<0.2),[],'Stopping the timer lowered the raid contribution: '+result);
  assert.equal(contribution,0.2);
  assert.equal(asking,1.5,'Raid contribution dropped while the timer question was open');
  assert.equal(logs.length,1,'Stopping the timer added another damage log: '+JSON.stringify(logs));
});
