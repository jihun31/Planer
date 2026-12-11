// 휴대폰 웹앱 화면 틀(홈 바로가기 편집·전체 서비스·프로필 메뉴)과 시간 관리 집중 화면.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/mobile-shell.html',
  stubs:{'/features/planner/usePlanner':'tests/fixtures/timer-switch-data.jsx','/features/planner/useControl':'tests/fixtures/timer-switch-data.jsx','/features/plans/useDayPlans':'tests/fixtures/timer-switch-data.jsx'},
  timeout:60000,
  window:{width:390,height:844,offscreen:true},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message='UI timed out')=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const tick=()=>new Promise(resolve=>setTimeout(resolve,80));
    const byLabel=(root,label)=>[...root.querySelectorAll('button')].find(button=>button.getAttribute('aria-label')===label||button.textContent.trim()===label);
    const press=async(root,label)=>{const button=byLabel(root,label);assert(button,'Missing button '+label);button.click();await tick();};
    const home=document.querySelector('#home');
    const cards=()=>[...home.querySelectorAll('.m-card:not(.m-card-add) strong')].map(item=>item.textContent);
    await wait(()=>cards().length===3,'Home cards did not render');

    // 기본 바로가기: 매체·음악 갤러리·인증. 버튼에는 '편집'만 보인다.
    assert(JSON.stringify(cards())===JSON.stringify(['매체','음악 갤러리','인증']),'Default shortcuts: '+cards());
    assert(byLabel(home,'홈 바로가기 편집').textContent==='편집','Edit button text');
    home.querySelector('.m-card[data-service=music]').click();await tick();assert(mobileCalls.at(-1)==='open:music','Card did not open the music gallery');
    // 홈 맨 끝의 '＋ 기능 추가'는 기능 추가 창을 연다.
    assert(home.querySelector('.m-home-grid > .m-card:last-child').textContent.includes('기능 추가'),'Add-feature card is not last');
    home.querySelector('.m-card-add').click();await tick();assert(mobileCalls.at(-1)==='features','Add-feature card did not open the feature dialog');

    // 편집: 추가·정렬·삭제 후 저장하면 홈과 저장소가 바뀐다.
    await press(home,'홈 바로가기 편집');
    assert(home.querySelector('.m-editor'),'Editor did not open');
    assert(byLabel(home,'매체 위로').disabled&&byLabel(home,'인증 아래로').disabled,'Move buttons at the ends should be disabled');
    for(const name of ['기록','메모','캘린더','친구','할 일'])await press(home,name+' 추가');
    assert(home.querySelector('.m-editor').textContent.includes('모든 서비스를 홈에 두었어요'),'Every service could not be added');
    await press(home,'할 일 위로');await press(home,'매체 삭제');
    await press(home,'저장');
    const saved=['music','checkin','time','notes','calendar','today','groups'];
    assert(JSON.stringify(cards())===JSON.stringify(['음악 갤러리','인증','기록','메모','캘린더','할 일','친구']),'Saved order: '+cards());
    assert(localStorage.getItem('planer:mobile-shortcuts:phone-user')===JSON.stringify(saved),'Shortcuts were not stored');

    // 취소하면 바꾼 것을 버린다. 모두 빼고 저장하면 빈 홈 안내가 나온다.
    await press(home,'홈 바로가기 편집');await press(home,'음악 갤러리 삭제');await press(home,'취소');
    assert(cards().length===7,'Cancel kept the change');
    await press(home,'홈 바로가기 편집');
    for(const name of ['음악 갤러리','인증','기록','메모','캘린더','할 일','친구'])await press(home,name+' 삭제');
    assert(document.activeElement?.dataset.add!==undefined,'Focus was lost after removing the last shortcut');
    await press(home,'저장');
    assert(cards().length===0&&home.textContent.includes('편집을 눌러')&&home.querySelector('.m-card-add'),'Empty home has no hint or lost the add-feature card');
    assert(localStorage.getItem('planer:mobile-shortcuts:phone-user')==='[]','Empty shortcuts were not stored');

    // 전체 서비스: 검색창 없이 격자로 보인다.
    const services=document.querySelector('#services');
    assert(!services.querySelector('input'),'Services page should not have a search box');
    assert([...services.querySelectorAll('.m-tile strong')].map(item=>item.textContent).join()==='매체,음악 갤러리,인증,할 일,기록,친구,메모,캘린더,기능 추가','Service grid: '+services.textContent);
    assert(getComputedStyle(services.querySelector('.m-directory')).gridTemplateColumns.split(' ').length===3,'Services are not in a 3-column grid');
    services.querySelector('.m-tile[data-service=calendar]').click();await tick();assert(mobileCalls.at(-1)==='open:calendar','Tile did not open its service');

    // 프로필 메뉴에 도움말·설정·펫·로그아웃이 모이고, 위쪽에 캘린더 이모지는 없다.
    const header=document.querySelector('.m-header');
    assert(!header.textContent.includes('🗓'),'Calendar emoji is still in the header');
    await press(header,'프로필 메뉴');
    const menu=header.querySelector('[role=menu]');
    assert([...menu.querySelectorAll('[role=menuitem]')].map(item=>item.textContent).join()==='도움말,설정,펫,로그아웃','Profile menu items');
    await press(menu,'펫');assert(mobileCalls.at(-1)==='pet'&&!header.querySelector('[role=menu]'),'Menu item did not run and close');
    await press(header,'프로필 메뉴');document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));await tick();
    assert(!header.querySelector('[role=menu]')&&document.activeElement===byLabel(header,'프로필 메뉴'),'Escape did not close the menu');
    const nav=document.querySelector('.m-nav');
    assert(nav.querySelector('[aria-current=page]')?.textContent.endsWith('홈')&&nav.querySelectorAll('button').length===2,'Home is not marked current');

    // 시간 관리: 시작하면 바로 집중 화면, 따로 뜨는 타이머 카드는 없다.
    const timer=document.querySelector('#timer');
    await wait(()=>[...timer.querySelectorAll('.act-chip-start')].some(button=>button.textContent==='강의'),'Activities did not load');
    [...timer.querySelectorAll('.act-chip-start')].find(button=>button.textContent==='강의').click();
    const focus=()=>document.querySelector('.timer-focus');
    await wait(()=>focus(),'Starting did not open the focus screen');
    assert(focus().querySelector('.timer-focus-name').textContent==='강의','Focus screen activity name');
    assert(/^0:0\\d$/.test(focus().querySelector('.timer-focus-time').textContent),'Focus screen elapsed: '+focus().textContent);
    assert(byLabel(focus(),'접기')&&byLabel(focus(),'■ 정지 & 기록'),'Focus screen buttons');
    assert(!document.querySelector('.float-timer'),'The floating timer card is still shown');
    // 접어도 타이머는 계속 돈다.
    await press(focus(),'접기');
    assert(!focus()&&timer.querySelector('.timer-running'),'Collapsing stopped the timer');
    await new Promise(resolve=>setTimeout(resolve,1200));
    await press(timer,'집중 화면 열기');
    assert(focus()&&focus().querySelector('.timer-focus-time').textContent!=='0:00','Reopened focus screen lost the elapsed time');
    // 정지 & 기록은 기존 저장 흐름을 쓴다.
    await press(focus(),'■ 정지 & 기록');
    await wait(()=>timerSwitchSaves.length===1,'Stopping did not save the record');
    assert(timerSwitchSaves[0].activityId==='lecture'&&Array.isArray(timerSwitchSaves[0].segments),'Saved record: '+JSON.stringify(timerSwitchSaves[0]));
    assert(!focus()&&!timer.querySelector('.timer-running'),'Focus screen stayed open after stopping');
    return 'ok';
  })()`);
  if(result!=='ok')throw Error(result);
  return 'mobile shell DOM test passed';
});
