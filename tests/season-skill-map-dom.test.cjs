// 스킬 도감 모달 화면: 상단 탭·전체 카드 그리드·집중 분야 🔥, 분야 기록 활동 연결·분야 랭크 업, 이정표 체크·복구·수정·삭제·추가·퀘스트 연동,
// 하위 스킬 추가·수정·삭제, 단일 분야 세분화·되돌리기, 분야 순서 변경, 분야 추가·보관·복구·삭제.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{fixture:'tests/fixtures/season.html',timeout:60000,window:{width:1280,height:900}},async({win})=>{
  await win.webContents.executeJavaScript(`new Promise(resolve=>{const wait=()=>document.querySelector('.season-page')?resolve():setTimeout(wait,20);wait();})`);
  const step=code=>win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message)=>{const start=Date.now();while(!predicate()){if(Date.now()-start>5000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const map=()=>document.querySelector('.skill-map-modal');
    const button=(text,root=map())=>[...root.querySelectorAll('button')].find(item=>item.textContent.trim().includes(text));
    const setValue=(input,value)=>{const proto=input instanceof HTMLSelectElement?HTMLSelectElement:HTMLInputElement;Object.getOwnPropertyDescriptor(proto.prototype,'value').set.call(input,value);input.dispatchEvent(new Event(input instanceof HTMLSelectElement?'change':'input',{bubbles:true}));};
    const board=()=>globalThis.writes.at(-1);
    const tab=name=>[...map().querySelectorAll('.mabi-tab-btn')].find(item=>item.textContent.includes(name));
    const skill=(statId,skillId)=>board().skillBook[statId].find(item=>item.id===skillId);
    const study=()=>board().stats.find(item=>item.id==='stat-study');
    const detail=()=>map().querySelector('.mabi-detail-panel');
    const row=title=>[...map().querySelectorAll('.mabi-train-item')].find(item=>item.textContent.includes(title));
    ${code}
  })()`).catch(error=>{throw Error(`${code.trim().split(/\r?\n/)[0]} → ${error.message}`);});

  // 열면 '전체' 탭: 전체 + 분야 4개 + 분야 추가, 🔥는 집중 분야에만, 세부/단일 분야 구역이 빈 칸 없는 열 수로 나뉜다
  await step(`
    button('스킬 도감',document).click();
    await wait(map,'Skill book did not open');
    assert(map().querySelector('.modal-ttl').textContent==='📖 스킬 도감','Title wrong');
    assert(map().querySelectorAll('.mabi-tab-btn').length===6,'Expected all + 4 stats + add tab');
    assert(tab('전체').classList.contains('is-active'),'All tab should be active');
    assert(tab('공부').textContent.includes('🔥')&&!tab('개발').textContent.includes('🔥'),'🔥 only on focus stats');
    const grids=[...map().querySelectorAll('.mabi-all-grid')];
    assert(grids.length===2&&grids[0].classList.contains('is-cols-3')&&grids[1].classList.contains('is-cols-1'),'Grid groups wrong: '+grids.map(g=>g.className).join('|'));
    assert(grids[1].textContent.includes('운동'),'Single stat should sit in the second group');
    assert(map().querySelectorAll('.mabi-all-card.is-focus').length===1,'Focus card highlight missing');
    assert(!/하위 \\d+개|단일 누적/.test(map().textContent),'Card badges should be gone');
    const dev=[...map().querySelectorAll('.mabi-all-card')].find(card=>card.textContent.includes('개발'));
    assert(dev.querySelector('.mabi-mini-empty')?.textContent.includes('하위 스킬'),'Empty 2-level card should hint adding a sub-skill');
  `);

  // 분야 탭: 분야 랭크(수련치·랭크 업) + 하위 스킬 목록(랭크 없이 이정표 개수) + 상세 보드.
  // 분야에 기록 활동을 연결하면 오늘 기록 1시간이 들어와 50 pt를 채우고 랭크 업이 열리고, 승급하면 기록이 남는다
  await step(`
    tab('공부').click();
    await wait(()=>map().querySelectorAll('.mabi-skill-row').length===2,'Skill list missing');
    assert(!map().querySelector('.mabi-main-hdr').textContent.includes('종합'),'Domain header must not say 종합');
    const domain=()=>map().querySelector('.mabi-domain-rank');
    assert(domain().textContent.includes('40 / 50 pt'),'Points wrong: '+domain().textContent);
    assert(map().querySelector('.mabi-main-hdr .mabi-title-chip').textContent==='입문','Title chip wrong');
    assert(button('랭크 업').disabled,'Rank up should be locked below the requirement');
    assert(!detail().querySelector('.mabi-rank-pill')&&!map().querySelector('.mabi-skill-row .mabi-rank-pill'),'Sub-skills must not show a rank');
    assert(detail().textContent.includes('달성한 이정표 1개')&&map().querySelector('.mabi-skill-row').textContent.includes('이정표 1개'),'Milestone count missing');
    const link=map().querySelector('.mabi-main-hdr select.mabi-activity-select');
    assert(!button('+1h 기록')&&[...link.options].map(o=>o.textContent).join('|')==='기록 연결 안 함|인강','Activity select wrong');
    setValue(link,'act-lecture');
    await wait(()=>globalThis.writes.length===2,'Link and record sync were not saved');
    assert(study().activityId==='act-lecture'&&study().hours===5&&study().xp===15,'Record sync wrong: '+JSON.stringify(study()));
    await wait(()=>!button('랭크 업').disabled,'Rank up did not unlock');
    assert(button('랭크 업').textContent.includes('E랭크'),'Next rank label wrong');
    button('랭크 업').click();
    await wait(()=>study().rankIdx===2,'Rank up not saved');
    assert(study().rankHours===0&&study().carryPts===0,'Rank reset wrong: '+JSON.stringify(study()));
    assert(board().seasonPromotions.length===2&&board().seasonPromotions[1].toRank===2,'Promotion not recorded');
    assert(study().xp===75,'Rank up XP wrong: '+study().xp);
    await wait(()=>map().querySelector('[role="status"]')?.textContent.includes('승급'),'No promotion notice');
  `);

  // 이정표: ★ 칩(포인트 숫자 없이), 체크하면 달성 목록으로 가고 복구하면 돌아오며 XP도 되돌린다
  await step(`
    const chip=row('재무제표 읽기').querySelector('.mabi-bonus-chip');
    assert(chip.textContent==='★1'&&chip.title==='+40 pt','Chip wrong: '+chip.textContent+' '+chip.title);
    row('재무제표 읽기').querySelector('.mabi-check').click();
    await wait(()=>skill('stat-study','sk-corp').items.find(item=>item.id==='mi-1').completed,'Milestone not completed');
    assert(skill('stat-study','sk-corp').items.find(item=>item.id==='mi-1').completedAtRank===2,'completedAtRank wrong');
    assert(study().xp===90,'Milestone XP wrong');
    await wait(()=>!row('재무제표 읽기'),'Completed milestone should hide');
    button('달성한 이정표 보기').click();
    await wait(()=>row('재무제표 읽기')?.classList.contains('is-done'),'Done list did not open');
    button('복구',row('재무제표 읽기')).click();
    await wait(()=>!skill('stat-study','sk-corp').items.find(item=>item.id==='mi-1').completed,'Milestone not restored');
    assert(study().xp===75,'Restore must take XP back');
    await wait(()=>row('재무제표 읽기')&&!row('재무제표 읽기').classList.contains('is-done'),'Restored milestone should be back in progress');
  `);

  // 이정표 수정(제목·★)·삭제·추가
  await step(`
    row('재무제표 읽기').querySelector('[title="이정표 수정"]').click();
    await wait(()=>map().querySelector('.mabi-edit-form'),'Edit form missing');
    const form=map().querySelector('.mabi-edit-form');
    setValue(form.querySelector('input'),'재무제표 3종 읽기');
    setValue(form.querySelector('select'),'4');
    button('저장',form).click();
    await wait(()=>skill('stat-study','sk-corp').items.find(item=>item.id==='mi-1').title==='재무제표 3종 읽기','Edit not saved');
    assert(skill('stat-study','sk-corp').items.find(item=>item.id==='mi-1').difficulty===4,'Difficulty not saved');
    await wait(()=>row('재무제표 3종 읽기')?.querySelector('[title="이정표 수정"]'),'Edited row missing');
    row('재무제표 3종 읽기').querySelector('[title="이정표 수정"]').click();
    await wait(()=>map().querySelector('.mabi-edit-form'),'Edit form missing again');
    button('삭제',map().querySelector('.mabi-edit-form')).click();
    await wait(()=>!skill('stat-study','sk-corp').items.some(item=>item.id==='mi-1'),'Milestone not deleted');
    const add=map().querySelector('.mabi-inline-form');
    setValue(add.querySelector('input'),'DCF 시트 작성');
    setValue(add.querySelector('select'),'5');
    button('+ 추가',add).click();
    await wait(()=>skill('stat-study','sk-corp').items.some(item=>item.title==='DCF 시트 작성'&&item.difficulty===5),'Milestone not added');
  `);

  // 이정표 → 메인 퀘스트: 퀘스트가 생기고 도감이 닫힌다. 다시 열면 '퀘스트 연동됨'
  await step(`
    button('⚔️ 메인',row('리포트 1편')).click();
    await wait(()=>!map(),'Skill book should close after launching');
    const quest=board().activeQuests.find(item=>item.title==='리포트 1편');
    assert(quest&&quest.tier==='main'&&quest.statId==='stat-study','Quest not created: '+JSON.stringify(quest));
    assert(skill('stat-study','sk-corp').items.find(item=>item.id==='mi-2').questId===quest.id,'Milestone not linked');
    button('스킬 도감',document).click();
    await wait(map,'Skill book did not reopen');
    tab('공부').click();
    await wait(()=>row('리포트 1편'),'Milestone row missing');
    assert(row('리포트 1편').textContent.includes('퀘스트 연동됨'),'Linked label missing');
  `);

  // 하위 스킬 추가 → 새 스킬이 선택된다
  await step(`
    button('+ 하위 스킬 추가').click();
    await wait(()=>map().querySelector('.mabi-sub-form'),'Sub-skill form missing');
    assert(map().querySelector('.mabi-sub-form .emoji-win-hint'),'Win + . hint missing');
    const pick=map().querySelectorAll('.mabi-sub-form .emoji-pick-btn')[1];
    assert(pick,'Emoji picker missing in add form');
    pick.click();
    await wait(()=>map().querySelector('.mabi-sub-form [aria-label="하위 스킬 이모지"]').value===pick.textContent.trim(),'Picked emoji not filled');
    setValue(map().querySelector('.mabi-sub-form input[placeholder]'),'밸류에이션');
    button('추가',map().querySelector('.mabi-sub-form')).click();
    await wait(()=>board().skillBook['stat-study'].length===3,'Sub-skill not saved');
    await wait(()=>map().querySelector('.mabi-skill-row.is-selected')?.textContent.includes('밸류에이션'),'New sub-skill not selected');
  `);

  // 하위 스킬 수정(이름·이모지, 기록은 그대로) → 다른 하위 스킬을 고르면 수정 폼이 닫힌다 → 삭제는 확인 후 지우고 남은 첫 스킬을 고른다
  await step(`
    const editBtn=()=>detail().querySelector('[title="하위 스킬 수정"]');
    const form=()=>map().querySelector('.mabi-skill-edit-form');
    const id=board().skillBook['stat-study'].find(item=>item.name==='밸류에이션').id;
    const before=skill('stat-study',id);
    editBtn().click();
    await wait(form,'Sub-skill edit form missing');
    assert(form().querySelector('.emoji-win-hint')&&form().querySelector('.emoji-pick-btn'),'Win + . hint or picker missing');
    assert(form().querySelector('[aria-label="하위 스킬 이름"]').value==='밸류에이션','Edit form should start with the name');
    setValue(form().querySelector('[aria-label="하위 스킬 이름"]'),'DCF 밸류에이션');
    setValue(form().querySelector('[aria-label="하위 스킬 이모지"]'),'🧮');
    button('저장',form()).click();
    await wait(()=>skill('stat-study',id).name==='DCF 밸류에이션','Sub-skill edit not saved');
    assert(JSON.stringify({...skill('stat-study',id),name:before.name,icon:before.icon})===JSON.stringify(before),'Edit must keep records');
    assert(skill('stat-study',id).icon==='🧮','Icon not saved');
    await wait(()=>!form()&&map().querySelector('.mabi-skill-row.is-selected')?.textContent.includes('🧮'),'Edited row not shown');
    assert(detail().querySelector('.mabi-detail-title').textContent.includes('DCF 밸류에이션'),'Detail title not updated');
    editBtn().click();
    await wait(form,'Edit form did not reopen');
    map().querySelector('.mabi-skill-row').click();
    await wait(()=>!form(),'Edit form should close when switching sub-skills');
    [...map().querySelectorAll('.mabi-skill-row')].find(item=>item.textContent.includes('DCF')).click();
    await wait(()=>map().querySelector('.mabi-skill-row.is-selected')?.textContent.includes('DCF'),'Edited skill not selected');
    window.confirm=()=>false;
    editBtn().click();
    await wait(form,'Edit form missing before delete');
    button('삭제',form()).click();
    await new Promise(resolve=>setTimeout(resolve,100));
    assert(skill('stat-study',id),'Cancelled confirm must not delete');
    window.confirm=()=>true;
    button('삭제',form()).click();
    await wait(()=>!skill('stat-study',id),'Sub-skill not deleted');
    await wait(()=>map().querySelectorAll('.mabi-skill-row').length===2,'Deleted row still listed');
    await wait(()=>map().querySelector('.mabi-skill-row.is-selected')===map().querySelector('.mabi-skill-row'),'First sub-skill should be selected');
    assert(!form(),'Edit form should close after delete');
    tab('개발').click();
    await wait(()=>map().querySelector('.mabi-skill-list')&&!map().querySelector('.mabi-skill-row'),'Dev stat not shown');
    assert(!detail().querySelector('[title="하위 스킬 수정"]'),'Empty stat must not offer editing');
    tab('공부').click();
    await wait(()=>map().querySelectorAll('.mabi-skill-row').length===2,'Study skills missing');
  `);

  // 단일 분야: 1단 보드, '+ 하위 스킬로 세분화'로 2단 분야가 된다
  await step(`
    tab('운동').click();
    await wait(()=>map().querySelector('.mabi-pc-grid.is-single'),'Single board missing');
    assert(!map().querySelector('.mabi-skill-list'),'Single board must not list sub-skills');
    button('하위 스킬로 세분화').click();
    await wait(()=>board().stats.find(item=>item.id==='stat-health').kind==='multi','Convert not saved');
    await wait(()=>map().querySelector('.mabi-sub-form'),'Sub-skill form should open after converting');
    // 하위 스킬이 1개뿐이면 다시 단일 스킬로 되돌릴 수 있고, 그 스킬의 기록은 그대로 남는다
    const before=board().skillBook['stat-health'][0];
    button('단일 스킬로 전환').click();
    await wait(()=>board().stats.find(item=>item.id==='stat-health').kind==='single','Convert back not saved');
    assert(JSON.stringify(board().skillBook['stat-health'])===JSON.stringify([before]),'Skill must be kept as is');
    await wait(()=>map().querySelector('.mabi-pc-grid.is-single'),'Single board should come back');
    assert(!button('단일 스킬로 전환'),'Single stat must not offer converting to single');
  `);

  // 하위 스킬이 없는 2단 분야: 안내가 보이고, 단일 스킬로 바꾸면 빈 이정표의 단일 스킬이 생긴다. 하위 스킬이 2개 이상이면 버튼이 없다
  await step(`
    tab('개발').click();
    await wait(()=>map().querySelector('.mabi-skill-list'),'Skill list missing');
    assert(!map().querySelector('.mabi-skill-row'),'Empty 2-level stat should have no skills');
    assert(detail().textContent.includes('하위 스킬 추가'),'Empty detail hint missing: '+detail().textContent);
    button('단일 스킬로 전환').click();
    await wait(()=>board().stats.find(item=>item.id==='stat-dev').kind==='single','Empty convert not saved');
    const [only]=board().skillBook['stat-dev'];
    assert(board().skillBook['stat-dev'].length===1&&only.name==='개발/작업'&&only.items.length===0,'Empty convert skill wrong: '+JSON.stringify(only));
    tab('공부').click();
    await wait(()=>map().querySelectorAll('.mabi-skill-row').length===2,'Study skills missing');
    assert(!button('단일 스킬로 전환'),'Stat with 2+ sub-skills must not offer converting');
  `);

  // 분야 순서: 첫 분야는 앞으로 못 가고, 뒤로 보내면 탭·전체 카드 순서가 바로 바뀐다
  await step(`
    const move=dir=>map().querySelector('[aria-label="분야를 '+dir+'로 이동"]');
    assert(move('앞으').disabled&&!move('뒤').disabled,'First stat arrows wrong');
    move('뒤').click();
    await wait(()=>board().stats[1].id==='stat-study','Order not saved: '+board().stats.map(item=>item.id));
    assert(!move('앞으').disabled,'Moved stat should be able to go back');
    move('뒤').click();
    await wait(()=>board().stats.map(item=>item.id).join()==='stat-dev,stat-hobby,stat-study,stat-health','Second move not saved: '+board().stats.map(item=>item.id));
    const names=()=>[...map().querySelectorAll('.mabi-tab-btn')].map(item=>item.textContent.replace(/[^가-힣/]/g,''));
    await wait(()=>names().slice(1,5).join()==='개발/작업,취미/창작,공부/지식,운동/건강','Tabs not reordered: '+names());
    tab('전체').click();
    await wait(()=>map().querySelector('.mabi-all-card'),'All cards missing');
    const cards=[...map().querySelectorAll('.mabi-all-grid')[0].querySelectorAll('.mabi-all-card')].map(item=>item.textContent);
    assert(cards[0].includes('취미')&&cards[1].includes('공부'),'All-tab order wrong: '+cards);
  `);

  // 분야 추가: 이름이 비면 저장 안 됨, 단일 분야로 만들면 첫 스킬과 함께 생기고 그 탭으로 이동
  await step(`
    const count=globalThis.writes.length;
    button('+ 분야 추가').click();
    await wait(()=>map().querySelector('.mabi-stat-form'),'Add-stat form missing');
    assert(map().querySelector('.mabi-stat-form .emoji-win-hint').textContent.includes('Win'),'Win + . hint missing');
    const kinds=[...map().querySelectorAll('.mabi-stat-form select:not([aria-label]) option')].map(item=>item.textContent);
    assert(kinds.join('|')==='2단 재능 (하위 스킬로 세분화)|1단 단일 스킬 (바로 누적)','Kind options wrong: '+kinds);
    map().querySelector('.mabi-stat-form').requestSubmit();
    await new Promise(resolve=>setTimeout(resolve,100));
    assert(globalThis.writes.length===count,'Blank stat name must not save');
    setValue(map().querySelector('.mabi-stat-form input[placeholder]'),'러닝');
    setValue(map().querySelector('.mabi-stat-form select'),'single');
    const link=map().querySelector('.mabi-stat-form select[aria-label="새 분야 기록 활동"]');
    const actId=link.querySelector('optgroup option').value;
    setValue(link,actId);
    button('분야 만들기').click();
    await wait(()=>board().stats.some(item=>item.name==='러닝'),'Stat not saved');
    const stat=board().stats.find(item=>item.name==='러닝');
    assert(stat.kind==='single'&&board().skillBook[stat.id][0].name==='러닝'&&board().skillBook[stat.id][0].items.length===0,'New stat skill wrong');
    assert(stat.activityId===actId&&stat.linkedFrom,'New stat activity link wrong: '+JSON.stringify(stat));
    await wait(()=>tab('러닝')?.classList.contains('is-active'),'Did not switch to the new stat');
  `);

  // 분야 보관 → 탭에서 빠지고 '+ 분야 추가'에서 복구, 삭제는 확인 후 지운다
  await step(`
    button('분야 설정').click();
    await wait(()=>button('📦 보관'),'Archive button missing');
    button('📦 보관').click();
    await wait(()=>board().stats.find(item=>item.name==='러닝').archived===true,'Stat not archived');
    await wait(()=>!tab('러닝'),'Archived stat still listed');
    button('+ 분야 추가').click();
    await wait(()=>button('러닝'),'Archived stat list missing');
    button('러닝').click();
    await wait(()=>board().stats.find(item=>item.name==='러닝').archived===false,'Stat not restored');
    await wait(()=>tab('러닝')?.classList.contains('is-active'),'Restored stat tab missing');
    window.confirm=()=>true;
    button('분야 설정').click();
    await wait(()=>button('🗑️ 삭제'),'Delete button missing');
    button('🗑️ 삭제').click();
    await wait(()=>!board().stats.some(item=>item.name==='러닝'),'Stat not deleted');
    const id=Object.keys(board().skillBook).find(key=>key.startsWith('stat-')&&!board().stats.some(s=>s.id===key));
    assert(!id,'Deleted stat skills should be removed');
  `);
  return 'ok';
});
