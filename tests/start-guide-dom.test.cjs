// 처음 설치 안내: 시작 체크리스트 카드, 다음 할 버튼 말풍선(테두리는 필요한 곳에만), 기능 소개 카드, 계정별 진행 저장.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/start-guide.html',
  timeout:60000,
  window:{width:1100,height:900,offscreen:true},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message='UI timed out')=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const tick=()=>new Promise(resolve=>setTimeout(resolve,400));
    const items=()=>[...document.querySelectorAll('.start-list li')].map(li=>(li.classList.contains('is-done')?'x':li.classList.contains('is-current')?'>':'-')+li.querySelector('b').textContent).join();
    const bubbles=()=>[...document.querySelectorAll('.coach-bubble')].map(b=>b.textContent);
    const outlined=()=>[...document.querySelectorAll('[data-coach]')].map(el=>el.textContent.trim()||el.className);
    await wait(()=>document.querySelector('.start-list'),'Checklist did not render');
    window.addEventListener('planer:guide-stop-timer',()=>{window.stopSignals+=1;});

    // 1단계: 활동 추가. 버튼에 테두리와 말풍선
    assert(items()==='>활동 추가,-첫 기록 남기기,-하루 목표 시간 설정','Initial steps: '+items());
    assert(document.querySelector('.start-list header strong').textContent.includes('0/3'),'Progress should start at 0/3');
    await wait(()=>bubbles().join()==='이름을 적고 눌러요','Bubble 1: '+bubbles());
    assert(outlined().join()==='+ 추가','Only the add button is outlined: '+outlined());

    // 2단계: 활동 칩(테두리+오른쪽 말풍선)과 시간표 칸(말풍선만, 테두리 없음). 시간표가 화면 밖이면 말풍선도 없다
    window.setCounts({activityCount:1,blockCount:0,goalCount:0});
    await wait(()=>items().startsWith('x활동 추가,>첫 기록 남기기'),'Steps after activity: '+items());
    await wait(()=>bubbles().join()==='이름을 눌러 타이머 시작','Bubble 2 before scrolling: '+bubbles());
    assert(outlined().join()==='강의','Only the chip is outlined: '+outlined());
    assert(document.querySelector('.coach-bubble.is-right'),'Chip bubble sits to the right');
    window.scrollTo(0,document.body.scrollHeight);
    await wait(()=>bubbles().length===2,'Both bubbles once the schedule is on screen: '+bubbles());
    assert(bubbles().includes('또는 시간표 칸을 눌러 기록'),'Schedule bubble: '+bubbles());
    assert(!document.querySelector('[data-schedule-minute][data-coach]'),'The schedule cell has no outline');
    assert(document.querySelector('.start-list li.is-current button').textContent==='시간표로 이동','Record step has a schedule shortcut');
    document.querySelector('.start-list li.is-current button').click();
    await wait(()=>document.querySelector('#log').textContent==='record','Shortcut did not run');

    // 타이머를 켜면 그 순간 완료로 치고, 잠시 뒤 정지 신호를 한 번만 보낸다(연습이라 기록하지 않고 멈춘다)
    assert(window.stopSignals===0,'No stop signal before the timer starts');
    window.setRunning(Date.now());
    await wait(()=>JSON.parse(document.querySelector('#state').textContent).timerDone===true,'Starting the timer should finish the practice step');
    await wait(()=>window.stopSignals===1,'Stop signal after the practice timer started');
    await new Promise(resolve=>setTimeout(resolve,1800));
    assert(window.stopSignals===1,'Stop signal should be sent once: '+window.stopSignals);
    await wait(()=>items().includes('x첫 기록 남기기')&&document.querySelector('.start-list li.is-done:nth-child(2) p').textContent.includes('연습이라 타이머는 바로 정지'),'Timer practice text: '+items());
    await wait(()=>bubbles().join()==='눌러서 하루 목표 설정','Bubble 3: '+bubbles());
    window.setView('goal-dialog');
    await wait(()=>bubbles().join()==='목표를 저장해요','Bubble in goal dialog: '+bubbles());

    // 목표를 정하면 모두 완료. 말풍선이 사라지고 카드는 닫을 수 있다
    window.setCounts({activityCount:1,blockCount:1,goalCount:1});
    await wait(()=>document.querySelector('.start-finish'),'Finish message');
    await wait(()=>bubbles().length===0&&outlined().length===0,'Bubbles should clear: '+bubbles());
    document.querySelector('.start-finish button').click();
    await wait(()=>!document.querySelector('.start-list'),'Checklist did not close');
    assert(JSON.parse(document.querySelector('#state').textContent).startClosed===true,'Closed state should be saved');
    assert(JSON.parse(localStorage.getItem('planer:guide:guide-user')).startClosed===true,'Saved per account');

    // 기능 소개 카드: 켠 화면을 한 번 소개하고 바로 가 보기
    window.showIntro({habits:true,arrival:true});
    await wait(()=>document.querySelector('.feature-intro'),'Intro card');
    const text=document.querySelector('.feature-intro').textContent;
    assert(text.includes('습관·아침 도착, 이렇게 써요')&&text.includes('Tab 키로 습관 ↔ 아침 도착'),'Grouped intro: '+text);
    document.querySelector('.feature-intro .is-primary').click();
    await wait(()=>document.querySelector('#log').textContent==='go:habits','Go button');
    [...document.querySelectorAll('.feature-intro button')].find(button=>button.textContent==='알겠어요').click();
    await wait(()=>!document.querySelector('.feature-intro'),'Intro did not close');
    return 'ok';
  })()`);
  if(result!=='ok')throw Error(result);
  return 'start guide DOM test passed';
});
