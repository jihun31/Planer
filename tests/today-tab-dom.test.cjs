// 계획 탭의 오늘 화면: 하루 계획 카드 아래에 월간 캘린더가 별도 카드로 배치되고 월별 목표 블록은 없다.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/today-tab.html',
  stubs:{'/features/calendar/useCalendar':'tests/fixtures/today-tab-stubs.mjs','/features/planner/plannerService':'tests/fixtures/today-tab-stubs.mjs'},
  timeout:60000,
  window:{width:1200,height:900,offscreen:true},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message='UI timed out')=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const cal=()=>document.querySelector('.calendar-workspace');
    const goals=()=>[...document.querySelectorAll('.today-block-title')].some(item=>item.textContent.includes('월별 목표'));
    await wait(()=>cal()&&document.querySelector('.today-plan-card'),'Today tab did not render');
    const cards=[...document.querySelectorAll('.today-plan-card')];
    assert(cards.length>=2,'Calendar card is missing');
    assert(!cards[0].contains(cal()),'Calendar should be in a separate card below day plan');
    assert(!goals(),'월별 목표 should be removed');
    return 'ok';
  })()`);
  if(result!=='ok')throw Error(result);
  return 'today tab DOM test passed';
});
