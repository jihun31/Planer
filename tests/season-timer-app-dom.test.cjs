// 진짜 App.jsx에서 시즌 목표와 타이머의 기기 보관 기록이 함께 남아 있을 때: 두 안내가 서로 가리지 않고, 한쪽을 처리해도 다른 쪽 보관 기록이 그대로이며, 계정을 바꾸면 둘 다 넘어가지 않는다.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/app-shell.html',
  stubs:{'/features/auth/useAuth':'tests/fixtures/app-shell-auth-stub.mjs','/firebase/config':'tests/fixtures/app-shell-firebase-stub.mjs'},
  timeout:90000,
  window:{width:1200,height:800,offscreen:true},
},async({win})=>win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>30000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,50));}};
    const user=uid=>({uid,displayName:uid,metadata:{creationTime:'2026-01-01T00:00:00Z'}});
    const hour=3600000,day=new Date(Date.now()-24*hour).toLocaleDateString('sv-SE');
    const timerKey=startTs=>'planer:timer:v1:alice:planner:'+startTs;
    const timer=(startTs,name,segments)=>localStorage.setItem(timerKey(startTs),JSON.stringify({startTs,control:false,metadata:{activityId:null,customName:name},seenTs:startTs+hour,segments}));
    const stopped=Date.now()-24*hour,left=Date.now()-3*hour;
    timer(stopped,'정지한 공부',[{date:day,startMin:60,endMin:120}]);
    timer(left,'켜 둔 공부');
    const seasonKey='planer-season-edit:alice:'+(Date.now()-hour);
    const seasonEdit=JSON.stringify({type:'setSubquestDone',args:{questId:'q1',subId:'s1',done:true,now:Date.now()-hour}});
    localStorage.setItem(seasonKey,seasonEdit);
    localStorage.setItem('planer-season-edit:alice:1','{손상');

    await wait(()=>globalThis.setAppAuth,'auth stub missing');
    setAppAuth(user('alice'));
    const seasonAlert=()=>[...document.querySelectorAll('.habit-error[role=alert]')].find(item=>item.textContent.includes('시즌 목표'));
    const timerAlert=()=>document.querySelector('.timer-save-alert');
    const question=()=>document.querySelector('dialog.timer-recovery-dialog[open]');
    await wait(question,'Timer question did not open');
    await wait(seasonAlert,'Season problem did not show');
    await wait(()=>timerAlert()?.textContent.includes('다시 확인'),'Timer alert did not show');
    assert(!document.body.innerText.includes('문제가 발생했습니다'),'ErrorBoundary crash');
    const season=seasonAlert().getBoundingClientRect(),saves=timerAlert().getBoundingClientRect();
    assert(season.height>0&&saves.height>0&&(saves.bottom<=season.top||season.bottom<=saves.top),'Alerts overlap: '+JSON.stringify([saves,season]));

    // 켜 둔 타이머를 버려도 정지한 기록과 시즌 작업은 남는다. 시즌 안내를 닫아도 타이머 안내는 남는다.
    globalThis.confirm=()=>true;
    question().querySelector('.study-gap-cancel').click();
    await wait(()=>!question(),'Timer question did not close');
    assert(!localStorage.getItem(timerKey(left))&&localStorage.getItem(timerKey(stopped)),'Only the discarded timer must be removed');
    seasonAlert().querySelector('button').click();
    await wait(()=>!seasonAlert(),'Season problem did not close');
    assert(timerAlert(),'Timer alert must stay');
    assert(localStorage.getItem(seasonKey)===seasonEdit,'Season edit must stay on this device');

    // 계정을 바꾸면 이전 계정의 안내가 사라지고 보관 기록은 그대로다.
    setAppAuth(user('bob'));
    await wait(()=>document.querySelector('.header .user-name')?.textContent==='bob'&&!timerAlert(),'Account did not switch');
    assert(!seasonAlert()&&!question(),'Alerts of the previous account must not show');
    assert(localStorage.getItem(timerKey(stopped))&&localStorage.getItem(seasonKey)===seasonEdit,'Kept records of the previous account must stay');
    return 'season + timer in App OK';
  })()`));
