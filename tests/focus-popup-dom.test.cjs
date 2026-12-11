// 같이 집중 · 세션 팝업 타이머 화면(DOM) 테스트 (docs/intent/2026-12-11_같이-집중-세션-팝업.md)
// 1) 웹 떠 있는 카드: 로비·미참가·팝업 설정 끔이면 안 뜸 → 주황 카드(시작, 마지막 활동) → 시작(빈 시간 창 없이 기존 학습 타이머, 같이 집중 화면) →
//    세션 모양(남은 시간·내 기록) → ✕는 숨기기만 → 정지하면 주황 '다시' → 휴식 중에는 휴식 카드 작은 줄 → 최소화 →
//    끝날 때 작은 알림·+초·초록 → 끝난 뒤 정지하면 같이 집중 화면(다음 활동 창 없이) → 타이머 꺼진 채 끝나면 끝!·닫기 → 본 적 없이 끝난 세션은 안 뜸 →
//    휴대폰 웹앱: 세션 중에 시작하면 집중 화면으로 덮지 않고 같이 집중 화면, 세션이 없으면 집중 화면.
// 2) Electron 항상 위 창(timer-popup.html): 세션 데이터로 같은 모양과 버튼 명령(start·pick·hide·close·정지)을 확인한다.
const path = require('node:path');
const { runDomTest } = require('./helpers/dom-harness.cjs');

