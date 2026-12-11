// 아침 도착 기록 화면: 저장된 기록에서 도착 시각·성공·연속 일수·월 추이를 그리고, 설정에서 바꾼 목표가 오늘부터 적용된다.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/arrival.html',
  stubs:{'/planner/plannerService':'tests/fixtures/arrival-planner-stub.mjs'},
  timeout:45000,
  window:{width:1100,height:900},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{try{
    const assert=(value,message)=>{if(!value)throw Error(message);};
    const tick=()=>new Promise(resolve=>setTimeout(resolve,80));
    const wait=async(predicate,message='UI timed out')=>{const start=Date.now();while(!predicate()){if(Date.now()-start>5000)throw Error(message);await tick();}};
    const {plannerDate,shiftPlannerDate}=await import('/src/features/planner/scheduleTime.mjs');
    const today=plannerDate(),day=back=>shiftPlannerDate(today,-back);
    const stats=()=>[...document.querySelectorAll('.arrival-stat')].map(item=>item.textContent);
    const cell=date=>document.querySelector('.arrival-cell[data-date="'+date+'"]');
    const type=(input,value)=>{input.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
    await wait(()=>cell(today),'Month grid did not render');
    await wait(()=>stats()[1].includes('일'),'Streak did not load');

    // 기본 목표 08:00: 오늘 06:10, 어제 06:30, 그제 07:00(통제) 성공, 사흘 전 09:00 늦음 → 연속 3일
    assert(stats()[0].includes('06:10 도착')&&stats()[0].includes('목표 08:00')&&stats()[0].includes('성공'),'Today stat: '+stats()[0]);
    assert(stats()[1].includes('3일'),'Streak is not 3: '+stats()[1]);
    assert(cell(today).classList.contains('arrival-success')&&cell(today).textContent.includes('06:10'),'Today cell: '+cell(today).className);
    const sameMonth=date=>date.slice(0,7)===today.slice(0,7);
    if(sameMonth(day(1)))assert(cell(day(1)).textContent.includes('06:30'),'Earliest record of the day is not used: '+cell(day(1)).textContent);
    if(sameMonth(day(3)))assert(cell(day(3)).classList.contains('arrival-late'),'Late day not marked');
    if(sameMonth(day(1))&&sameMonth(day(3)))assert(document.querySelectorAll('.arrival-chart-point').length>=4,'Chart points missing');
    assert(!document.querySelector('.arrival-chart-point title')||document.querySelector('.arrival-chart-point title').textContent.includes('도착'),'Point tooltip missing');

    // 제목 오른쪽 목표 시각에서 목표를 06:00으로 당기면 지난 날까지 모두 새 목표로 다시 판정한다
    const hour=document.querySelector('[aria-label="아침 도착 목표 시"]'),minute=document.querySelector('[aria-label="아침 도착 목표 분"]');
    assert(hour.value==='08'&&minute.value==='00','Setting does not show default 08:00');
    assert(hour.closest('.habits-hdr')&&hour.closest('.habits-hdr').textContent.includes('☀️ 아침 도착 기록'),'Target is not on the title row');
    assert(Math.abs(hour.closest('.arrival-target').getBoundingClientRect().top-document.querySelector('.habits-title').getBoundingClientRect().top)<30,'Target is not beside the title');
    type(hour,'06');await tick();
    const saved=()=>localStorage.getItem('planer:arrival-target:v1:arrival-user');
    assert(saved()==='06:00','Target not saved: '+saved());
    await wait(()=>stats()[0].includes('목표 06:00'),'Tab did not pick up the new target');
    assert(stats()[0].includes('늦음')&&cell(today).classList.contains('arrival-late'),'Today not late with 06:00 target');
    assert(stats()[1].includes('0일'),'Streak not reset: '+stats()[1]);
    if(sameMonth(day(1)))assert(cell(day(1)).classList.contains('arrival-late'),'Past day not re-judged with new target');
    // 07:00이면 오늘·어제·그제(07:00 정각)가 성공 → 연속 3일
    type(hour,'07');await tick();
    await wait(()=>stats()[1].includes('3일'),'Streak not recomputed with 07:00: '+stats()[1]);
    if(sameMonth(day(1)))assert(cell(day(1)).classList.contains('arrival-success'),'Past day not success with 07:00');
    if(sameMonth(day(3)))assert(cell(day(3)).classList.contains('arrival-late'),'09:00 day not late with 07:00');
    // 하루 시작(5시) 전 시각은 받지 않는다
    type(hour,'04');await tick();
    assert(saved()==='07:00','04:00 was accepted: '+saved());

    // 이전 달로 옮기면 다음 달 버튼이 켜지고, 이번 달에서는 꺼진다
    const next=document.querySelector('[aria-label="다음 달"]');
    assert(next.disabled,'Next month enabled on current month');
    document.querySelector('[aria-label="이전 달"]').click();
    await wait(()=>!document.querySelector('[aria-label="다음 달"]').disabled,'Previous month did not open');
    await wait(()=>document.querySelector('.arrival-cell'),'Previous month grid missing');
    return {stats:true,streak:true,targetChange:true,pastRejudged:true,minHour:true,monthNav:true};
  }catch(error){return {failure:String(error&&error.stack||error)};}})()`);
  if(result.failure)throw Error(result.failure);
  return result;
});
