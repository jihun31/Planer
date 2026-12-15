// 시즌 탭 화면: 불러오는 중·오류·시즌 없음·진행 중 상태, 첫 시즌 시작, 퀘스트 추가·수정·세부 퀘스트·보관함, 저장 실패, 스킬 맵·리포트 모달 열기/닫기.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{fixture:'tests/fixtures/season.html',timeout:60000,window:{width:1200,height:900}},async({win})=>{
  await win.webContents.executeJavaScript(`new Promise(resolve=>{const wait=()=>document.querySelector('.season-page')?resolve():setTimeout(wait,20);wait();})`);
  const step=code=>win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message)=>{const start=Date.now();while(!predicate()){if(Date.now()-start>5000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const button=(text,root=document)=>[...root.querySelectorAll('button')].find(item=>item.textContent.trim().includes(text));
    const setValue=(input,value)=>{const proto=input instanceof HTMLTextAreaElement?HTMLTextAreaElement:input instanceof HTMLSelectElement?HTMLSelectElement:HTMLInputElement;Object.getOwnPropertyDescriptor(proto.prototype,'value').set.call(input,value);input.dispatchEvent(new Event(input instanceof HTMLSelectElement?'change':'input',{bubbles:true}));};
    const dialog=()=>document.querySelector('[role="dialog"]');
    const show=async name=>{globalThis.setScenario(name);await new Promise(resolve=>setTimeout(resolve,80));};
    ${code}
  })()`);

  // 경계 상태: 불러오는 중, 불러오기 실패, 시즌 없음 — 어느 쪽도 크래시 없이 안내만 보인다
  await step(`
    await show('loading');
    assert(document.querySelector('[role="status"]')?.textContent.includes('불러오는 중'),'Loading text missing');
    assert(!document.querySelector('.season-page'),'Season page should not render while loading');
    await show('error');
    assert(document.querySelector('[role="alert"]')?.textContent.includes('불러오지 못했어요'),'Error text missing');
    await show('empty');
    assert(document.querySelector('.season-empty-card h2').textContent.includes('첫 번째 시즌'),'First-season form missing');
  `);

  // 첫 시즌 시작: 기본 4개 분야와 분야마다 첫 스킬 노드가 저장된다. 이름이 비면 저장하지 않는다
  await step(`
    const before=globalThis.writes.length;
    setValue(document.querySelector('.season-empty-card input[placeholder]'),'   ');
    document.querySelector('.season-empty-card').requestSubmit();
    await new Promise(resolve=>setTimeout(resolve,100));
    assert(globalThis.writes.length===before,'Blank season title must not save');
    setValue(document.querySelector('.season-empty-card input[placeholder]'),'새 시즌');
    button('시즌 시작하기').click();
    await wait(()=>globalThis.writes.length===before+1,'First season was not saved');
    const saved=globalThis.writes.at(-1);
    assert(saved.season.title==='새 시즌'&&saved.season.number===1,'Season saved wrong: '+JSON.stringify(saved.season));
    assert(saved.stats.length===4,'Starter stats missing');
    assert(saved.stats.every(stat=>saved.skillTrees[stat.id]?.length===1),'Every starter stat needs a first skill node');
    await wait(()=>document.querySelector('.season-title')?.textContent==='새 시즌','Board did not switch to the active season');
  `);

  // 진행 중 시즌: 퀘스트 목록, 스킬 맵 열기·닫기(버튼·Esc·바깥 클릭)
  await step(`
    await show('active');
    assert(document.querySelector('.season-title').textContent==='겨울 시즌','Active season title wrong');
    assert(document.querySelector('.quest-title').textContent.includes('강의 완강'),'Quest card missing');
    button('스킬 맵').click();
    await wait(()=>dialog()?.getAttribute('aria-label')==='성장 스탯 및 스킬 트리 맵','Skill map did not open');
    assert(dialog().querySelectorAll('.map-stat-btn').length>=6,'Skill map stat buttons missing');
    dialog().querySelector('[aria-label="닫기"]').click();
    await wait(()=>!dialog(),'Close button did not close the skill map');
    button('스킬 맵').click();
    await wait(()=>dialog(),'Skill map did not reopen');
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
    await wait(()=>!dialog(),'Escape did not close the skill map');
    button('스킬 맵').click();
    await wait(()=>dialog(),'Skill map did not reopen again');
    document.querySelector('.modal-overlay').click();
    await wait(()=>!dialog(),'Overlay click did not close the skill map');
  `);

  // 리포트 모달: 열 때 onReportOpen이 불리고 닫으면 사라진다
  await step(`
    button('리포트').click();
    await wait(()=>dialog()?.getAttribute('aria-label')==='시즌 리포트 및 학습 기록','Report did not open');
    assert(globalThis.reportOpened===1,'onReportOpen was not called');
    button('시즌 결산',dialog()).click();
    dialog().querySelector('[aria-label="닫기"]').click();
    await wait(()=>!dialog(),'Report did not close');
  `);

  // 퀘스트 추가: 제목이 비면 저장 안 됨, 새 분야를 만들면 분야·첫 노드도 같이 저장, 세부 퀘스트는 줄바꿈으로 나뉜다
  await step(`
    button('새 퀘스트').click();
    await wait(()=>dialog(),'Quest dialog did not open');
    const form=dialog();
    const selects=[...form.querySelectorAll('select')];
    setValue(selects[1],'__new__');
    await wait(()=>form.querySelector('input[placeholder^="분야 이름"]'),'New stat fields did not appear');
    setValue(form.querySelector('input[placeholder^="분야 이름"]'),'러닝');
    setValue(form.querySelector('input[placeholder^="예: 기업분석"]'),'10km 달리기');
    setValue(form.querySelector('textarea'),'5km 완주\\n\\n8km 완주');
    button('추가',form).click();
    await wait(()=>!dialog(),'Quest dialog did not close after save');
    const saved=globalThis.writes.at(-1);
    const quest=saved.activeQuests.find(item=>item.title==='10km 달리기');
    assert(quest,'New quest not saved');
    assert(quest.subquests.map(item=>item.title).join('|')==='5km 완주|8km 완주','Subquests wrong: '+JSON.stringify(quest.subquests));
    const stat=saved.stats.find(item=>item.name==='러닝');
    assert(stat&&quest.statId===stat.id,'New stat not linked');
    assert(saved.skillTrees[stat.id]?.length===1,'New stat needs a first skill node');
    assert(saved.activeQuests.length===2,'Existing quest was lost');
  `);

  // 수정: 제목·세부 퀘스트는 그대로, 제목만 바뀐다
  await step(`
    const card=[...document.querySelectorAll('.quest-card')].find(item=>item.textContent.includes('강의 완강'));
    button('수정',card).click();
    await wait(()=>dialog(),'Edit dialog did not open');
    const input=dialog().querySelector('input[placeholder^="예: 기업분석"]');
    assert(input.value==='강의 완강','Edit form should be prefilled: '+input.value);
    setValue(input,'강의 완강 + 리포트');
    button('저장',dialog()).click();
    await wait(()=>!dialog(),'Edit dialog did not close');
    const edited=globalThis.writes.at(-1).activeQuests.find(item=>item.id==='q-main');
    assert(edited.title==='강의 완강 + 리포트'&&edited.subquests.length===1,'Edit saved wrong: '+JSON.stringify(edited));
  `);

  // 세부 퀘스트 완료 → XP, 보관함으로 옮기면 진행 퀘스트에서 빠지고, 보관함에서 다시 올리면 돌아온다
  await step(`
    document.querySelector('.subquest-cb').click();
    await wait(()=>globalThis.writes.at(-1).activeQuests.find(item=>item.id==='q-main').subquests[0].done,'Subquest was not completed');
    assert(globalThis.writes.at(-1).stats.find(stat=>stat.id==='stat-study').xp===15,'Subquest XP not applied');
    const card=[...document.querySelectorAll('.quest-card')].find(item=>item.textContent.includes('강의 완강'));
    button('보관함',card).click();
    await wait(()=>!globalThis.writes.at(-1).activeQuests.some(item=>item.id==='q-main'),'Quest was not removed from active');
    assert(globalThis.writes.at(-1).vault.some(item=>item.title==='강의 완강 + 리포트'),'Quest missing from vault');
    document.querySelector('.vault-header-bar').click();
    await wait(()=>button('메인으로'),'Vault did not open');
    button('메인으로').click();
    await wait(()=>globalThis.writes.at(-1).activeQuests.some(item=>item.title==='강의 완강 + 리포트'),'Vault item was not promoted');
  `);

  // 저장 실패: 낙관적 변경이 남지 않고, 오류 안내가 보이며, 열려 있던 입력창은 닫히지 않는다. 다시 저장하면 안내가 사라진다
  await step(`
    globalThis.failWrites=true;
    const count=globalThis.writes.length;
    button('새 퀘스트').click();
    await wait(()=>dialog(),'Quest dialog did not open');
    setValue(dialog().querySelector('input[placeholder^="예: 기업분석"]'),'저장 안 될 퀘스트');
    button('추가',dialog()).click();
    await wait(()=>document.querySelector('[role="alert"]'),'No error shown after a failed save');
    assert(document.querySelector('[role="alert"]').textContent.includes('저장하지 못했어요'),'Error text: '+document.querySelector('[role="alert"]').textContent);
    assert(dialog(),'Quest dialog must stay open so the input is not lost');
    assert(globalThis.writes.length===count,'A failed write must not be recorded');
    globalThis.failWrites=false;
    button('추가',dialog()).click();
    await wait(()=>!dialog(),'Retry did not save');
    assert(!document.querySelector('[role="alert"]'),'Error should clear after a successful save');
    assert(globalThis.writes.at(-1).activeQuests.some(item=>item.title==='저장 안 될 퀘스트'),'Retry did not save the quest');
  `);
  return 'ok';
});
