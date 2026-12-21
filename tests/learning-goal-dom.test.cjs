// 하루 목표 창: 시간 관리 위 학습 요약을 누르면 바로 뜨고, 활동별 목표 칸 없이 하루 목표와 학습 활동만 저장한다.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/learning-goal.html',
  timeout:60000,
  window:{width:1000,height:800,offscreen:true},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message='UI timed out')=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const dialog=()=>document.querySelector('[role=dialog][aria-label="하루 목표"]');
    await wait(()=>document.querySelector('.learning-summary'),'Summary did not render');
    document.querySelector('.learning-summary').click();
    await wait(dialog,'Goal dialog did not open');
    assert(dialog().textContent.includes('오늘부터 적용'),'Immediate notice: '+dialog().textContent);
    assert(dialog().querySelectorAll('input[type=number]').length===1,'Only the daily goal input should remain');
    const minutes=dialog().querySelector('input[type=number]');
    assert(minutes.value==='60','Starts from the saved goal: '+minutes.value);
    const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
    set.call(minutes,'90');minutes.dispatchEvent(new Event('input',{bubbles:true}));
    const boxes=[...dialog().querySelectorAll('.learning-activity-row input[type=checkbox]')];
    assert(boxes.length===2&&boxes.every(box=>box.checked),'Both activities start checked');
    boxes[1].click();
    dialog().querySelector('.learning-primary').click();
    await wait(()=>!dialog(),'Dialog should close after saving');
    assert(JSON.stringify(window.saved)==='[[90,["math"]]]','Saved: '+JSON.stringify(window.saved));

    // Esc와 바깥 클릭으로 닫는다
    document.querySelector('.learning-summary').click();
    await wait(dialog,'Dialog reopen');
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
    await wait(()=>!dialog(),'Escape should close');
    document.querySelector('.learning-summary').click();
    await wait(dialog,'Dialog reopen 2');
    document.querySelector('.modal-overlay').click();
    await wait(()=>!dialog(),'Overlay click should close');
    return 'ok';
  })()`);
  if(result!=='ok')throw Error(result);
  return 'learning goal DOM test passed';
});
