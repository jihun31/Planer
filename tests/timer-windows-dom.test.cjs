// 창이 둘일 때: 다른 창에서 켜 둔 타이머는 꺼진 것으로 묻지 않고, 그 창이 강제로 꺼지면 남은 창이 묻는다.
const {runDomTest}=require('./helpers/dom-harness.cjs');

const DATA='tests/fixtures/timer-recovery-data.jsx';
const WINDOW={width:1100,height:800,offscreen:true};
const HELPERS=`
  const assert=(condition,message)=>{if(!condition)throw Error(message);};
  const state=()=>' '+JSON.stringify({running:running(),kept:kept(),block:document.querySelector('#study .timer-block')?.textContent.slice(0,120)});
  const wait=async(predicate,message,limit=8000)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>limit)throw Error(message+state());await new Promise(resolve=>setTimeout(resolve,20));}};
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const lecture=()=>[...document.querySelectorAll('#study .act-chip-start')].find(button=>button.textContent==='강의');
  const dialog=()=>document.querySelector('dialog.timer-recovery-dialog[open]');
  const kept=()=>Object.keys(localStorage).filter(key=>key.startsWith('planer:timer:v1:'));
  const running=()=>document.querySelector('.timer-running .timer-activity')?.textContent;
  await wait(lecture,'Fixture did not render');
`;

runDomTest(__filename,{
  fixture:'tests/fixtures/timer-recovery.html',
  stubs:{'/features/planner/usePlanner':DATA,'/features/planner/useControl':DATA,'/features/plans/useDayPlans':DATA,'/timerRecords':DATA},
  timeout:120000,
  window:WINDOW,
},async({win,BrowserWindow,url})=>{
  const run=(target,body)=>target.webContents.executeJavaScript(`(async()=>{${HELPERS}${body}})()`);
  const start=`lecture().click();await wait(()=>running()==='강의'&&kept().length===1,'Timer did not start');`;
  await run(win,start);
  const {offscreen,...size}=WINDOW;
  const second=new BrowserWindow({show:false,...size,webPreferences:{contextIsolation:true,sandbox:true,backgroundThrottling:false,offscreen}});
  await second.loadURL(url);
  await run(second,`await pause(600);assert(!dialog(),'Asked about a timer running in another window');`);

  // 첫 창이 정지하고 저장하면 둘째 창은 그대로 지나간다.
  await run(win,`document.querySelector('#study .timer-btn-stop').click();await wait(()=>kept().length===0,'First window did not save');
    [...document.querySelectorAll('dialog[open] button')].find(button=>button.textContent==='종료')?.click();`);
  await run(second,`await pause(400);assert(!dialog(),'Asked about a timer the other window saved');`);

  // 둘째 창을 연 뒤에 켠 타이머도, 첫 창이 강제로 꺼지면 둘째 창이 묻고 이어받는다.
  await run(win,start);
  await run(second,`await pause(600);assert(!dialog(),'Asked before the other window closed');`);
  // destroy()만 하면 바쁜 PC에서는 화면 프로세스가 몇 초 뒤에야 끝나 그때까지 잠금이 남는다. 충돌처럼 바로 끝낸다.
  win.webContents.forcefullyCrashRenderer();
  win.destroy();
  await run(second,`await wait(dialog,'Timer of the closed window was not offered',30000);
    [...dialog().querySelectorAll('button')].find(button=>button.textContent==='이어서 하기').click();
    await wait(()=>running()==='강의','Second window did not resume');
    assert(kept().length===1&&!dialog(),'Resume left the wrong state');`);

  // 평소처럼 창을 닫아도 남은 창이 이어받는다.
  const third=new BrowserWindow({show:false,...size,webPreferences:{contextIsolation:true,sandbox:true,backgroundThrottling:false,offscreen}});
  await third.loadURL(url);
  await run(third,`await pause(600);assert(!dialog(),'Asked before the second window closed');`);
  second.close();
  return run(third,`await wait(dialog,'Timer of the normally closed window was not offered',30000);return 'ok';`);
});
