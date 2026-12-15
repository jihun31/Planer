// 스킬 맵 모달 화면: 분야 추가·보관·복구, 가지 추가, 노드 수정·삭제·달성 표시, 마지막 노드는 지울 수 없음.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{fixture:'tests/fixtures/season.html',timeout:60000,window:{width:1280,height:900}},async({win})=>{
  await win.webContents.executeJavaScript(`new Promise(resolve=>{const wait=()=>document.querySelector('.season-page')?resolve():setTimeout(wait,20);wait();})`);
  const step=code=>win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message)=>{const start=Date.now();while(!predicate()){if(Date.now()-start>5000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const map=()=>document.querySelector('.skill-map-modal');
    const button=(text,root=map())=>[...root.querySelectorAll('button')].find(item=>item.textContent.trim().includes(text));
    const byTitle=(title,root=map())=>root.querySelector('[title="'+title+'"]');
    const setValue=(input,value)=>{const proto=input instanceof HTMLTextAreaElement?HTMLTextAreaElement:HTMLInputElement;Object.getOwnPropertyDescriptor(proto.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
    const board=()=>globalThis.writes.at(-1);
    const statButton=name=>[...map().querySelectorAll('.map-stat-btn')].find(item=>item.textContent.includes(name));
    ${code}
  })()`);

  // 열면 '전체' 보기: 분야 4개 + 전체 + 분야 추가 버튼
  await step(`
    [...document.querySelectorAll('button')].find(item=>item.textContent.includes('스킬 맵')).click();
    await wait(map,'Skill map did not open');
    assert(map().querySelectorAll('.map-stat-btn').length===6,'Expected all + 4 stats + add button');
    assert(map().textContent.includes('4개 별자리'),'Stat count missing');
  `);

  // 분야 추가: 이름이 비면 저장 안 됨, 저장하면 분야와 첫 단계 노드가 함께 생기고 그 분야로 이동
  await step(`
    button('+ 분야').click();
    await wait(()=>map().querySelector('input[placeholder^="예: 투자"]'),'Add-stat form did not open');
    map().querySelector('form').requestSubmit();
    await new Promise(resolve=>setTimeout(resolve,100));
    assert(globalThis.writes.length===0,'Blank stat name must not save');
    setValue(map().querySelector('input[placeholder^="예: 투자"]'),'러닝');
    button('분야 추가하기').click();
    await wait(()=>globalThis.writes.length===1,'Stat was not saved');
    const saved=board();const stat=saved.stats.find(item=>item.name==='러닝');
    assert(stat&&stat.xp===0&&stat.archived===false,'New stat saved wrong: '+JSON.stringify(stat));
    assert(saved.skillTrees[stat.id].length===1&&saved.skillTrees[stat.id][0].title==='러닝 첫 단계','Root node missing');
    await wait(()=>statButton('러닝')?.classList.contains('is-active'),'Map did not switch to the new stat');
    assert(map().textContent.includes('러닝 첫 단계'),'New root node is not visible');
  `);

  // 가지 추가: 이름이 비면 버튼이 막히고, 추가하면 부모에 연결된 새 노드가 생긴다
  await step(`
    const input=map().querySelector('input[placeholder^="다음 단계"]');
    assert(button('가지 추가').disabled,'Branch button should be disabled without a name');
    setValue(input,'5km 완주');
    await wait(()=>!button('가지 추가').disabled,'Branch button did not enable');
    button('가지 추가').click();
    await wait(()=>globalThis.writes.length===2,'Branch was not saved');
    const stat=board().stats.find(item=>item.name==='러닝');const nodes=board().skillTrees[stat.id];
    const root=nodes.find(item=>item.title==='러닝 첫 단계');const child=nodes.find(item=>item.title==='5km 완주');
    assert(nodes.length===2&&child.parents.join()===root.id,'Branch must link to its parent: '+JSON.stringify(nodes));
  `);

  // 노드 수정 → 완료 처리 → 삭제하면 다른 노드의 부모 연결에서도 빠진다
  await step(`
    byTitle('노드 수정').click();
    await wait(()=>map().querySelector('form input[required]:not([placeholder])'),'Node edit form missing');
    const titleInput=map().querySelector('form input[required]:not([placeholder])');
    setValue(titleInput,'5km 완주 ✓');
    button('저장',map().querySelector('form')).click();
    await wait(()=>board().skillTrees[board().stats.find(item=>item.name==='러닝').id].some(item=>item.title==='5km 완주 ✓'),'Node title was not saved');
    const stat=board().stats.find(item=>item.name==='러닝');
    byTitle('노드 삭제')?.click();
    await wait(()=>board().skillTrees[stat.id].length===1,'Node was not deleted');
    assert(board().skillTrees[stat.id].every(item=>(item.parents||[]).length===0),'Deleted node left a dangling parent link');
  `);

  // 달성 표시: 보상 XP가 분야에 더해지고 노드가 done이 된다. 마지막 남은 노드에는 삭제 버튼이 없어 빈 분야가 생기지 않는다
  await step(`
    const stat=board().stats.find(item=>item.name==='러닝');
    assert(!byTitle('노드 삭제'),'The last node of a stat must not be deletable');
    button('이미 달성한 노드로 표시').click();
    await wait(()=>board().skillTrees[stat.id][0].status==='done','Node was not marked done');
    assert(board().stats.find(item=>item.name==='러닝').xp===80,'Reward XP not applied: '+board().stats.find(item=>item.name==='러닝').xp);
    assert(map().textContent.includes('달성 표시 취소'),'Done node should offer to undo');
    // 취소하면 받은 보상만큼 되돌아가서 달성·취소를 반복해도 XP가 늘지 않는다
    for(let round=0;round<2;round++){
      button('달성 표시 취소').click();
      await wait(()=>board().skillTrees[stat.id][0].status==='ready','Node was not unmarked');
      assert(board().stats.find(item=>item.name==='러닝').xp===0,'Undo must take the reward back: '+board().stats.find(item=>item.name==='러닝').xp);
      button('이미 달성한 노드로 표시').click();
      await wait(()=>board().skillTrees[stat.id][0].status==='done','Node was not marked done again');
      assert(board().stats.find(item=>item.name==='러닝').xp===80,'Repeated marking must not add XP: '+board().stats.find(item=>item.name==='러닝').xp);
    }
  `);

  // 분야 보관: 보관한 분야는 목록에서 빠지고, '+ 분야'에서 복구할 수 있다
  await step(`
    statButton('러닝').click();
    await wait(()=>statButton('러닝').classList.contains('is-active'),'Stat did not activate');
    const edit=byTitle('분야 편집');
    assert(edit,'Stat edit button missing');
    edit.click();
    await wait(()=>button('보관함으로 숨기기'),'Archive button missing');
    button('보관함으로 숨기기').click();
    await wait(()=>board().stats.find(item=>item.name==='러닝').archived===true,'Stat was not archived');
    await wait(()=>!statButton('러닝'),'Archived stat is still listed');
    button('+ 분야').click();
    await wait(()=>button('복구'),'Archived stat list missing');
    button('복구').click();
    await wait(()=>board().stats.find(item=>item.name==='러닝').archived===false,'Stat was not restored');
  `);
  return 'ok';
});
