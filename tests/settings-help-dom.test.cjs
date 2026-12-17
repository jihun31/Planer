const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/settings-help.html',
  stubs:{'/features/planner/scheduleSettings':'tests/fixtures/schedule-settings-stub.mjs'},
  timeout:45000,
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{try{
    const assert=(value,message)=>{if(!value)throw Error(message);};
    const tick=()=>new Promise(resolve=>setTimeout(resolve,60));
    const wait=async(predicate,message='UI timed out')=>{const start=Date.now();while(!predicate()){if(Date.now()-start>5000)throw Error(message);await tick();}};
    const dialog=()=>document.querySelector('dialog.schedule-settings');
    const text=()=>dialog().textContent;
    const toggles=()=>[...dialog().querySelectorAll('.setting-help-toggle')];
    const notes=['직전 기록 이후의 빈 시간','팝업 안에서 다음 활동','달력에 표시할','오늘부터 적용'];
    await wait(()=>dialog()&&toggles().length>0,'Settings dialog did not render');
    assert(toggles().length===3,'Expected 3 help buttons, got '+toggles().length);
    assert(!text().includes('정지 후 다음 활동 선택')&&!text().includes('휴식 타이머 연결'),'Removed timer settings are still shown');
    assert(notes.every(note=>!text().includes(note)),'A description is visible before pressing ?');

    // 순서: 타이머 → 기록 캘린더(반대편 블록 표시는 제목 없이 같은 구역). 아침 도착 목표는 설정 창에 없다.
    const headings=[...dialog().querySelectorAll('h3')].map(h=>h.textContent);
    assert(headings.join('|')==='타이머|기록 캘린더?','Unexpected section order: '+headings.join('|'));
    assert(!text().includes('아침 도착')&&!text().includes('반대편 화면'),'Arrival or opposite heading still in settings');
    assert(dialog().querySelector('form.schedule-settings-calendar select[aria-label="팝업 기본 위치"]')===null,'Popup position in calendar form');
    // 팝업 표시(끔·켤 때만·항상)는 한 줄의 선택 칸이고, 기본 위치는 그 왼쪽, 줄 높이는 다른 체크 줄과 같다.
    const position=()=>dialog().querySelector('select[aria-label="팝업 기본 위치"]');
    const row=position().closest('.schedule-settings-row');
    const popup=row&&row.querySelector('select:not([aria-label])');
    assert(row&&row.textContent.includes('타이머 팝업')&&popup,'Popup position not on the popup row');
    assert(JSON.stringify([...popup.options].map(option=>option.value+':'+option.textContent))==='["off:끔","run:켤 때만","always:항상"]','Unexpected popup choices');
    assert(popup.value==='run','Popup should default to while running');
    assert(position().getBoundingClientRect().right<=popup.getBoundingClientRect().left,'Position select is not left of the popup select');
    const compact=()=>[...dialog().querySelectorAll('label')].find(label=>label.textContent.includes('타이머 팝업 최소화'));
    assert(Math.abs(row.getBoundingClientRect().height-compact().getBoundingClientRect().height)<1,'Popup row height '+row.getBoundingClientRect().height+' vs '+compact().getBoundingClientRect().height);
    const choose=async value=>{Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(popup,value);popup.dispatchEvent(new Event('change',{bubbles:true}));await tick();};
    // 끄면 위치·최소화를 감추고, 항상은 이 계정의 팝업 표시로 저장한다.
    await choose('off');
    assert(!position()&&!compact(),'Position or compact shown while the popup is off');
    await choose('always');
    assert(position()&&compact()&&Object.entries(localStorage).some(([key,value])=>key.startsWith('planer:timer-popup-mode:')&&value==='always'),'Always was not saved');
    await choose('run');
    // 저장 버튼은 폼 밖 맨 아래에 있어도 이 폼을 보낸다.
    const submit=dialog().querySelector('.schedule-settings-actions button[type="submit"]');
    assert(submit.form===dialog().querySelector('form.schedule-settings-calendar'),'Save button not linked to the form');

    // 팝업 ? 는 정지 후 창·항상 설명을 펼친다.
    toggles()[0].click();await tick();
    assert(text().includes(notes[1])&&!text().includes(notes[0]),'? did not show only the popup description');
    toggles()[0].click();await tick();
    // 체크박스 label 안의 ? 버튼은 설명만 펼치고 체크 상태를 바꾸지 않는다.
    const label=toggles()[1].closest('label'),checkbox=label.querySelector('input[type="checkbox"]'),before=checkbox.checked;
    toggles()[1].click();await tick();
    assert(text().includes(notes[0]),'? did not show the study gap description');
    assert(checkbox.checked===before,'? toggled the checkbox');
    assert(toggles()[1].getAttribute('aria-expanded')==='true','aria-expanded not true after opening');
    assert(!text().includes(notes[1]),'Opening one description opened another');
    toggles()[1].click();await tick();
    assert(!text().includes(notes[0]),'Second ? click did not hide the description');

    // 시간 범위 ? 는 범위 설명 두 줄을 함께 펼친다.
    toggles()[2].click();await tick();
    assert(text().includes(notes[2])&&text().includes(notes[3]),'Calendar ? did not show range descriptions');

    // 설정 창 제목을 7번 연달아 누르면 숨은 개발자 모드가 켜지고, 다시 7번 누르면 꺼진다(이 기기 저장).
    const tapVersion=async n=>{for(let i=0;i<n;i++){dialog().querySelector('.settings-dialog-heading h2').click();await new Promise(r=>setTimeout(r,20));}};
    localStorage.removeItem('planer:dev-mode');
    await tapVersion(6);
    assert(localStorage.getItem('planer:dev-mode')===null&&!text().includes('개발자 모드'),'Dev mode turned on before 7 taps');
    await tapVersion(1);
    await wait(()=>text().includes('개발자 모드 켜짐'),'Dev mode on notice missing');
    assert(localStorage.getItem('planer:dev-mode')==='true','Dev mode not saved');
    await tapVersion(7);
    await wait(()=>text().includes('개발자 모드 꺼짐'),'Dev mode off notice missing');
    assert(localStorage.getItem('planer:dev-mode')===null,'Dev mode not cleared');

    // 문구 수정 중에는 설명을 고칠 수 있게 모두 펼치고 ? 버튼은 감춘다.
    await wait(()=>!dialog().querySelector('.copy-edit-button').disabled,'Copy edit unavailable');
    dialog().querySelector('.copy-edit-button').click();await tick();
    assert(toggles().length===0,'? buttons remain while editing copy');
    const editors=[...dialog().querySelectorAll('.editable-copy-field')].map(field=>field.textContent).join(' ');
    assert(notes.every(note=>editors.includes(note)),'A description is not editable while editing copy');
    return {hiddenByDefault:true,toggleShowsOne:true,checkboxUnchanged:true,editShowsAll:true,devModeSevenTaps:true};
  }catch(error){return {failure:String(error&&error.stack||error)};}})()`);
  if(result.failure)throw Error(result.failure);
  // 드롭다운을 누르면 Chromium이 :focus-visible 강조 테두리(Windows 강조색, 주황 등)를 그린다. 그 상태를 강제로 만들어 테두리가 없는지 본다.
  await win.webContents.executeJavaScript(`(async()=>{const dialog=document.querySelector('dialog.schedule-settings');
    [...dialog.querySelectorAll('.settings-dialog-heading button')].find(button=>button.textContent==='취소').click();
    await new Promise(resolve=>setTimeout(resolve,100));
    dialog.querySelector('select[aria-label="팝업 기본 위치"]').focus();})()`);
  const cdp=win.webContents.debugger;cdp.attach('1.3');
  try{
    await cdp.sendCommand('DOM.enable');await cdp.sendCommand('CSS.enable');
    const {root}=await cdp.sendCommand('DOM.getDocument',{depth:-1,pierce:true});
    const {nodeIds}=await cdp.sendCommand('DOM.querySelectorAll',{nodeId:root.nodeId,selector:'dialog.schedule-settings select'});
    if(nodeIds.length<4)throw Error('Expected 4+ selects, got '+nodeIds.length);
    for(const nodeId of nodeIds){
      await cdp.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['focus','focus-visible']});
      const {computedStyle}=await cdp.sendCommand('CSS.getComputedStyleForNode',{nodeId});
      const outline=computedStyle.find(item=>item.name==='outline-style').value;
      if(outline!=='none')throw Error('Select focus outline shown: '+outline);
    }
  }finally{cdp.detach();}
  result.noSelectOutline=true;
  return result;
});
