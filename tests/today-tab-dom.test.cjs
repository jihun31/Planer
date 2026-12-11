// 할 일 탭: 계획표가 하루 계획 카드와 다른 카드로 떨어져 있고, 계획표·월별 목표를 따로 숨길 수 있다.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/today-tab.html',
  stubs:{'/features/plans/useDayPlans':'tests/fixtures/today-tab-stubs.mjs','/features/planner/plannerService':'tests/fixtures/today-tab-stubs.mjs'},
  timeout:60000,
  window:{width:1200,height:900,offscreen:true},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message='UI timed out')=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const plan=()=>document.querySelector('.day-plan-block');
    const goals=()=>[...document.querySelectorAll('.today-block-title')].some(item=>item.textContent.includes('월별 목표'));
    await wait(()=>plan()&&document.querySelector('.today-plan-card'),'Today tab did not render');
    const card=document.querySelector('.today-plan-card');
    assert(!card.contains(plan()),'계획표 is still inside the day plan card');
    const gap=plan().getBoundingClientRect().top-card.getBoundingClientRect().bottom;
    assert(gap>=8,'Cards are not separated: '+gap);
    assert(getComputedStyle(plan()).borderTopStyle==='solid'&&getComputedStyle(plan()).borderRadius!=='0px','계획표 does not look like a card');
    assert(goals(),'월별 목표 should show by default');
    setTodayParts({dayPlan:false,goals:true});
    await wait(()=>!plan(),'계획표 did not hide');
    assert(goals()&&document.querySelector('.today-plan-card'),'Hiding 계획표 removed something else');
    setTodayParts({dayPlan:true,goals:false});
    await wait(()=>plan()&&!goals(),'월별 목표 did not hide');
    return 'ok';
  })()`);
  if(result!=='ok')throw Error(result);
  return 'today tab DOM test passed';
});
