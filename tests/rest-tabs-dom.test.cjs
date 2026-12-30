// 두 탭이 같은 휴식을 불러와 각각 마쳐도 한 번만 저장한다(저장하는 중에도, 다른 탭이 이미 마친 뒤에도).
const {runDomTest}=require('./helpers/dom-harness.cjs');

const DATA='tests/fixtures/timer-recovery-data.jsx';
const WINDOW={width:1100,height:800,offscreen:true};
const HELPERS=`
  const assert=(condition,message)=>{if(!condition)throw Error(message+' '+JSON.stringify({sends:sends(),session:session(),body:review()?.textContent}));};
  const wait=async(predicate,message)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)assert(false,message);await new Promise(resolve=>setTimeout(resolve,20));}};
  const review=()=>document.querySelector('dialog.planer-rest-review[open]');
  const end=()=>[...review().querySelectorAll('button')].find(item=>item.textContent==='종료').click();
  const sends=()=>globalThis.recordSends??0;
  const session=()=>JSON.parse(localStorage.getItem('planer:rest-plan:v1:alice')||'null')?.session;
`;

runDomTest(__filename,{
  fixture:'tests/fixtures/timer-recovery.html',
  stubs:{'/features/planner/usePlanner':DATA,'/features/planner/useControl':DATA,'/features/plans/useDayPlans':DATA,'/timerRecords':DATA},
  timeout:90000,
  window:WINDOW,
},async({win,BrowserWindow,url})=>{
  const run=(target,body)=>target.webContents.executeJavaScript(`(async()=>{${HELPERS}${body}})()`);
  const {offscreen,...size}=WINDOW;
  const second=new BrowserWindow({show:false,...size,webPreferences:{contextIsolation:true,sandbox:true,backgroundThrottling:false,offscreen}});
  const open=async offline=>{
    await run(win,`localStorage.clear();${offline?"localStorage.setItem('fixture:offline','1');":''}
      const startTs=Date.now()-60*60000;
      localStorage.setItem('planer:rest-plan:v1:alice',JSON.stringify({minutes:10,session:{startTs,endTs:startTs+10*60000,name:'휴식',action:''}}));`);
    for(const target of [win,second]){await target.loadURL(url);await run(target,`await wait(review,'Rest review did not open');`);}
  };
  // 첫 탭이 저장하는 동안 둘째 탭도 마친다.
  await open(true);
  await run(win,`end();await wait(()=>sends()===1,'First tab did not save');`);
  await run(second,`end();await wait(()=>!review(),'Second tab review stayed');assert(sends()===0,'Both tabs saved the same rest');`);
  await run(win,`await wait(()=>!review()&&!session(),'First tab did not finish');assert(sends()===1,'Rest was saved again');`);
  // 첫 탭이 모두 마친 뒤 둘째 탭에 남아 있던 창에서 마친다.
  await open(false);
  await run(win,`end();await wait(()=>!review()&&!session(),'First tab did not finish');`);
  return run(second,`end();await wait(()=>!review(),'Second tab review stayed');assert(sends()===0&&!session(),'A finished rest was saved again');return 'ok';`);
});
