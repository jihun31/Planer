// 시즌 탭 화면: 불러오는 중·오류·시즌 없음·진행 중 상태, 첫 시즌 시작(집중 분야 최대 2개), 퀘스트 추가·수정·스탯 없는 퀘스트·세부 퀘스트·보관함, 저장 실패, 스킬 도감·결산 모달 열기/닫기.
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

  // 첫 시즌 시작: 기본 4개 분야가 저장된다(2단 분야는 하위 스킬 없이, 단일 분야는 스킬 하나로). 집중 분야는 2개까지만 고를 수 있다. 이름이 비면 저장하지 않는다
  await step(`
    const before=globalThis.writes.length;
    setValue(document.querySelector('.season-empty-card input[placeholder]'),'   ');
    document.querySelector('.season-empty-card').requestSubmit();
    await new Promise(resolve=>setTimeout(resolve,100));
    assert(globalThis.writes.length===before,'Blank season title must not save');
    setValue(document.querySelector('.season-empty-card input[placeholder]'),'새 시즌');
    const chips=[...document.querySelectorAll('.season-empty-card .focus-chip')];
    assert(chips.length===4,'Focus chips missing: '+chips.length);
    for(const chip of chips.slice(0,3)){chip.click();await new Promise(resolve=>setTimeout(resolve,30));}
    await wait(()=>document.querySelector('.focus-chip-hint.is-warn'),'No notice when picking a third focus stat');
    assert(chips.filter(chip=>chip.getAttribute('aria-pressed')==='true').length===2,'Only two focus stats may be selected');
    setValue(document.querySelector('[name="compass-toward"]'),'만드는 사람');
    button('시즌 시작하기').click();
    await wait(()=>globalThis.writes.length===before+1,'First season was not saved');
    const saved=globalThis.writes.at(-1);
    assert(saved.season.title==='새 시즌'&&saved.season.number===1,'Season saved wrong: '+JSON.stringify(saved.season));
    assert(saved.season.compass.toward==='만드는 사람','Compass not saved with the first season');
    assert(saved.stats.length===4,'Starter stats missing');
    assert(saved.stats.every(stat=>saved.skillBook[stat.id]?.length===(stat.kind==='single'?1:0)),'Starter skills wrong: '+JSON.stringify(saved.skillBook));
    assert(saved.season.focusStatIds.join()==='stat-study,stat-dev','Focus stats saved wrong: '+JSON.stringify(saved.season.focusStatIds));
    await wait(()=>document.querySelector('.season-title')?.textContent==='새 시즌','Board did not switch to the active season');
  `);

  // 진행 중 시즌: 퀘스트 목록, 스킬 도감 열기·닫기(버튼·Esc·바깥 클릭)
  await step(`
    await show('active');
    assert(document.querySelector('.season-title').textContent==='겨울 시즌','Active season title wrong');
    assert(document.querySelector('.quest-title').textContent.includes('강의 완강'),'Quest card missing');
    button('스킬 도감').click();
    await wait(()=>dialog()?.getAttribute('aria-label')==='스킬 도감','Skill book did not open');
    assert(dialog().querySelectorAll('.mabi-tab-btn').length===6,'Skill book tabs missing');
    assert(!document.querySelector('.season-stat-box').textContent.includes('🔥'),'🔥 belongs to focus stats only');
    dialog().querySelector('[aria-label="닫기"]').click();
    await wait(()=>!dialog(),'Close button did not close the skill map');
    button('스킬 도감').click();
    await wait(()=>dialog(),'Skill map did not reopen');
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
    await wait(()=>!dialog(),'Escape did not close the skill map');
    button('스킬 도감').click();
    await wait(()=>dialog(),'Skill map did not reopen again');
    document.querySelector('.modal-overlay').click();
    await wait(()=>!dialog(),'Overlay click did not close the skill map');
  `);

  // 시즌 나침반: 비어 있으면 적기 버튼, 적으면 지향하는 모습 한 줄만 보이고 펼치면 나머지가 보인다. 결산에도 나온다
  await step(`
    document.querySelector('.compass-empty').click();
    await wait(()=>dialog(),'Compass button did not open settings');
    const field=name=>dialog().querySelector('[name="compass-'+name+'"]');
    assert(document.activeElement===field('toward'),'First compass field should be focused');
    setValue(field('avoid'),'쌓아만 두는 것');
    button('저장',dialog()).click();
    await wait(()=>!dialog(),'Settings did not close');
    assert(document.querySelector('.compass-line').textContent==='거부하는 모습: 쌓아만 두는 것','Fallback line wrong');
    document.querySelector('.compass summary').click();
    button('고치기').click();
    await wait(()=>dialog(),'Edit did not open settings');
    assert(field('avoid').value==='쌓아만 두는 것','Compass should be prefilled');
    setValue(field('toward'),'만드는 사람');
    button('저장',dialog()).click();
    await wait(()=>!dialog(),'Settings did not close after editing');
    assert(document.querySelector('.compass-line').textContent==='만드는 사람','Compass line wrong');
    assert(document.querySelector('.compass').open&&document.querySelector('.compass-list').textContent.includes('쌓아만 두는 것'),'Expanded compass should stay open');
    button('결산').click();
    await wait(()=>dialog()?.querySelector('.compass-report')?.textContent.includes('만드는 사람'),'Compass missing from the report');
    dialog().querySelector('[aria-label="닫기"]').click();
    await wait(()=>!dialog(),'Report did not close');
    globalThis.reportOpened=0;
  `);

  // 결산 모달: 열 때 onReportOpen이 불리고, 이번 시즌 승급한 스킬을 보여 주고, 닫으면 사라진다
  await step(`
    assert(!button('리포트'),'Old report label should be gone');
    button('결산').click();
    await wait(()=>dialog()?.getAttribute('aria-label')==='시즌 결산','Report did not open');
    assert(globalThis.reportOpened===1,'onReportOpen was not called');
    assert(button('히트맵',dialog()),'Heatmap tab missing');
    const promo=dialog().querySelector('.promo-highlight');
    assert(promo?.textContent.includes('이번 시즌 승급한 스킬')&&promo.textContent.includes('기업 분석'),'Promotion highlight missing: '+promo?.textContent);
    button('시즌 결산',dialog()).click();
    dialog().querySelector('[aria-label="닫기"]').click();
    await wait(()=>!dialog(),'Report did not close');
  `);

  // 퀘스트 추가: 새 분야를 만들면 분야도 같이 저장, 난이도 ★가 보상 XP(★×40)가 되고, 세부 퀘스트는 줄바꿈으로 나뉜다. 취소·추가는 오른쪽 아래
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
    const diff=form.querySelector('select[aria-label="퀘스트 난이도"]');
    assert(diff.value==='4'&&[...diff.options].map(item=>item.textContent).join('|')==='★1|★2|★3|★4|★5','Difficulty select wrong');
    assert(!form.querySelector('.xp-stepper'),'XP stepper should be gone');
    setValue(diff,'5');
    const ftr=form.querySelector('.modal-ftr');
    const ftrBox=ftr.getBoundingClientRect();
    const [cancel,add]=[...ftr.querySelectorAll('button')].map(item=>item.getBoundingClientRect());
    assert(getComputedStyle(ftr).justifyContent==='flex-end'&&ftrBox.right-add.right<=24&&cancel.left-ftrBox.left>ftrBox.width/2,'Footer buttons should sit at the bottom right');
    button('추가',form).click();
    await wait(()=>!dialog(),'Quest dialog did not close after save');
    const saved=globalThis.writes.at(-1);
    const quest=saved.activeQuests.find(item=>item.title==='10km 달리기');
    assert(quest,'New quest not saved');
    assert(quest.subquests.map(item=>item.title).join('|')==='5km 완주|8km 완주','Subquests wrong: '+JSON.stringify(quest.subquests));
    assert(quest.rewardXp===200,'Difficulty reward wrong: '+quest.rewardXp);
    const stat=saved.stats.find(item=>item.name==='러닝');
    assert(stat&&quest.statId===stat.id,'New stat not linked');
    assert(saved.skillBook[stat.id]?.length===0,'New 2-level stat should start without sub-skills');
    assert(saved.activeQuests.length===2,'Existing quest was lost');
  `);

  // 스탯 없이 퀘스트 만들기: 기본값이 '없음'이고, statId 빈 값·중립 색으로 저장되며 카드가 에러 없이 보인다
  await step(`
    button('새 퀘스트').click();
    await wait(()=>dialog(),'Quest dialog did not open');
    const statSelect=[...dialog().querySelectorAll('select')][1];
    assert(statSelect.value===''&&statSelect.options[0].textContent.includes('없음'),'Stat select should default to none');
    setValue(dialog().querySelector('input[placeholder^="예: 기업분석"]'),'스탯 없는 퀘스트');
    setValue(dialog().querySelector('textarea'),'첫 단계');
    button('추가',dialog()).click();
    await wait(()=>!dialog(),'Statless quest dialog did not close');
    const quest=globalThis.writes.at(-1).activeQuests.find(item=>item.title==='스탯 없는 퀘스트');
    assert(quest&&quest.statId===''&&quest.color==='#64748b','Statless quest saved wrong: '+JSON.stringify(quest));
    const card=[...document.querySelectorAll('.quest-card')].find(item=>item.textContent.includes('스탯 없는 퀘스트'));
    assert(card,'Statless quest card missing');
    const before=JSON.stringify(globalThis.writes.at(-1).stats);
    card.querySelector('.subquest-cb').click();
    await wait(()=>globalThis.writes.at(-1).activeQuests.find(item=>item.title==='스탯 없는 퀘스트').subquests[0].done,'Statless subquest was not completed');
    assert(JSON.stringify(globalThis.writes.at(-1).stats)===before,'Statless quest must not change stat XP');
  `);

  // 퀘스트 창: 바깥을 눌러도 닫히지 않는다. 새 분야는 구조·기록 활동을 같이 정하고, 기록이 연결된 분야를 고르면 그 활동이 시간 연동 기본값이 된다
  await step(`
    button('새 퀘스트').click();
    await wait(()=>dialog(),'Quest dialog did not open');
    document.querySelector('.modal-overlay').click();
    await new Promise(resolve=>setTimeout(resolve,50));
    assert(dialog(),'Overlay click must not close the quest dialog');
    setValue([...dialog().querySelectorAll('select')][1],'__new__');
    await wait(()=>dialog().querySelector('select[aria-label="새 분야 구조"]'),'New stat kind select missing');
    setValue(dialog().querySelector('input[placeholder^="분야 이름"]'),'요가');
    setValue(dialog().querySelector('select[aria-label="새 분야 구조"]'),'single');
    setValue(dialog().querySelector('select[aria-label="새 분야 기록 활동"]'),'act-lecture');
    setValue(dialog().querySelector('input[placeholder^="예: 기업분석"]'),'요가 30일');
    button('추가',dialog()).click();
    await wait(()=>!dialog(),'Quest dialog did not close');
    const stat=globalThis.writes.at(-1).stats.find(item=>item.name==='요가');
    assert(stat&&stat.kind==='single'&&stat.activityId==='act-lecture','New stat saved wrong: '+JSON.stringify(stat));
    button('새 퀘스트').click();
    await wait(()=>dialog(),'Quest dialog did not reopen');
    const selects=()=>[...dialog().querySelectorAll('select')];
    setValue(selects().find(item=>[...item.options].some(o=>o.value==='media')),'record');
    await new Promise(resolve=>setTimeout(resolve,30));
    setValue(selects()[1],'');
    await new Promise(resolve=>setTimeout(resolve,30));
    const recordSelect=()=>selects().find(item=>[...item.options].some(o=>o.textContent==='전체 학습 시간'));
    setValue(recordSelect(),'');
    setValue(selects()[1],stat.id);
    await wait(()=>recordSelect().value==='act-lecture','Stat activity should become the record default');
    button('취소',dialog()).click();
    await wait(()=>!dialog(),'Cancel did not close');
  `);

  // 수정: 제목·세부 퀘스트는 그대로, 제목만 바뀐다
  await step(`
    const card=[...document.querySelectorAll('.quest-card')].find(item=>item.textContent.includes('강의 완강'));
    button('수정',card).click();
    await wait(()=>dialog(),'Edit dialog did not open');
    const input=dialog().querySelector('input[placeholder^="예: 기업분석"]');
    assert(input.value==='강의 완강','Edit form should be prefilled: '+input.value);
    assert(dialog().querySelector('select[aria-label="퀘스트 난이도"]').value==='2','Edit should start from the nearest difficulty (80 XP → ★2)');
    setValue(input,'강의 완강 + 리포트');
    button('저장',dialog()).click();
    await wait(()=>!dialog(),'Edit dialog did not close');
    const edited=globalThis.writes.at(-1).activeQuests.find(item=>item.id==='q-main');
    assert(edited.title==='강의 완강 + 리포트'&&edited.subquests.length===1,'Edit saved wrong: '+JSON.stringify(edited));
  `);

  // 진행도 방식 바꾸기: 매체 연동으로 바꾸면 보이는 첫 매체가 저장되고, 시간 연동으로 갔다가 돌아와도 매체 진도가 보인다
  await step(`
    const card=()=>[...document.querySelectorAll('.quest-card')].find(item=>item.textContent.includes('강의 완강'));
    const editMode=async mode=>{
      button('수정',card()).click();
      await wait(()=>dialog(),'Edit dialog did not open');
      const select=[...dialog().querySelectorAll('select')].find(item=>[...item.options].some(o=>o.value==='media'));
      setValue(select,mode);
      await new Promise(resolve=>setTimeout(resolve,50));
      button('저장',dialog()).click();
      await wait(()=>!dialog(),'Edit dialog did not close');
      return globalThis.writes.at(-1).activeQuests.find(item=>item.id==='q-main');
    };
    let quest=await editMode('media');
    assert(quest.mediaId==='m-valley','Media quest saved without media: '+JSON.stringify(quest));
    quest=await editMode('record');
    assert(quest.mode==='record'&&quest.mediaId==='','Record switch wrong');
    quest=await editMode('media');
    assert(quest.mediaId==='m-valley','Media lost after switching back: '+JSON.stringify(quest));
    assert(card().textContent.includes('6 / 10회차'),'Card should show media progress: '+card().textContent);
    await editMode('check');
  `);

  // 세부 퀘스트 완료 → XP, 보관함으로 옮기면 진행 퀘스트에서 빠지고, 보관함에서 다시 올리면 돌아온다
  await step(`
    const mainCard=[...document.querySelectorAll('.quest-card')].find(item=>item.textContent.includes('강의 완강'));
    mainCard.querySelector('.subquest-cb').click();
    await wait(()=>globalThis.writes.at(-1).activeQuests.find(item=>item.id==='q-main').subquests[0].done,'Subquest was not completed');
    assert(globalThis.writes.at(-1).stats.find(stat=>stat.id==='stat-study').xp===5,'Subquest XP should be 5');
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
  // 시즌 마무리: 진행 중에는 설정에서, 종료 뒤에는 배너에서 연다. 실패하면 창이 남고, 성공하면 시즌 2가 시작되며 지난 결산을 다시 볼 수 있다
  await step(`
    assert(!button('시즌 마무리',document.querySelector('.season-banner')),'Close button must not show on an active season');
    document.querySelector('[title="시즌 설정"]').click();
    await wait(()=>dialog(),'Settings did not open');
    button('시즌 마무리',dialog()).click();
    await wait(()=>dialog()?.getAttribute('aria-label')==='시즌 마무리','Early close did not open');
    button('취소',dialog()).click();
    await wait(()=>!dialog(),'Cancel did not close');

    await show('ended');
    const banner=()=>document.querySelector('.season-banner').textContent;
    assert(banner().includes('시즌 종료')&&!banner().includes('D-0')&&!banner().includes('ACTIVE'),'Ended banner wrong: '+banner());
    button('시즌 마무리').click();
    await wait(()=>dialog(),'Close dialog did not open');
    assert(dialog().textContent.includes('시즌 퀘스트 완료'),'Summary missing');
    assert(dialog().querySelector('.compass-report').textContent.includes('끝까지 하는 사람'),'Compass missing from the closing summary');
    const count=globalThis.writes.length;
    button('다음',dialog()).click();
    await wait(()=>dialog().querySelector('select'),'Next-season form missing');
    assert(globalThis.writes.length===count,'The first step must not save');
    setValue(dialog().querySelector('input'),'겨울방학');
    assert(dialog().querySelector('[name="compass-toward"]').value==='끝까지 하는 사람','Compass should carry over');
    setValue(dialog().querySelector('[name="compass-toward"]'),'쉬어 가는 사람');
    setValue(dialog().querySelector('select[aria-label="강의 완강 처리"]'),'vault');
    globalThis.failWrites=true;
    button('시즌 2 시작하기',dialog()).click();
    await wait(()=>dialog().querySelector('[role="alert"]'),'Failure not shown in the dialog');
    assert(dialog().querySelector('input').value==='겨울방학','Input lost after a failed save');
    globalThis.failWrites=false;
    await wait(()=>!button('시즌 2 시작하기',dialog()).disabled,'Button stayed disabled');
    button('시즌 2 시작하기',dialog()).click();
    await wait(()=>!dialog(),'Close dialog stayed open');
    const saved=globalThis.writes.at(-1);
    assert(saved.season.number===2&&saved.season.title==='겨울방학','Next season wrong: '+JSON.stringify(saved.season));
    assert(saved.season.compass.toward==='쉬어 가는 사람','Next compass wrong');
    assert(!saved.activeQuests.length&&saved.vault[0].title==='강의 완강','Quest was not moved to the vault');
    await wait(()=>banner().includes('SEASON 02 · ACTIVE'),'Banner did not switch to season 2');

    button('결산').click();
    await wait(()=>dialog()?.querySelector('select')?.options.length===2,'Past season missing from the report');
    assert(!dialog().textContent.includes('강의 완강'),'Current report should start empty');
    setValue(dialog().querySelector('select'),'1');
    await wait(()=>dialog().textContent.includes('강의 완강')&&dialog().textContent.includes('기업 분석'),'Past report content missing');
    assert(dialog().querySelector('.compass-report').textContent.includes('끝까지 하는 사람'),'Past report should keep its own compass');
    dialog().querySelector('[aria-label="닫기"]').click();
    await wait(()=>!dialog(),'Report did not close');
  `);
  return 'ok';
});
