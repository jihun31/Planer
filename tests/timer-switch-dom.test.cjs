const path=require('node:path');
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/timer-switch.html',
  stubs:{'/features/planner/usePlanner':'tests/fixtures/timer-switch-data.jsx','/features/planner/useControl':'tests/fixtures/timer-switch-data.jsx','/features/plans/useDayPlans':'tests/fixtures/timer-switch-data.jsx'},
  timeout:60000,
  window:{width:1360,height:980,offscreen:true},
},async({win,BrowserWindow})=>{
  const {ipcMain}=require('electron');
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message='UI timed out')=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const tick=()=>new Promise(resolve=>setTimeout(resolve,80));
    const study=document.querySelector('#study'),control=document.querySelector('#control');
    const chip=(root,name)=>[...root.querySelectorAll('.act-chip-start')].find(button=>button.textContent===name);
    const floatName=()=>document.querySelector('.float-timer .ft-name')?.textContent;
    const prompt=()=>document.querySelector('dialog.timer-switch-dialog[open]');
    const stop=()=>document.querySelector('.float-timer .ft-stop').click();
    await wait(()=>chip(study,'강의')&&chip(control,'유튜브'));

    // 시작 체크리스트의 타이머 연습은 정지 신호로 멈춘다(정지 버튼과 같이 저장하고 다음 활동 창은 띄우지 않는다).
    chip(study,'강의').click();await wait(()=>floatName()==='강의','Study timer did not start');
    window.dispatchEvent(new Event('planer:guide-stop-timer'));await wait(()=>timerSwitchSaves.length===1,'Guide stop signal did not stop and save the timer');await tick();
    assert(!prompt(),'Switch prompt appeared after the guide practice stop');

    // 정지하면 늘 다음 활동 창이 뜬다(설정 없음).
    chip(study,'강의').click();await wait(()=>floatName()==='강의');
    stop();await wait(()=>prompt(),'Switch prompt did not appear after stopping');
    const groups=[...prompt().querySelectorAll('.timer-switch-group')].map(group=>[group.querySelector('h3').textContent,[...group.querySelectorAll('button')].map(button=>button.textContent)]);
    assert(JSON.stringify(groups)===JSON.stringify([['기록',['강의']],['통제',['휴식','이동','유튜브']]]),'Unexpected switch badges: '+JSON.stringify(groups));
    assert(prompt().querySelector('.timer-switch-finished').textContent.includes('강의'),'Prompt does not name the finished activity');

    // 남은 하루 계획: 지금 시간대 2개까지, 나머지와 앞 시간대에 남은 일은 한 줄로 접는다. 체크해도 줄만 긋고 남아 되돌릴 수 있다.
    assert(!prompt().querySelector('.remaining-plans'),'Plans box appeared without plans');
    const plan=(key,slot,earlier=false)=>({key,title:key,slot,earlier,checked:false,locked:false});
    setTodayDue({slot:'오후',failed:false,items:[plan('보고서','오후'),plan('단어','오후'),plan('전화','오후'),plan('답장','오전',true)]});
    await wait(()=>prompt().querySelector('.remaining-plans'),'Plans box did not appear');
    const planBox=()=>prompt().querySelector('.remaining-plans'),planRows=()=>[...planBox().querySelectorAll('label')].map(row=>row.textContent+(row.querySelector('input').checked?'*':''));
    assert(JSON.stringify(planRows())==='["보고서","단어"]'&&planBox().querySelector('h3').textContent==='남은 계획4개','Unexpected plans: '+planBox().textContent);
    planBox().querySelector('input').click();await wait(()=>planRows()[0]==='보고서*','Checked plan did not stay in the prompt');
    assert(planBox().querySelector('h3').textContent==='남은 계획3개','Checking did not lower the count');
    planBox().querySelector('input').click();await wait(()=>planRows()[0]==='보고서','Plan could not be unchecked');
    assert(JSON.stringify(planChecks)==='[["보고서",true],["보고서",false]]','Plan checks: '+JSON.stringify(planChecks));
    assert(planBox().querySelector('button').textContent==='+1개 더 · 오전에 남은 일 1개','Fold text: '+planBox().querySelector('button').textContent);
    planBox().querySelector('button').click();await wait(()=>planRows().length===4,'Plans did not unfold');
    assert(planRows()[3]==='답장오전','Earlier plan has no slot label: '+planRows()[3]);
    setTodayDue(null);await wait(()=>!prompt().querySelector('.remaining-plans'));

    // 통제 활동을 고르면 통제 타이머로 전환된다.
    [...prompt().querySelectorAll('button')].find(button=>button.textContent==='유튜브').click();
    await wait(()=>floatName()==='유튜브','Picking a control badge did not start the control timer');
    assert(!prompt(),'Prompt stayed open after switching');
    assert(control.querySelector('.timer-running')&&!study.querySelector('.timer-running'),'Switch started the wrong timer');

    // 다시 기록 활동으로 전환.
    stop();await wait(()=>prompt());
    assert(timerSwitchSaves.at(-1).activityId==='youtube'&&timerSwitchSaves.at(-1).control,'Control timer was not saved to control');
    [...prompt().querySelectorAll('button')].find(button=>button.textContent==='강의').click();
    await wait(()=>floatName()==='강의'&&study.querySelector('.timer-running'),'Picking a study badge did not start the study timer');

    // 종료하면 아무것도 시작하지 않는다.
    stop();await wait(()=>prompt());
    [...prompt().querySelectorAll('button')].find(button=>button.textContent==='종료').click();await tick();
    assert(!prompt()&&!document.querySelector('.float-timer')&&!document.querySelector('.timer-running'),'Ending still left a timer running');

    // 다른 탭(숨은 기록 화면)에서 정지하면 기록 화면으로 옮겨 창을 보여 준다.
    chip(study,'강의').click();await wait(()=>floatName()==='강의');
    hideTimerView('planner');await wait(()=>study.hidden,'Study panel did not hide');
    stop();await wait(()=>prompt(),'Switch prompt did not appear after stopping from another tab');
    assert(!study.hidden&&prompt().getBoundingClientRect().height>0,'Stopping from another tab left the prompt hidden');
    [...prompt().querySelectorAll('button')].find(button=>button.textContent==='종료').click();await tick();
    // 휴식은 휴식 타이머 설정 창으로 이어진다.
    chip(study,'강의').click();await wait(()=>floatName()==='강의');
    stop();await wait(()=>prompt());
    [...prompt().querySelectorAll('button')].find(button=>button.textContent==='휴식').click();
    await wait(()=>document.querySelector('dialog.planer-rest-setup[open]'),'Picking rest did not open the rest timer');
    assert(!document.querySelector('.timer-running'),'Rest started an elapsed timer');
    const setup=()=>document.querySelector('dialog.planer-rest-setup[open]');
    const review=()=>document.querySelector('dialog.planer-rest-review[open]');
    const button=(dialog,text)=>[...dialog.querySelectorAll('button')].find(item=>item.textContent===text);
    const setInput=(input,value)=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
      input.dispatchEvent(new Event('input',{bubbles:true}));
    };
    const popups=[],reminders=[];
    let popupCommand;
    const timerStopped=[];
    window.electronAPI={
      onTimerStopped:callback=>{timerStopped.push(callback);return ()=>{};},
      openRestPopup:async data=>{popups.push(data);return {ok:true};},
      onRestPopupCommand:callback=>{popupCommand=callback;return ()=>{popupCommand=null;};},
      scheduleRestReminder:data=>reminders.push(data),
    };

    // 휴식 활동 배지는 없고, 휴식 시간 → 시간 관리 활동 → 복귀 후 첫 행동 순서다.
    const fields=[...setup().querySelectorAll('.planer-rest-field')].map(field=>field.firstElementChild.textContent);
    assert(JSON.stringify(fields)===JSON.stringify(['휴식 시간','시간 관리 활동','복귀 후 첫 행동']),'Unexpected rest plan order: '+JSON.stringify(fields));
    assert(!button(setup(),'활동 관리')&&!setup().querySelector('#planer-rest-activity'),'Rest activity badges are still in the plan');
    assert(button(setup(),'강의').getAttribute('aria-pressed')==='false','Return activity should start unselected');
    assert(!button(setup(),'휴식 시작').disabled,'Optional fields blocked a timed rest');

    // 휴식 시간은 한 줄: 제한 없음·10·15·30분, 끝에 분 입력 칸. 마지막으로 고른 시간(처음은 10분)이 골라져 있고, 입력 칸에 쓰면 그 값을 고른 것으로 본다.
    const times=setup().querySelector('.planer-rest-times');
    const row=[...times.children].map(item=>item.tagName==='INPUT'?'입력':item.textContent);
    assert(JSON.stringify(row)===JSON.stringify(['제한 없음','10분','15분','30분','입력']),'Unexpected duration row: '+JSON.stringify(row));
    const unlimited=button(setup(),'제한 없음');
    assert(button(setup(),'10분').getAttribute('aria-pressed')==='true'&&unlimited.getAttribute('aria-pressed')==='false','The default rest time is not the stored one');
    const custom=times.querySelector('input');
    const typeMinutes=value=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(custom,value);custom.dispatchEvent(new Event('input',{bubbles:true}));};
    typeMinutes('0');await wait(()=>button(setup(),'휴식 시작').disabled,'Invalid custom minutes were accepted');
    assert(unlimited.getAttribute('aria-pressed')==='false'&&custom.classList.contains('is-on'),'Typing did not select the custom entry');
    typeMinutes('25');await wait(()=>!button(setup(),'휴식 시작').disabled,'Typed minutes were not accepted');
    unlimited.click();await wait(()=>unlimited.getAttribute('aria-pressed')==='true');
    assert(custom.value===''&&!custom.classList.contains('is-on'),'Choosing a button kept the typed minutes');
    const {plannerDate,timerSegments}=await import('../../src/features/planner/scheduleTime.mjs');
    const [year,month,day]=plannerDate().split('-').map(Number);
    const realNow=Date.now;
    let restNow=new Date(year,month-1,day+1,4,58,10).getTime();
    Date.now=()=>restNow;
    const savesBeforeRest=timerSwitchSaves.length;
    button(setup(),'휴식 시작').click();
    await wait(()=>popups.length&&popupCommand,'Unlimited rest did not open');
    const active=popups.at(-1);
    const {restTimer}=await import('../../src/components/planner/restTimer.jsx');
    const saved=restTimer.read('switch-user');
    assert(active.endTs===null&&active.actName==='휴식'&&saved.minutes===null&&saved.session?.endTs===null,'Unlimited rest was not restored from storage');
    assert(saved.session.action===''&&!saved.session.returnActivityId,'Blank fields did not stay blank');
    assert(!review()&&reminders.length===0,'Unlimited rest expired or scheduled a reminder');
    restNow+=70000;
    popupCommand({type:'end',key:active.startTs+':null'});
    await wait(()=>review(),'Unlimited rest could not be ended');
    assert(!review().querySelector('.planer-rest-action'),'An empty return action was displayed');
    assert(timerSwitchSaves.length===savesBeforeRest,'A rest waiting for review was already saved');

    button(review(),'휴식 연장').click();await wait(()=>button(review(),'10분'));
    button(review(),'10분').click();await wait(()=>!button(review(),'연장 시작').disabled);
    button(review(),'연장 시작').click();
    await wait(()=>popups.length>1&&reminders.length,'Timed extension did not schedule a deadline');
    const timed=popups.at(-1);
    assert(Number.isFinite(timed.endTs)&&timed.endTs===reminders.at(-1).endTs,'Timed rest lost its deadline');
    restNow+=125000;
    popupCommand({type:'end',key:timed.startTs+':'+timed.endTs});
    await wait(()=>review());
    button(review(),'업무 복귀').click();
    await wait(()=>!review());
    assert(!document.querySelector('.timer-running'),'Work resumed with an unselected activity');
    assert(timerSwitchRestReturns.length===1&&timerSwitchRestReturns[0]===undefined,'Return to work did not invoke its callback');
    const recorded=timerSwitchSaves.at(-1),expected=timerSegments(active.startTs,restNow);
    assert(timerSwitchSaves.length===savesBeforeRest+1&&recorded.control&&recorded.customName==='휴식'&&recorded.group==='controlled',
      'The completed rest was not saved as one control timer');
    assert(expected.length===2&&JSON.stringify(recorded.segments)===JSON.stringify(expected),
      'The rest was not split across planner days at the actual finish time');
    assert(control.querySelector('.cal-day.cal-sel .cal-dot')&&control.querySelector('.ds-summary-group-activities')?.textContent.includes('휴식'),
      'The completed rest did not appear in the calendar and daily summary');

    restNow=new Date(year,month-1,day,12,0,10).getTime();
    chip(control,'휴식').click();await wait(()=>setup());
    button(setup(),'강의').click();
    await wait(()=>button(setup(),'강의').getAttribute('aria-pressed')==='true');
    const popupCount=popups.length;
    button(setup(),'휴식 시작').click();
    await wait(()=>popups.length>popupCount);
    const scheduled=restTimer.read('switch-user').session;
    assert(scheduled.returnActivityId==='lecture','Rest has no return activity to skip');
    restNow+=1000;
    popupCommand({type:'end',key:scheduled.startTs+':'+scheduled.endTs});
    await wait(()=>review());
    const end=button(review(),'종료');
    const position=element=>element.getBoundingClientRect().left;
    assert(end===end.parentElement.firstElementChild&&position(end)===position(end.parentElement),
      'End button is not on the left edge of the review actions');
    const attempts=[];
    let rejectFirstSave;
    window.timerSwitchBeforeSave=data=>{
      attempts.push(data);
      if(attempts.length===1)return new Promise((_resolve,reject)=>{rejectFirstSave=reject;});
    };
    end.click();end.click();
    await wait(()=>rejectFirstSave&&review()?.querySelector('[role="status"]'),'Rest was not sent for saving');
    rejectFirstSave(Error('Temporary save failure'));
    await wait(()=>review()?.querySelector('[role="alert"]')&&!button(review(),'종료').disabled,
      'Save failure did not keep the review open for retry');
    assert(attempts.length===1&&timerSwitchSaves.length===savesBeforeRest+1
      &&restTimer.read('switch-user').session?.endTs===restNow,'Duplicate clicks saved a rest or failure lost the original interval');
    restNow+=120000;
    button(review(),'종료').click();await wait(()=>!review());
    const short=timerSwitchSaves.at(-1);
    assert(attempts.length===2&&JSON.stringify(attempts[0])===JSON.stringify(attempts[1]),'Retry changed the rest record');
    assert(timerSwitchSaves.length===savesBeforeRest+2&&short.customName==='휴식'&&short.segments.length===1
      &&short.segments[0].endMin-short.segments[0].startMin===1,'Short rest was not saved as a one-minute rest');
    assert(restTimer.read('switch-user').session===null,'End did not clear the rest session');
    assert(timerSwitchRestReturns.length===1,'End invoked the return to work callback');

    // 타이머 최소화: 기본은 꺼져 있고(OFF), 켜면 작은 크기·짧은 버튼 문구가 된다.
    restNow=new Date(year,month-1,day,13,0,0).getTime();
    chip(study,'강의').click();await wait(()=>floatName()==='강의');
    const floatBox=()=>document.querySelector('.float-timer');
    assert(!floatBox().classList.contains('float-timer-compact'),'Compact timer should be off by default');
    assert(floatBox().querySelector('.ft-start'),'Default float timer did not show the start label');
    localStorage.setItem('planer:timer-compact:switch-user','true');window.dispatchEvent(new Event('planer:timer-preferences'));
    await wait(()=>floatBox().classList.contains('float-timer-compact'),'Turning compact on did not shrink float timer');
    assert(floatBox().querySelector('.ft-stop').textContent==='■ 정지','Compact float timer did not shorten stop button');
    assert(!floatBox().querySelector('.ft-start'),'Compact float timer showed start label');
    localStorage.setItem('planer:timer-compact:switch-user','false');window.dispatchEvent(new Event('planer:timer-preferences'));
    await wait(()=>!floatBox().classList.contains('float-timer-compact'),'Turning compact off did not expand float timer');
    assert(floatBox().querySelector('.ft-stop').textContent==='■ 정지','Expanded float timer changed stop button text');
    assert(floatBox().querySelector('.ft-start'),'Expanded float timer did not restore start label');
    localStorage.setItem('planer:timer-compact:switch-user','true');window.dispatchEvent(new Event('planer:timer-preferences'));
    await wait(()=>floatBox().classList.contains('float-timer-compact'),'Turning compact back on did not shrink float timer');
    const restButton=()=>prompt()?.querySelector('.study-gap-actions .timer-switch-rest');
    const badges=()=>[...prompt().querySelectorAll('.timer-switch-group button')].map(item=>item.textContent);
    // 기록 타이머를 5분 넘게 쓰고 정지하면 창 하나에 활동 배지와 휴식 버튼이 함께 나온다(설정 없음). 종료는 왼쪽, 휴식 시작은 오른쪽이고 휴식이 포커스를 받는다.
    // 종료·ESC는 창만 닫고, 배지를 고르면 휴식 없이 그 활동으로 바뀐다.
    const closeCases=[['종료',ask=>button(ask,'종료').click()],['ESC',ask=>ask.dispatchEvent(new Event('cancel',{cancelable:true}))]];
    for(const [label,close] of closeCases){
      chip(study,'강의').click();await wait(()=>floatName()==='강의');restNow+=50*60000;
      const skipPopups=popups.length,skipSaves=timerSwitchSaves.length;
      stop();await wait(()=>restButton(),'Combined dialog has no rest button ('+label+')');
      const actions=[...prompt().querySelectorAll('.study-gap-actions button')].map(item=>item.textContent);
      assert(JSON.stringify(actions)===JSON.stringify(['종료','휴식 시작 (10분)']),'Unexpected action row: '+JSON.stringify(actions));
      assert(restButton().classList.contains('study-gap-primary')&&document.activeElement===restButton(),'Rest button is not the focused primary button');
      assert(JSON.stringify(badges())===JSON.stringify(['강의','휴식','이동','유튜브']),'Badges missing next to the rest button: '+JSON.stringify(badges()));
      await tick();
      assert(popups.length===skipPopups&&restTimer.read('switch-user').session===null,'Rest started before pressing the button ('+label+')');
      assert(timerSwitchSaves.length===skipSaves+1,'Work was not saved before the dialog ('+label+')');
      close(prompt());await wait(()=>!prompt(),'Dialog did not close ('+label+')');await tick();
      assert(popups.length===skipPopups&&restTimer.read('switch-user').session===null&&!setup()&&!document.querySelector('.timer-running'),
        'Closing the dialog started something ('+label+')');
    }
    chip(study,'강의').click();await wait(()=>floatName()==='강의');restNow+=50*60000;
    stop();await wait(()=>restButton());
    button(prompt(),'유튜브').click();
    await wait(()=>floatName()==='유튜브','Picking a badge next to the rest button did not switch');
    assert(!prompt()&&restTimer.read('switch-user').session===null,'Picking a badge started the rest');
    // 통제 타이머를 정지하면 휴식 버튼 없이 활동 배지만 나온다.
    restNow+=50*60000;
    stop();await wait(()=>prompt());
    assert(!restButton()&&badges().length===4,'Control timer stop offered the flow rest');
    button(prompt(),'종료').click();await wait(()=>!prompt());

    // 휴식 시작을 누르면 일한 시간에 맞춘 휴식이 시작된다.
    chip(study,'강의').click();await wait(()=>floatName()==='강의');restNow+=50*60000;
    const flowPopups=popups.length,flowSaves=timerSwitchSaves.length;
    stop();await wait(()=>restButton(),'Rest button did not appear');
    restButton().click();
    await wait(()=>popups.length>flowPopups,'Pressing rest did not start the rest timer');
    assert(!prompt(),'Dialog stayed open after starting the rest');
    const flow=restTimer.read('switch-user');
    assert(timerSwitchSaves.length===flowSaves+1&&timerSwitchSaves.at(-1).activityId==='lecture','Work was not saved before the rest');
    assert(flow.session.endTs-flow.session.startTs===10*60000&&flow.session.name==='휴식'&&flow.session.returnActivityId==='lecture',
      'Flow rest length or return activity is wrong: '+JSON.stringify(flow.session));
    assert(popups.at(-1).returnName==='강의'&&popups.at(-1).always===false,'Rest popup did not get the return activity: '+JSON.stringify(popups.at(-1)));
    assert(!prompt()&&!setup()&&!document.querySelector('.timer-running'),'Flow rest opened a dialog or left a timer running');
    // 휴식이 끝나도 팝업은 +시간을 세며 남는다. 그 뒤 팝업에서 돌아가면 마친 시각까지 휴식으로 기록하고 하던 활동으로 돌아간다.
    const closedPopups=[];window.electronAPI.closeRestPopup=restore=>closedPopups.push(restore);
    restNow+=12*60000;
    popupCommand({type:'expire',key:flow.session.startTs+':'+flow.session.endTs});
    await wait(()=>review(),'Expired rest did not wait for review');
    assert(closedPopups.length===0,'Natural rest end closed the popup or revealed the app');
    const overSaves=timerSwitchSaves.length;
    popupCommand({type:'back',key:flow.session.startTs+':'+flow.session.endTs});
    await wait(()=>!review()&&timerSwitchSaves.length===overSaves+1,'Popup return did not finish the rest');
    const over=timerSwitchSaves.at(-1),overExpected=timerSegments(flow.session.startTs,restNow);
    assert(over.customName==='휴식'&&JSON.stringify(over.segments)===JSON.stringify(overExpected),'Overtime rest was not recorded until finishing: '+JSON.stringify(over.segments));
    assert(timerSwitchRestReturns.at(-1)==='lecture','Popup return did not resume the stopped activity');
    assert(closedPopups.length===1&&closedPopups[0]===undefined&&restTimer.read('switch-user').session===null,'Finishing did not close the rest popup quietly');
    // 팝업 '항상': 배지·최근 활동을 팝업에 보내고, 팝업에서 고른 활동·휴식을 시작한다.
    // 팝업의 ■ 정지는 앱 창 대신 팝업에 정지 요청을 보내고, ✕는 앱 안의 다음 활동 창을 띄운다.
    const alwaysSent=[];let alwaysCommand;
    // 실제 앱처럼 처음부터 있는 연결로 보이게 새 객체로 바꾼다(앞의 구독은 같은 함수를 쓴다).
    window.electronAPI=Object.assign({},window.electronAPI,{setAlwaysPopup:data=>alwaysSent.push(data),onAlwaysPopupCommand:callback=>{alwaysCommand=callback;return ()=>{alwaysCommand=null;};},
      startTimerPopup:async()=>({ok:true}),closeTimerPopup:()=>{},minimizeMain:()=>{},closeRestPopup:()=>{}});
    localStorage.setItem('planer:timer-popup-mode:switch-user','always');window.dispatchEvent(new Event('planer:timer-preferences'));
    await wait(()=>alwaysSent.at(-1)?.groups?.length===2&&alwaysCommand,'Always popup data was not sent');
    const sentGroups=alwaysSent.at(-1).groups.map(group=>[group.view,group.activities.map(item=>item.name+(item.rest?'*':''))]);
    assert(JSON.stringify(sentGroups)===JSON.stringify([['planner',['강의']],['control',['휴식*','이동','유튜브']]]),'Unexpected popup groups: '+JSON.stringify(sentGroups));
    assert(JSON.stringify(alwaysSent.at(-1).recent.map(item=>item.view+':'+item.name))===JSON.stringify(['planner:강의','control:유튜브']),'Recent activities: '+JSON.stringify(alwaysSent.at(-1).recent));
    const runningName=()=>document.querySelector('.timer-running .timer-activity')?.textContent;
    alwaysCommand({type:'pick',view:'planner',activityId:'lecture'});
    await wait(()=>runningName()==='강의','Popup pick did not start the timer');
    assert(alwaysSent.at(-1).recent[0].name==='강의','Starting did not move the activity to the front of recent');
    restNow+=30*60000;
    const popupStopSaves=timerSwitchSaves.length;
    timerStopped.forEach(callback=>callback({reveal:false}));
    await wait(()=>timerSwitchSaves.length===popupStopSaves+1&&alwaysSent.at(-1).prompt,'Popup stop did not send the stop prompt');
    await tick();
    const asked=alwaysSent.at(-1).prompt;
    // 팝업에서 계획을 체크해도 다음 활동 칸(정지 요청)은 남는다.
    setTodayDue({slot:'오후',failed:false,items:[plan('보고서','오후')]});await wait(()=>alwaysSent.at(-1).plans?.items.length===1,'Plans were not sent to the popup');
    alwaysCommand({type:'plan',key:'보고서',checked:true});await wait(()=>alwaysSent.at(-1).plans.items[0].checked,'Popup plan check was not applied');
    assert(alwaysSent.at(-1).prompt?.key===asked.key,'Checking a plan closed the stop prompt');
    assert(!prompt()&&asked.finished.name==='강의'&&asked.finished.activityId==='lecture'&&asked.rest.minutes===6,'Unexpected popup stop prompt: '+JSON.stringify(asked));
    const alwaysPopups=popups.length;
    alwaysCommand({type:'flowrest'});
    await wait(()=>popups.length>alwaysPopups,'Popup rest did not start');
    let resting=restTimer.read('switch-user').session;
    assert(resting.endTs-resting.startTs===6*60000&&resting.returnActivityId==='lecture'&&popups.at(-1).always===true,'Popup flow rest is wrong: '+JSON.stringify(resting));
    await wait(()=>alwaysSent.at(-1).prompt===null,'Prompt stayed after starting the rest');
    // '항상'에서 끝나기 전 휴식 마치기는 앱 창 없이 바로 하던 활동으로 돌아간다.
    restNow+=2*60000;
    const returnsBefore=timerSwitchRestReturns.length;
    // 저장하는 동안 잠깐이라도 '휴식 종료' 창을 그리면 안 된다(화면이 깜빡인다).
    let flashes=0;const watchReview=new MutationObserver(()=>{if(review())flashes+=1;});
    watchReview.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
    popupCommand({type:'end',key:resting.startTs+':'+resting.endTs});
    await wait(()=>timerSwitchRestReturns.length===returnsBefore+1&&restTimer.read('switch-user').session===null,'Early popup end did not return to work');
    assert(timerSwitchRestReturns.at(-1)==='lecture'&&!review(),'Early popup end opened the review');
    assert(flashes===0,'Review flashed while the popup end was being saved');
    // 저장이 실패하면 팝업을 닫고 앱의 휴식 종료 창에서 까닭을 알리며, 그 창에서 다시 저장할 수 있다.
    alwaysCommand({type:'rest',minutes:10,returnActivityId:'lecture',action:''});
    await wait(()=>restTimer.read('switch-user').session,'Rest before the failed save did not start');
    resting=restTimer.read('switch-user').session;restNow+=2*60000;
    const beforeSave=window.timerSwitchBeforeSave,revealed=[];let failSave;
    window.electronAPI.closeRestPopup=restore=>revealed.push(restore);
    window.timerSwitchBeforeSave=()=>new Promise((_resolve,reject)=>{failSave=reject;});
    popupCommand({type:'end',key:resting.startTs+':'+resting.endTs});
    await wait(()=>failSave,'Popup end was not sent for saving');await new Promise(resolve=>setTimeout(resolve,200));
    assert(flashes===0&&!revealed.includes(true),'Review was drawn while saving');
    failSave(Error('Temporary save failure'));
    await wait(()=>review()?.querySelector('[role="alert"]')&&!button(review(),'업무 복귀').disabled,'Failed popup end has no way to retry');
    assert(revealed.includes(true),'App stayed hidden after the failure');
    watchReview.disconnect();window.timerSwitchBeforeSave=beforeSave;
    const savesBefore=timerSwitchSaves.length;
    button(review(),'업무 복귀').click();await wait(()=>!review()&&timerSwitchSaves.length===savesBefore+1,'Retry did not save the rest');
    window.electronAPI.closeRestPopup=()=>{};
    // 휴식 계획(팝업): 제한 없음·돌아갈 활동·복귀 후 첫 행동. '다른 활동'으로 마치면 팝업에 다음 활동 칸을 다시 연다.
    alwaysCommand({type:'rest',minutes:null,returnActivityId:'lecture',action:'책상 정리'});
    await wait(()=>restTimer.read('switch-user').session&&popupCommand,'Popup rest plan did not start');
    resting=restTimer.read('switch-user').session;
    assert(resting.endTs===null&&resting.action==='책상 정리'&&resting.returnActivityId==='lecture','Popup rest plan is wrong: '+JSON.stringify(resting));
    restNow+=3*60000;
    popupCommand({type:'other',key:resting.startTs+':null'});
    await wait(()=>restTimer.read('switch-user').session===null&&alwaysSent.at(-1).prompt?.finished===null,'Other did not reopen the popup choices');
    // ✕(앱 열기)로 정지하면 앱 안의 다음 활동 창이 뜬다.
    alwaysCommand({type:'pick',view:'planner',activityId:'lecture'});
    await wait(()=>runningName()==='강의');
    timerStopped.forEach(callback=>callback({reveal:true}));
    await wait(()=>prompt(),'✕ stop did not open the in-app dialog');
    button(prompt(),'종료').click();await wait(()=>!prompt());
    localStorage.setItem('planer:timer-popup-mode:switch-user','run');window.dispatchEvent(new Event('planer:timer-preferences'));
    await wait(()=>alwaysSent.at(-1)===null,'Turning always off did not clear the popup');
    Date.now=realNow;
    return {alwaysPopup:true,flowRest:true,timerCompact:true,overtimeRest:true,badgesGrouped:true,switchToControl:true,switchToStudy:true,endStops:true,restOpensRestTimer:true,revealsHiddenTab:true,unlimitedRest:true,timedExtension:true,restEnd:true,calendarRest:true,restSaveRetry:true,saves:timerSwitchSaves.length};
  })()`);
  const popup=new BrowserWindow({show:false,webPreferences:{
    sandbox:true,offscreen:true,backgroundThrottling:false,preload:path.join(__dirname,'../electron/preload.cjs'),
  }});
  const commands=[];
  ipcMain.on('rest:popup-command',(_event,command)=>commands.push(command));
  await popup.loadFile(path.join(__dirname,'../electron/timer-popup.html'));
  const startTs=Date.now()-4000;
  const key=startTs+':null';
  popup.webContents.send('timer:data',{mode:'rest',startTs,endTs:null,key,actName:'휴식',color:'#6366f1'});
  await popup.webContents.executeJavaScript(`(async()=>{
    const text=()=>document.querySelector('#time').textContent;
    const deadline=Date.now()+4000;
    while(Number(text().split(':').at(-1))<5){
      if(Date.now()>deadline)throw Error('Unlimited popup did not count elapsed time');
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    document.querySelector('#stop-btn').click();
  })()`);
  await new Promise(resolve=>setTimeout(resolve,100));
  if(commands.length!==1||commands[0].type!=='end'||commands[0].key!==key)throw Error('Unlimited popup sent an unexpected command');
  // 타이머 팝업 최소화 ON/OFF 전환 검증: compact일 때 시간이 상단 줄로 이동하고 버튼이 '■ 정지'가 된다.
  popup.webContents.send('timer:data',{actName:'글쓰기',color:'#8b5cf6',startTs:Date.now()-60000,startLabel:'13:00',compact:true});
  const compactState=await popup.webContents.executeJavaScript(`new Promise(resolve=>setTimeout(()=>resolve({
    compact:document.body.dataset.compact,
    inHeader:document.querySelector('#header #time')!==null,
    stopText:document.querySelector('#stop-btn').textContent,
    startDisplay:getComputedStyle(document.querySelector('#start-label')).display,
  }),80))`);
  if(compactState.compact!=='true'||!compactState.inHeader||compactState.stopText!=='■ 정지'||compactState.startDisplay!=='none')
    throw Error('Compact popup layout mismatch: '+JSON.stringify(compactState));
  popup.webContents.send('timer:data',{actName:'글쓰기',color:'#8b5cf6',startTs:Date.now()-60000,startLabel:'13:00',compact:false});
  const normalState=await popup.webContents.executeJavaScript(`new Promise(resolve=>setTimeout(()=>resolve({
    compact:document.body.dataset.compact,
    inHeader:document.querySelector('#header #time')!==null,
    stopText:document.querySelector('#stop-btn').textContent,
    startText:document.querySelector('#start-label').textContent,
  }),80))`);
  if(normalState.compact!=='false'||normalState.inHeader||normalState.stopText!=='■ 정지'||normalState.startText!=='13:00 시작')
    throw Error('Normal popup layout mismatch: '+JSON.stringify(normalState));
  // 휴식이 끝나면 팝업은 주황 +시간과 복귀 후 첫 행동을 보이고, 버튼으로 하던 활동에 돌아간다.
  const overStart=Date.now()-11*60000,overEnd=Date.now()-60000,overKey=overStart+':'+overEnd;
  commands.length=0;
  popup.webContents.send('timer:data',{mode:'rest',startTs:overStart,endTs:overEnd,key:overKey,actName:'휴식',color:'#6366f1',returnName:'강의',action:'보고서 열기',always:true});
  const overState=await popup.webContents.executeJavaScript(`new Promise(resolve=>setTimeout(()=>{
    const state={time:document.querySelector('#time').textContent,name:document.querySelector('#name').textContent,label:document.querySelector('#session-label').textContent,
      button:document.querySelector('#stop-btn').textContent,link:getComputedStyle(document.querySelector('#other-link')).display,over:document.body.dataset.over};
    document.querySelector('#stop-btn').click();document.querySelector('#other-link').click();resolve(state);},120))`);
  if(!overState.time.startsWith('+01:')||overState.name!=='휴식 끝'||overState.label!=='보고서 열기'||overState.button!=='▶ 강의'||overState.link==='none'||overState.over!=='true')
    throw Error('Overtime rest popup mismatch: '+JSON.stringify(overState));
  await new Promise(resolve=>setTimeout(resolve,100));
  const overTypes=commands.map(command=>command.type).filter(type=>type!=='expire');
  if(JSON.stringify(overTypes)!=='["back","other"]'||commands.some(command=>command.key!==overKey))throw Error('Overtime popup commands: '+JSON.stringify(commands));

  // 팝업 '항상'의 멈춤: ❚❚, 멈춘 지 N분, 최근 활동 바로 시작, 다른 활동…(다음 활동 칸) → 휴식 배지(휴식 계획) → 휴식 시작.
  const always=[];
  ipcMain.on('timer:always-command',(_event,command)=>always.push(command));
  const groups=[{view:'planner',label:'기록',activities:[{id:'lecture',name:'강의',color:'#6b7280'},{id:'dev',name:'개발',color:'#8b5cf6'}]},
    {view:'control',label:'통제',activities:[{id:'rest',name:'휴식',color:'#3461e0',rest:true},{id:'youtube',name:'유튜브',color:'#c8393a'}]}];
  const idleData=prompt=>({mode:'idle',compact:false,pet:null,idleView:{groups,recent:[{view:'planner',id:'dev',name:'개발',color:'#8b5cf6'}],prompt,since:Date.now()-5*60000}});
  popup.webContents.send('timer:data',idleData(null));
  const idleState=await popup.webContents.executeJavaScript(`(async()=>{
    const wait=()=>new Promise(resolve=>setTimeout(resolve,80));await wait();
    const root=document.querySelector('#always'),buttons=()=>[...root.querySelectorAll('button')];
    const find=text=>buttons().find(button=>button.textContent===text)||(()=>{throw Error('No button '+text+' in '+buttons().map(b=>b.textContent).join('|'));})();
    const state={pause:root.querySelector('.pause')?.textContent,name:root.querySelector('.name')?.textContent,ago:root.querySelector('#idle-ago')?.textContent,
      quick:[...root.querySelectorAll('.quick .chip')].map(chip=>chip.textContent),timerHidden:getComputedStyle(document.querySelector('#time')).display};
    find('▶ 개발').click();await wait();
    find('다른 활동…').click();await wait();
    state.panel=document.body.dataset.panel;state.title=root.querySelector('.panel-title')?.textContent;
    state.chips=[...root.querySelectorAll('.group .chip')].map(chip=>chip.textContent);
    find('휴식').click();await wait();
    state.plan=root.querySelector('.panel-title')?.textContent;
    state.durs=[...root.querySelectorAll('.durs > *')].map(item=>item.tagName==='INPUT'?'입력':item.textContent+(item.getAttribute('aria-pressed')==='true'?'*':''));
    find('15분').click();await wait();find('강의').click();await wait();
    const action=root.querySelector('input.action');action.value='책상 정리';action.dispatchEvent(new Event('input'));
    find('휴식 시작').click();await wait();
    state.back=document.body.dataset.panel;
    return state;})()`);
  if(idleState.pause!=='❚❚'||idleState.name!=='멈춤'||idleState.ago!=='멈춘 지 5분'||JSON.stringify(idleState.quick)!=='["▶ 개발"]'||idleState.timerHidden!=='none'
    ||idleState.panel!=='true'||idleState.title!=='시작할 활동'||JSON.stringify(idleState.chips)!=='["강의","개발","휴식","유튜브"]'||idleState.plan!=='휴식 계획'||JSON.stringify(idleState.durs)!=='["제한 없음*","10분","15분","30분","입력"]'||idleState.back!=='false')
    throw Error('Idle popup mismatch: '+JSON.stringify(idleState));
  await new Promise(resolve=>setTimeout(resolve,100));
  const picked=always.find(command=>command.type==='pick'),rest=always.find(command=>command.type==='rest');
  const sizes=always.filter(command=>command.type==='size');
  if(JSON.stringify(picked)!==JSON.stringify({type:'pick',view:'planner',activityId:'dev'})
    ||JSON.stringify(rest)!==JSON.stringify({type:'rest',minutes:15,returnActivityId:'lecture',action:'책상 정리'})
    ||!sizes.some(command=>command.width===300&&command.height>150)||sizes.at(-1).width!==null)
    throw Error('Idle popup commands: '+JSON.stringify(always));

  // 최소화한 멈춤 팝업: 시작 버튼은 최근 활동을 바로 시작하지 않고 활동 고르는 칸을 연다.
  always.length=0;
  popup.webContents.send('timer:data',{...idleData(null),compact:true});
  const compactIdle=await popup.webContents.executeJavaScript(`(async()=>{
    const wait=()=>new Promise(resolve=>setTimeout(resolve,80));await wait();
    const root=document.querySelector('#always'),button=root.querySelector('.stop-btn');
    const state={text:button?.textContent};
    button.click();await wait();
    state.panel=document.body.dataset.panel;state.title=root.querySelector('.panel-title')?.textContent;
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));await wait();
    state.back=document.body.dataset.panel;
    return state;})()`);
  if(JSON.stringify(compactIdle)!==JSON.stringify({text:'▶ 시작',panel:'true',title:'시작할 활동',back:'false'})||always.some(command=>command.type==='pick')||!always.some(command=>command.type==='size'&&command.width===300))
    throw Error('Compact idle popup: '+JSON.stringify(compactIdle)+' '+JSON.stringify(always));

  // 팝업에서 정지하면(정지 요청) 다음 활동 칸이 펼쳐지고 휴식 시작이 포커스를 받는다. Esc는 종료.
  always.length=0;
  popup.webContents.send('timer:data',idleData({key:'stop-1',finished:{name:'개발',color:'#8b5cf6',seconds:490,activityId:'dev'},rest:{minutes:5}}));
  const promptState=await popup.webContents.executeJavaScript(`(async()=>{
    await new Promise(resolve=>setTimeout(resolve,80));const root=document.querySelector('#always');
    const state={title:root.querySelector('.panel-title')?.textContent,finished:root.querySelector('.finished')?.textContent,focused:document.activeElement?.textContent,
      actions:[...root.querySelectorAll('.actions button')].map(button=>button.textContent)};
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));await new Promise(resolve=>setTimeout(resolve,80));
    state.after=document.body.dataset.panel;return state;})()`);
  if(promptState.title!=='다음 활동'||promptState.finished!=='개발 08:10 기록'||promptState.focused!=='휴식 시작 (5분)'
    ||JSON.stringify(promptState.actions)!=='["종료","휴식 시작 (5분)"]'||promptState.after!=='false')
    throw Error('Stop prompt popup mismatch: '+JSON.stringify(promptState));
  await new Promise(resolve=>setTimeout(resolve,100));
  if(!always.some(command=>command.type==='end'))throw Error('Esc did not end the stop prompt: '+JSON.stringify(always));
  // 휴식 계획은 마지막으로 고른 시간을 고른 채로 연다(버튼에 없는 시간은 입력 칸에).
  const lastData=idleData(null);lastData.idleView.restMinutes=25;
  popup.webContents.send('timer:data',lastData);
  const lastState=await popup.webContents.executeJavaScript(`(async()=>{
    const wait=()=>new Promise(resolve=>setTimeout(resolve,80));await wait();
    const find=text=>[...document.querySelectorAll('#always button')].find(button=>button.textContent===text);
    find('다른 활동…').click();await wait();find('휴식').click();await wait();
    const input=document.querySelector('.durs input');
    return {pressed:[...document.querySelectorAll('.durs button[aria-pressed="true"]')].length,value:input.value,on:input.className};})()`);
  if(lastState.pressed!==0||lastState.value!=='25'||lastState.on!=='on')throw Error('Popup rest plan ignored the last time: '+JSON.stringify(lastState));

  // 남은 하루 계획: 멈춤 칸은 다음 한 개(체크하면 2초 뒤 다음 것), 다음 활동 칸은 2개와 접은 줄.
  const planItem=(key,slot,earlier=false,checked=false)=>({key,title:key,slot,earlier,checked,locked:false});
  const planData=(prompt,done=[],extra={})=>{const next=idleData(prompt);next.idleView.plans={slot:'오후',failed:false,
    items:[planItem('보고서','오후'),planItem('단어','오후'),planItem('전화','오후'),planItem('답장','오전',true)].map(item=>({...item,checked:done.includes(item.key)}))};return {...next,...extra};};
  const read=()=>popup.webContents.executeJavaScript(`({rows:[...document.querySelectorAll('.plans label')].map(row=>row.textContent+(row.querySelector('input').checked?'*':'')),
    title:document.querySelector('.plans h4')?.textContent,more:document.querySelector('.plans-more')?.textContent,done:document.querySelector('.plans-done')?.textContent,
    focused:document.activeElement?.dataset?.plan??null,overflow:document.body.scrollWidth>document.body.clientWidth})`);
  const until=async(check,label)=>{const deadline=Date.now()+5000;let state;while(!check(state=await read())){if(Date.now()>deadline)throw Error(label+': '+JSON.stringify(state));await new Promise(resolve=>setTimeout(resolve,20));}return state;};
  const onPopup=code=>popup.webContents.executeJavaScript(code);
  await onPopup("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
  always.length=0;
  popup.setContentSize(176,128);
  popup.webContents.send('timer:data',planData(null));
  const one=await until(state=>state.rows.length===1,'Idle popup did not show one plan');
  if(one.rows[0]!=='보고서'||one.title!=='다음 계획4개'||one.more||one.overflow)throw Error('Idle plan mismatch: '+JSON.stringify(one));
  await onPopup("document.querySelector('.plans input').click()");
  popup.webContents.send('timer:data',planData(null,['보고서']));
  await until(state=>state.rows[0]==='보고서*'&&state.title==='다음 계획3개','Checked idle plan did not stay for a moment');
  await until(state=>state.rows[0]==='단어','Idle popup did not move to the next plan');
  const planCommand=always.find(command=>command.type==='plan'),planSize=always.filter(command=>command.type==='size').at(-1);
  if(JSON.stringify(planCommand)!=='{"type":"plan","key":"보고서","checked":true}'||planSize.width!==null||!(planSize.height>128))throw Error('Idle plan commands: '+JSON.stringify(always));
  popup.webContents.send('timer:data',planData(null,['보고서','단어','전화']));
  await until(state=>state.rows[0]==='답장오전','Earlier plan did not follow');
  popup.webContents.send('timer:data',planData(null,['보고서','단어','전화','답장']));
  await until(state=>state.done==='✓ 오후까지 계획을 다 했어요','All-done text missing');
  const stopAgain={key:'stop-2',finished:null,rest:{minutes:5}};
  popup.webContents.send('timer:data',planData(stopAgain));
  await until(state=>state.rows.length===2&&state.more==='+1개 더 · 오전에 남은 일 1개','Stop prompt plans');
  await onPopup("document.querySelector('.plans input').focus();document.querySelector('.plans input').click()");
  const locked=planData(stopAgain,['보고서']);locked.idleView.plans.items[0].locked=true;
  popup.webContents.send('timer:data',locked);await until(state=>state.rows[0]==='보고서*','Checked plan left the stop prompt');
  popup.webContents.send('timer:data',planData(stopAgain,['보고서']));
  await until(state=>state.focused==='보고서'&&state.rows[0]==='보고서*','Checking a plan lost its keyboard focus');
  await onPopup("document.querySelector('.plans-more').click()");
  await until(state=>state.rows.length===4&&!state.more,'Popup plans did not unfold');
  return {...result,unlimitedPopup:true,popupPlans:true,popupCompact:true,overtimePopup:true,idlePopup:true,stopPromptPopup:true};
});
