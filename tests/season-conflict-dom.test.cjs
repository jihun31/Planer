// 시즌 탭: 창을 열어 둔 사이 다른 기기가 바꾸거나 저장이 거절됐을 때 — 다른 시즌을 끝내지 않고, 입력을 지우지 않고, 거짓 성공 안내를 띄우지 않고, 같은 저장을 되풀이하지 않는다.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{fixture:'tests/fixtures/season-conflict.html',timeout:60000,window:{width:1200,height:900}},async({win})=>{
  await win.webContents.executeJavaScript(`new Promise(resolve=>{const wait=()=>document.querySelector('.season-page')?resolve():setTimeout(wait,20);wait();})`);
  const failures=[];
  // 한 경우가 실패해도 나머지를 확인하고 한꺼번에 알린다.
  const scenario=async(name,code)=>{
    try{
      await win.webContents.executeJavaScript(`(async()=>{
        const assert=(condition,message)=>{if(!condition)throw Error(message);};
        const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        const wait=async(predicate,message)=>{const start=Date.now();while(!predicate()){if(Date.now()-start>5000)throw Error(message);await sleep(20);}};
        const button=(text,root=document)=>[...root.querySelectorAll('button')].find(item=>item.textContent.trim().includes(text));
        const setValue=(input,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
        const dialog=()=>document.querySelector('[role="dialog"]');
        const alerts=()=>[...document.querySelectorAll('[role="alert"]')].map(item=>item.textContent).join(' / ');
        const otherDevice=async next=>{globalThis.server=next;globalThis.patch({board:next});await sleep(80);};
        while(dialog()){button('✕',dialog()).click();await sleep(50);}
        globalThis.answer='save';globalThis.requests=0;globalThis.server=globalThis.board;
        globalThis.patch({board:globalThis.board,error:null,blocks:[]});
        await wait(()=>document.querySelector('.season-title')?.textContent==='겨울 시즌','Board was not reset');
        ${code}
      })()`);
      console.log('통과:',name);
    }catch(error){failures.push(`${name} → ${error.message}`);console.log('실패:',name,'→',error.message);}
  };

  await scenario('마무리 창을 연 사이 다음 시즌이 시작됨',`
    document.querySelector('[title="시즌 설정"]').click();
    await wait(()=>dialog(),'Settings did not open');
    button('시즌 마무리',dialog()).click();
    await wait(()=>button('다음',dialog()),'Close dialog did not open');
    button('다음',dialog()).click();
    await wait(()=>button('시즌 2 시작하기',dialog()),'Next-season form missing');
    await otherDevice(globalThis.nextBoard);
    dialog()?.requestSubmit();
    await sleep(150);
    assert(globalThis.server.season.number===2,'The new season was closed: '+globalThis.server.season.number);
    assert(!dialog(),'The stale dialog must close');
  `);
  await scenario('설정 창을 연 사이 다음 시즌이 시작됨',`
    document.querySelector('[title="시즌 설정"]').click();
    await wait(()=>dialog(),'Settings did not open');
    await otherDevice(globalThis.nextBoard);
    dialog()?.requestSubmit();
    await sleep(150);
    assert(globalThis.server.season.title==='다른 기기의 봄','Old settings overwrote the new season: '+globalThis.server.season.title);
  `);
  await scenario('자동 시간 동기화가 거절됨',`
    globalThis.answer='refuse';
    const {linkedFrom:date}=globalThis.board.stats[0];
    globalThis.patch({blocks:[{date,activityId:'act',startMin:0,endMin:60}]});
    await sleep(600);
    assert(globalThis.requests===1,'The same refused sync was sent '+globalThis.requests+' times');
    assert(alerts().includes('반영하지 못했어요'),'Refused sync was not reported: '+alerts());
    globalThis.answer='save';
    globalThis.patch({blocks:[{date,activityId:'act',startMin:0,endMin:120}]});
    await wait(()=>globalThis.server.stats[0].hours===2,'New records were not synced');
  `);
  await scenario('첫 시즌 만들기가 실패함',`
    await otherDevice(globalThis.emptyBoard);
    const title=()=>document.querySelector('.season-empty-card input[placeholder]');
    setValue(title(),'내가 쓴 이름');
    globalThis.answer='refuse';
    button('시즌 시작하기').click();
    await wait(()=>alerts(),'No error on the first-season form');
    globalThis.answer='offline';
    button('시즌 시작하기').click();
    await wait(()=>alerts().includes('인터넷에 연결되면'),'Offline notice missing: '+alerts());
    assert(title().value==='내가 쓴 이름','Input was lost: '+title().value);
    globalThis.answer='save';
    button('시즌 시작하기').click();
    await wait(()=>document.querySelector('.season-title')?.textContent==='내가 쓴 이름','First season was not saved');
  `);
  await scenario('고치던 퀘스트가 다른 기기에서 지워짐',`
    button('수정').click();
    await wait(()=>dialog(),'Quest dialog did not open');
    setValue(dialog().querySelector('input[placeholder^="예: 기업분석"]'),'고친 이름');
    globalThis.server={...globalThis.board,activeQuests:[]};
    button('저장',dialog()).click();
    await wait(()=>dialog()?.querySelector('[role="alert"]'),'Conflict not shown in the dialog');
    assert(alerts().includes('다른 기기에서 먼저'),'Conflict text: '+alerts());
    assert(dialog().querySelector('input[placeholder^="예: 기업분석"]').value==='고친 이름','Input was lost');
    button('취소',dialog()).click();
    await wait(()=>!dialog(),'Dialog did not close');
    button('시즌 완료로 기록').click();
    await sleep(150);
    assert(!document.querySelector('[role="status"]'),'False success notice: '+document.querySelector('[role="status"]')?.textContent);
  `);
  await scenario('입력 중에 구독이 끊겼다가 이어짐',`
    button('새 퀘스트').click();
    await wait(()=>dialog(),'Quest dialog did not open');
    setValue(dialog().querySelector('input[placeholder^="예: 기업분석"]'),'쓰던 퀘스트');
    globalThis.patch({error:new Error('unavailable')});
    await wait(()=>alerts().includes('불러오지 못했어요'),'Load error missing');
    globalThis.patch({error:null});
    await sleep(80);
    assert(dialog()?.querySelector('input[placeholder^="예: 기업분석"]').value==='쓰던 퀘스트','Draft was lost');
  `);
  await scenario('추가 버튼을 두 번 누름',`
    button('새 퀘스트').click();
    await wait(()=>dialog(),'Quest dialog did not open');
    setValue(dialog().querySelector('input[placeholder^="예: 기업분석"]'),'한 번만');
    await sleep(30);
    dialog().requestSubmit();dialog().requestSubmit();
    await wait(()=>!dialog(),'Quest was not saved');
    assert(globalThis.server.activeQuests.filter(quest=>quest.title==='한 번만').length===1&&globalThis.requests===1,'The quest was sent '+globalThis.requests+' times');
  `);
  await scenario('다른 화면에서 알게 된 저장 문제',`
    for(const [problem,text] of [['refused','저장하지 못한'],['gone','다른 기기에서 먼저'],['pastSeason','지난 시즌에 한'],['unsure','확인하고 있어요'],['stuck','다시 시도하고 있어요']]){
      globalThis.patch({problem});
      await wait(()=>alerts().includes(text),problem+' notice missing: '+alerts());
    }
    button('닫기').click();
    await wait(()=>!alerts(),'Notice did not close: '+alerts());
  `);
  if(failures.length)throw Error(`${failures.length}개 실패\n${failures.join('\n')}`);
});
