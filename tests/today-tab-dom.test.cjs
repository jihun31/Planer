// 계획 탭의 오늘 화면: 하루 계획 카드 아래에 월간 캘린더가 별도 카드로 배치되고 월별 목표 블록은 없다.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/today-tab.html',
  stubs:{'/features/calendar/useCalendar':'tests/fixtures/today-tab-stubs.mjs','/features/planner/plannerService':'tests/fixtures/today-tab-stubs.mjs'},
  timeout:60000,
  window:{width:1200,height:900,offscreen:true},
},async({win})=>{
  // CI Windows 러너(1024x768)에서도 OS 화면 크기에 잘리지 않고 데스크톱 2열 레이아웃(>1100px)을 검증한다.
  win.webContents.enableDeviceEmulation({
    screenPosition:'desktop',
    screenSize:{width:1280,height:900},
    viewSize:{width:1280,height:900},
  });
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message='UI timed out')=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    await wait(()=>window.innerWidth>=1200,'Desktop viewport did not apply: '+window.innerWidth);
    const cal=()=>document.querySelector('.calendar-workspace');
    const goals=()=>[...document.querySelectorAll('.today-block-title')].some(item=>item.textContent.includes('월별 목표'));
    await wait(()=>cal()&&document.querySelector('.today-plan-card'),'Today tab did not render');
    const cards=[...document.querySelectorAll('.today-plan-card')];
    assert(cards.length>=2,'Calendar card is missing');
    assert(!cards[0].contains(cal()),'Calendar should be in a separate card below day plan');
    assert(!goals(),'월별 목표 should be removed');

    // 우측 '할 일' 카드 너비, 수정/삭제 버튼 크기·간격, 인라인 수정 폼 넘침 여부 확인
    const side=document.querySelector('.today-side');
    const backlog=document.querySelector('.todo-backlog');
    assert(side&&backlog,'Todo backlog card is missing');
    const sideRect=side.getBoundingClientRect();
    assert(sideRect.width>=250&&sideRect.width<=285,'Sidebar width should be compact: '+sideRect.width);
    const editBtn=backlog.querySelector('.task-actions .th-edit');
    const delBtn=backlog.querySelector('.task-actions .th-del');
    assert(editBtn&&delBtn,'Todo action buttons are missing');
    const editRect=editBtn.getBoundingClientRect();
    const delRect=delBtn.getBoundingClientRect();
    assert(editRect.width<=24&&editRect.height<=24,'Edit button should be compact: '+editRect.width+'x'+editRect.height);
    assert(delRect.width<=24&&delRect.height<=24,'Delete button should be compact: '+delRect.width+'x'+delRect.height);
    const btnGap=delRect.left-editRect.right;
    assert(btnGap>=0&&btnGap<=4.5,'Gap between edit and delete buttons should be tight: '+btnGap);

    editBtn.click();
    await wait(()=>backlog.querySelector('.task-edit-form'),'Inline todo edit form did not open');
    const cardRect=backlog.getBoundingClientRect();
    const form=backlog.querySelector('.task-edit-form');
    for(const el of form.querySelectorAll('input,button')){
      const r=el.getBoundingClientRect();
      assert(r.right<=cardRect.right+1,'Edit form control overflows backlog card: '+el.className+' '+r.right+'>'+cardRect.right);
    }
    return 'ok';
  })()`);
  if(result!=='ok')throw Error(result);
  return 'today tab DOM test passed';
});
