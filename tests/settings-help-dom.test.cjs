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
    const notes=['직전 기록 이후의 빈 시간','배지를 누르면','하던 활동으로 돌아갑니다','처음 시작한 활동','화살표로 탭 순서를','달력에 표시할','오늘부터 적용'];
    await wait(()=>dialog()&&toggles().length>0,'Settings dialog did not render');
    assert(toggles().length===6,'Expected 6 help buttons, got '+toggles().length);
    assert(notes.every(note=>!text().includes(note)),'A description is visible before pressing ?');

    // 체크박스 label 안의 ? 버튼은 설명만 펼치고 체크 상태를 바꾸지 않는다.
    const label=toggles()[0].closest('label'),checkbox=label.querySelector('input[type="checkbox"]'),before=checkbox.checked;
    toggles()[0].click();await tick();
    assert(text().includes(notes[0]),'? did not show the study gap description');
    assert(checkbox.checked===before,'? toggled the checkbox');
    assert(toggles()[0].getAttribute('aria-expanded')==='true','aria-expanded not true after opening');
    assert(!text().includes(notes[1]),'Opening one description opened another');
    toggles()[0].click();await tick();
    assert(!text().includes(notes[0]),'Second ? click did not hide the description');

    // 시간 범위 ? 는 범위 설명 두 줄을 함께 펼친다.
    toggles()[5].click();await tick();
    assert(text().includes(notes[5])&&text().includes(notes[6]),'Calendar ? did not show range descriptions');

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
  return result;
});