runDomTest(__filename, {
  fixture: 'tests/fixtures/focus-popup.html',
  stubs: {
    '/features/planner/usePlanner': 'tests/fixtures/focus-popup-data.jsx',
    '/features/planner/useControl': 'tests/fixtures/focus-popup-data.jsx',
    '/features/plans/useDayPlans': 'tests/fixtures/focus-popup-data.jsx',
  },
  timeout: 90000,
  window: { width: 1360, height: 980, offscreen: true },
}, async ({ BrowserWindow, win }) => {
  const { ipcMain } = require('electron');
  const web = await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const tick=()=>new Promise(resolve=>setTimeout(resolve,80));
    const wait=async(predicate,message='UI timed out',ms=8000)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>ms)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const pref=(name,value)=>{localStorage.setItem('planer:'+name+':popup-user',String(value));window.dispatchEvent(new Event('planer:timer-preferences'));};
    const card=()=>document.querySelector('.float-timer-session');
    const text=selector=>card()?.querySelector(selector)?.textContent??'';
    const study=document.querySelector('#study'),control=document.querySelector('#control');
    const studyRunning=()=>study.querySelector('.timer-running');
    const MIN=60000;
    const session=(id,extra={})=>({sessionId:id,title:'벼락치기',durationMin:25,startOffsetSec:0,createdAt:Date.now()-MIN,hostUid:'host',...extra});
    await wait(()=>study.querySelector('.timer-block')&&control.querySelector('.timer-block'),'Planner did not render');
    pref('timer-compact',false);
    // 빈 시간 기록 창이 켜져 있어도 팝업의 시작은 막히지 않는다.
    pref('study-gap-control',true);

    // 로비·참가 안 함·팝업 설정 끔에는 띄우지 않는다.
    focusTest.set(session('lobby',{createdAt:Date.now(),startOffsetSec:300}));await tick();
    assert(!card(),'Popup appeared in the lobby');
    focusTest.set(session('s1'),false);await tick();
    assert(!card(),'Popup appeared without joining');
    pref('timer-popup',false);focusTest.set(session('s1'));await tick();
    assert(!card(),'Popup appeared with the popup setting off');
    pref('timer-popup',true);

    // 세션 시작: 타이머는 켜지 않고 주황 카드만. 선택 칸 기본값 = 마지막에 한 활동.
    await wait(()=>card(),'Session popup did not appear');
    assert(!studyRunning()&&focusPopupSaves.length===0,'Session start turned a timer on');
    assert(card().classList.contains('float-timer-waiting'),'Idle popup is not orange');
    assert(card().style.getPropertyValue('--ft-color')==='#ea580c','Idle popup color: '+card().style.getPropertyValue('--ft-color'));
    assert(text('.ft-name')==='🔥 벼락치기','Popup name: '+text('.ft-name'));
    assert(/^2[34]:\\d\\d$/.test(text('.ft-time')),'Remaining time: '+text('.ft-time'));
    const select=card().querySelector('select');
    assert(select&&select.value==='math'&&[...select.options].map(o=>o.textContent).join()==='강의,수학','Activity picker: '+select?.value);
    assert(text('.ft-stop')==='시작','Start button: '+text('.ft-stop'));

    // 시작: 고른 활동으로 기존 학습 타이머가 켜지고 팝업은 세션 모양(작은 줄 = 내 활동·기록 시간)
    const setSelect=(el,value)=>{Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('change',{bubbles:true}));};
    setSelect(select,'lecture');await wait(()=>card().querySelector('select').value==='lecture');
    card().querySelector('.ft-stop').click();
    await wait(()=>studyRunning()&&study.querySelector('.timer-activity')?.textContent==='강의','Start did not run the study timer');
    await wait(()=>text('.ft-stop')==='■ 정지','Running popup did not switch');
    await wait(()=>focusPopupOpened.join()==='g1','Starting during the session did not open the session screen');
    assert(!card().classList.contains('float-timer-waiting'),'Running popup is still orange');
    assert(/^강의 · 00:0\\d$/.test(text('.ft-label')),'Running label: '+text('.ft-label'));
    assert(/^2[34]:\\d\\d$/.test(text('.ft-time')),'Running big number is not the session: '+text('.ft-time'));
    assert(document.querySelectorAll('.float-timer').length===1,'Two popups are shown');
    assert(!document.querySelector('.study-gap-dialog[open]'),'Study gap dialog opened from the popup');

    // ✕ = 팝업만 숨김, 타이머는 계속
    card().querySelector('.ft-close').click();await tick();
    assert(!card()&&!document.querySelector('.float-timer')&&studyRunning(),'Hide stopped the timer or left a popup');
    // 세션 중 정지: 기록 저장, 주황 '다시'로 다시 보인다.
    study.querySelector('.timer-btn-stop').click();
    await wait(()=>focusPopupSaves.length===1&&!studyRunning(),'Stopping did not save');
    await wait(()=>card()?.classList.contains('float-timer-waiting'),'Popup did not return after stopping');
    assert(text('.ft-stop')==='다시','Restart button: '+text('.ft-stop'));
    assert(card().querySelector('select').value==='lecture','Picker lost the last pick');
    assert(focusPopupOpened.length===1,'Stopping during the session opened the session screen');

    // 휴식 중: 휴식 카운트다운 유지, 작은 줄에 세션 남은 시간. 휴식이 끝나면 세션 팝업으로.
    [...control.querySelectorAll('.act-chip-start')].find(b=>b.textContent==='휴식').click();
    const setup=()=>document.querySelector('dialog.planer-rest-setup[open]');
    await wait(()=>setup(),'Rest setup did not open');
    [...setup().querySelectorAll('button')].find(b=>b.textContent==='5분').click();
    await tick();
    [...setup().querySelectorAll('button')].find(b=>b.textContent==='휴식 시작').click();
    const rest=()=>document.querySelector('.float-timer-rest');
    await wait(()=>rest(),'Rest card did not appear');
    assert(!card(),'Session card overlaps the rest card');
    assert(focusPopupOpened.length===1,'Starting a rest opened the session screen');
    assert(/^0?[45]:\\d\\d$/.test(rest().querySelector('.ft-time').textContent),'Rest countdown: '+rest().querySelector('.ft-time').textContent);
    assert(/^🔥 세션 2[34]:\\d\\d 남음$/.test(rest().querySelector('.ft-label')?.textContent),'Rest session line: '+rest().querySelector('.ft-label')?.textContent);
    rest().querySelector('.ft-stop').click();
    const review=()=>document.querySelector('dialog.planer-rest-review[open]');
    await wait(()=>review(),'Rest review did not open');
    [...review().querySelectorAll('button')].find(b=>b.textContent==='종료').click();
    await wait(()=>!review()&&card()?.classList.contains('float-timer-waiting'),'Session popup did not return after the rest');

    // 최소화: 선택 칸 없이 '다시'가 마지막에 고른 활동을 켠다.
    pref('timer-compact',true);await wait(()=>card()?.classList.contains('float-timer-compact'));
    assert(!card().querySelector('select')&&text('.ft-name')==='벼락치기','Compact popup shows a picker or the emoji');
    card().querySelector('.ft-stop').click();
    await wait(()=>studyRunning()&&text('.ft-stop')==='■ 정지','Compact start did not run the timer: '+[...document.querySelectorAll('[role=alert]')].map(e=>e.textContent).join('|')+' running='+!!studyRunning()+' btn='+text('.ft-stop'));
    assert(study.querySelector('.timer-activity').textContent==='강의','Compact start used the wrong activity');
    await wait(()=>focusPopupOpened.length===2,'Restarting did not open the session screen');
    pref('timer-compact',false);await wait(()=>!card().classList.contains('float-timer-compact'));

    // 세션 끝(타이머 켜짐): 작은 알림, +초, 초록. 타이머는 멈추지 않는다.
    pref('timer-switch-prompt',true);
    focusTest.set(session('s2',{createdAt:Date.now()-25*MIN+1500}));
    await wait(()=>/^00:0\\d$/.test(text('.ft-time')),'New session did not take over: '+text('.ft-time'));
    await new Promise(resolve=>setTimeout(resolve,1800));
    focusTest.refresh();
    const toast=()=>document.querySelector('.focus-end-toast');
    await wait(()=>toast(),'End notice did not appear');
    assert(toast().textContent==='🔥 25분 세션 끝!타이머는 계속 가요. 끊고 싶을 때 정지하세요.','End notice: '+toast().textContent);
    await wait(()=>/^\\+00:0\\d$/.test(text('.ft-time')),'Overtime did not count up: '+text('.ft-time'));
    assert(card().style.getPropertyValue('--ft-color')==='#16a34a','Ended color: '+card().style.getPropertyValue('--ft-color'));
    assert(studyRunning(),'Session end stopped the timer');
    // 끝난 뒤 정지: 같이 집중 화면을 열고 다음 활동 창은 겹쳐 띄우지 않는다.
    const savesBeforeEnd=focusPopupSaves.length;
    card().querySelector('.ft-stop').click();
    await wait(()=>focusPopupSaves.length===savesBeforeEnd+1,'Stop after the end did not save');
    await wait(()=>focusPopupOpened.length===3,'Stop after the end did not open the session screen');
    await tick();
    assert(!card()&&!toast(),'Popup or notice stayed after the end stop');
    assert(!document.querySelector('dialog.timer-switch-dialog[open]'),'Next-activity dialog overlapped the session screen');
    focusTest.refresh();await tick();
    assert(!card(),'A closed session came back');

    // 세션 끝(타이머 꺼짐): +초 없이 끝!과 닫기
    focusTest.set(session('s3',{createdAt:Date.now()-25*MIN+1200}));
    await wait(()=>card()?.classList.contains('float-timer-waiting'));
    await new Promise(resolve=>setTimeout(resolve,1500));
    focusTest.refresh();
    await wait(()=>text('.ft-time')==='끝!','Idle end did not show 끝!: '+text('.ft-time'));
    assert(text('.ft-label')==='25분 세션 종료'&&text('.ft-stop')==='닫기','Idle end texts: '+text('.ft-label')+'/'+text('.ft-stop'));
    assert(!card().classList.contains('float-timer-waiting'),'Ended popup is still orange');
    await wait(()=>toast()?.textContent.endsWith('수고했어요. 잠시 쉬어요.'),'Idle end notice: '+toast()?.textContent);
    card().querySelector('.ft-stop').click();
    await wait(()=>focusPopupOpened.length===4,'Close after the end did not open the session screen');
    await tick();
    assert(!card()&&!toast(),'Popup or notice stayed after close');

    // 끝난 세션 정보가 사라진 뒤(다음 세션 로비) 정지해도 끝난 뒤의 정지다: 같이 집중 화면, 다음 활동 창 없음.
    focusTest.set(session('s5',{createdAt:Date.now()-25*MIN+2500}));
    await wait(()=>card()?.classList.contains('float-timer-waiting'),'s5 popup did not appear');
    card().querySelector('.ft-stop').click();
    await wait(()=>studyRunning()&&text('.ft-stop')==='■ 정지','s5 start did not run the timer');
    await new Promise(resolve=>setTimeout(resolve,2700));
    focusTest.refresh();
    await wait(()=>/^\\+00:0\\d$/.test(text('.ft-time')),'s5 overtime: '+text('.ft-time'));
    focusTest.set(session('s6',{createdAt:Date.now(),startOffsetSec:300}));
    await wait(()=>!card(),'Ended session popup stayed after the next lobby');
    const savesBeforeLobbyStop=focusPopupSaves.length;
    study.querySelector('.timer-btn-stop').click();
    await wait(()=>focusPopupSaves.length===savesBeforeLobbyStop+1,'Stop after the lobby did not save');
    await wait(()=>focusPopupOpened.join()==='g1,g1,g1,g1,g1,g1','Stop after the lobby did not open the session screen: '+focusPopupOpened.join());
    await tick();
    assert(!document.querySelector('dialog.timer-switch-dialog[open]'),'Next-activity dialog opened after the ended session went away');

    // 진행 중을 본 적 없이 이미 끝난 세션
    focusTest.set(session('s4',{createdAt:Date.now()-40*MIN}));await tick();
    assert(!card(),'An already-ended session showed a popup');

    // 세션 중에는 통제 자동 기록·정지 후 다음 활동 창·휴식 타이머 연결이 동작하지 않는다(팝업 설정을 꺼도 같다).
    pref('timer-switch-prompt',true);pref('flow-rest',true);pref('study-gap-control',true);
    const pickMath=async()=>{setSelect(study.querySelector('select'),'math');await wait(()=>!study.querySelector('.timer-btn-start').disabled);study.querySelector('.timer-btn-start').click();};
    const dialog=()=>document.querySelector('dialog.timer-switch-dialog[open]');
    // 6분 일한 것처럼 정지(휴식 연결은 5분부터)
    const stopAfterWork=async()=>{const saved=focusPopupSaves.length,real=Date.now;Date.now=()=>real()+6*MIN;
      try{study.querySelector('.timer-btn-stop').click();}finally{Date.now=real;}
      await wait(()=>focusPopupSaves.length===saved+1&&!studyRunning(),'Work stop did not save');await tick();};
    for(const popupOn of [true,false]){
      pref('timer-popup',popupOn);focusTest.set(session('s8-'+popupOn));await tick();
      await pickMath();
      await wait(()=>studyRunning(),'Gap record ran during the session (popup '+popupOn+')',2000);
      await stopAfterWork();
      assert(!dialog(),'Next-activity/rest dialog opened during the session (popup '+popupOn+')');
      focusTest.set(null);await tick();
    }
    pref('timer-popup',true);pref('study-gap-control',false);
    // 세션 전에 떠 있던 다음 활동 창은 세션이 시작되면 닫는다.
    await pickMath();await wait(()=>studyRunning());
    await stopAfterWork();
    assert(dialog()&&dialog().querySelector('.timer-switch-rest'),'Dialog should open outside a session');
    focusTest.set(session('s9'));
    await wait(()=>!dialog(),'Dialog stayed open after the session started',2000);
    focusTest.set(null);pref('flow-rest',false);await tick();

    // 휴대폰 웹앱: 세션 중에 타이머에서 직접 시작해도 같이 집중 화면. 집중 화면은 덮지 않고 세션 카드만.
    pref('timer-switch-prompt',false);pref('study-gap-control',false);
    focusTest.mobile();focusTest.set(session('s7'));
    await wait(()=>card(),'s7 popup did not appear');
    const opensBefore=focusPopupOpened.length;
    const pickStudy=async()=>{setSelect(study.querySelector('select'),'math');await wait(()=>!study.querySelector('.timer-btn-start').disabled);study.querySelector('.timer-btn-start').click();};
    await pickStudy();
    await wait(()=>focusPopupOpened.length===opensBefore+1&&text('.ft-stop')==='■ 정지','Mobile start did not open the session screen');
    assert(!document.querySelector('.timer-focus'),'Focus screen covered the session screen');
    study.querySelector('.timer-btn-stop').click();
    await wait(()=>!studyRunning()&&study.querySelector('.timer-btn-start'),'Mobile stop did not finish');
    // 세션이 없으면 예전처럼 집중 화면
    focusTest.set(null);await wait(()=>!card());
    await pickStudy();
    await wait(()=>document.querySelector('.timer-focus'),'Focus screen did not open without a session');
    assert(focusPopupOpened.length===opensBefore+1,'Starting without a session opened the session screen');
    return {web:true,saves:focusPopupSaves.length};
  })()`);

  // 2) Electron 항상 위 창
  const popup = new BrowserWindow({ show: false, webPreferences: {
    sandbox: true, offscreen: true, backgroundThrottling: false, preload: path.join(__dirname, '../electron/timer-popup-preload.cjs'),
  } });
  const commands = [];
  let stops = 0;
  ipcMain.on('focus:popup-command', (_event, command) => commands.push(command));
  ipcMain.on('timer:stop-from-popup', () => { stops += 1; });
  await popup.loadFile(path.join(__dirname, '../electron/timer-popup.html'));
  const read = () => popup.webContents.executeJavaScript(`new Promise(resolve=>setTimeout(()=>resolve({
    name:document.querySelector('#name').textContent, time:document.querySelector('#time').textContent,
    label:document.querySelector('#session-label').textContent, labelShown:getComputedStyle(document.querySelector('#session-label')).display!=='none',
    pick:document.querySelector('#session-pick')?.value??null, options:[...document.querySelectorAll('#session-pick option')].map(o=>o.textContent),
    button:document.querySelector('#stop-btn').textContent, disabled:document.querySelector('#stop-btn').disabled,
    waiting:document.body.dataset.waiting, border:document.body.style.borderColor, inHeader:!!document.querySelector('#header #time'),
  }),320))`);
  const click = (selector) => popup.webContents.executeJavaScript(`document.querySelector('${selector}').click()`);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 120));
  const check = (condition, message, state) => { if (!condition) throw Error(message + ': ' + JSON.stringify(state)); };
  const base = { key: 'g1/s1', title: '벼락치기', durationMin: 25, choices: [{ id: 'lecture', name: '강의' }, { id: 'math', name: '수학' }], choice: 'math', again: false };

  // 타이머 꺼짐: 주황, 선택 칸, 시작 → start 명령
  popup.webContents.send('timer:data', { mode: 'session', compact: false, session: { ...base, endTs: Date.now() + 10 * 60000 } });
  let state = await read();
  check(state.name === '🔥 벼락치기' && /^(10:00|09:5\d)$/.test(state.time) && state.pick === 'math' && state.options.join() === '강의,수학'
    && state.button === '시작' && state.waiting === 'true' && state.border === 'rgb(234, 88, 12)', 'Idle popup', state);
  await popup.webContents.executeJavaScript(`(()=>{const s=document.querySelector('#session-pick');s.value='lecture';s.dispatchEvent(new Event('change'));})()`);
  await click('#stop-btn');
  await click('#close-btn');
  await settle();
  check(JSON.stringify(commands) === JSON.stringify([
    { type: 'pick', key: 'g1/s1', activityId: 'lecture' }, { type: 'start', key: 'g1/s1', activityId: 'lecture' }, { type: 'hide', key: 'g1/s1' },
  ]), 'Idle commands', commands);
  // 한 번 켠 뒤에는 '다시'
  popup.webContents.send('timer:data', { mode: 'session', compact: false, session: { ...base, again: true, endTs: Date.now() + 60000 } });
  state = await read();
  check(state.button === '다시', 'Restart label', state);

  // 타이머 켜짐: 큰 숫자 = 세션, 작은 줄 = 내 활동·기록 시간, ✕는 숨기기, 정지는 기존 정지 통로
  commands.length = 0;
  popup.webContents.send('timer:data', { actName: '수학', color: '#8b5cf6', startTs: Date.now() - 65000, startLabel: '13:00', compact: false,
    session: { ...base, endTs: Date.now() + 5 * 60000 } });
  state = await read();
  check(state.name === '🔥 벼락치기' && /^0[45]:\d\d$/.test(state.time) && /^수학 · 01:0\d$/.test(state.label) && state.labelShown
    && state.button === '■ 정지' && state.waiting === 'false' && state.border === 'rgb(139, 92, 246)', 'Running popup', state);
  await click('#close-btn');
  await click('#stop-btn');
  await settle();
  check(commands.length === 1 && commands[0].type === 'hide' && stops === 1, 'Running commands', { commands, stops });
  // 끝난 뒤: +초, 초록
  popup.webContents.send('timer:data', { actName: '수학', color: '#8b5cf6', startTs: Date.now() - 65000, startLabel: '13:00', compact: false,
    session: { ...base, endTs: Date.now() - 3000 } });
  state = await read();
  check(/^\+00:0[34]$/.test(state.time) && state.border === 'rgb(22, 163, 74)' && state.button === '■ 정지', 'Overtime popup', state);

  // 타이머 꺼진 채 끝남: 끝!·닫기, ✕도 닫기
  commands.length = 0;
  popup.webContents.send('timer:data', { mode: 'session', compact: false, session: { ...base, endTs: Date.now() - 1000 } });
  state = await read();
  check(state.time === '끝!' && state.label === '25분 세션 종료' && state.button === '닫기' && state.waiting === 'false', 'Ended idle popup', state);
  await click('#stop-btn');
  await click('#close-btn');
  await settle();
  check(commands.map((c) => c.type).join() === 'close,close', 'Ended commands', commands);

  // 최소화: 선택 칸 없이 '시작'이 고른 활동을 켠다
  commands.length = 0;
  popup.webContents.send('timer:data', { mode: 'session', compact: true, session: { ...base, endTs: Date.now() + 60000 } });
  state = await read();
  check(state.name === '벼락치기' && state.inHeader && !state.labelShown && state.pick === null && state.button === '시작', 'Compact idle popup', state);
  await click('#stop-btn');
  await settle();
  check(commands.length === 1 && commands[0].activityId === 'math', 'Compact start', commands);

  // 휴식 중: 휴식 카운트다운, 작은 줄에 세션 남은 시간
  const restStart = Date.now();
  popup.webContents.send('timer:data', { mode: 'rest', startTs: restStart, endTs: restStart + 5 * 60000, key: `${restStart}:${restStart + 5 * 60000}`,
    actName: '휴식', color: '#6366f1', compact: false, session: { ...base, endTs: Date.now() + 12 * 60000 } });
  state = await read();
  check(/^0[45]:\d\d$/.test(state.time) && /^🔥 세션 1[12]:\d\d 남음$/.test(state.label) && state.labelShown && state.button === '휴식 마치기'
    && state.name === '휴식', 'Rest popup with session', state);
  // 세션이 없으면 기존 기록 팝업 그대로(✕ = 정지)
  popup.webContents.send('timer:data', { actName: '글쓰기', color: '#8b5cf6', startTs: Date.now() - 60000, startLabel: '13:00', compact: false });
  state = await read();
  check(state.name === '글쓰기' && !state.labelShown && state.button === '■ 정지' && state.waiting === 'false', 'Plain popup', state);
  await click('#close-btn');
  await settle();
  check(stops === 2, 'Plain close no longer stops', { stops });
  return { ...web, electronPopup: true };
});
