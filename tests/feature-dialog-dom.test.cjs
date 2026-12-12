// 새 계정은 기록 탭 하나(기록·학습 기록 화면)로 시작하고, ＋ 기능 추가 창에서 기능과 하위 화면을 켜고 끄고 탭 순서를 바꾼다.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/feature-dialog.html',
  timeout:60000,
  window:{width:1100,height:900,offscreen:true},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message='UI timed out')=>{const start=performance.now();while(!predicate()){if(performance.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const tick=()=>new Promise(resolve=>setTimeout(resolve,60));
    const views=()=>document.querySelector('#views').textContent;
    const tabLabels=()=>[...document.querySelectorAll('.tab-nav .tab-btn:not(.tab-add)')].map(button=>button.textContent);
    await wait(()=>document.querySelector('.tab-add'),'Tab bar did not render');
    assert(views()==='planner,learning'&&tabLabels().join()==='🕐 기록','A new account should start with 기록 and 학습 기록: '+views());

    document.querySelector('.tab-add').click();
    await wait(()=>document.querySelector('dialog.feature-dialog[open]'),'Feature dialog did not open');
    const dialog=document.querySelector('dialog.feature-dialog');
    const rows=()=>[...dialog.querySelectorAll('.feature-row')];
    const row=name=>rows().find(item=>item.querySelector('strong').textContent===name);
    const option=(name,label)=>[...row(name).querySelectorAll('.feature-option')].find(item=>item.textContent===label).querySelector('input');
    const toggle=async input=>{input.click();await tick();};
    assert(rows().map(item=>item.querySelector('strong').textContent).join()==='🕐 기록,📋 할 일,🔁 습관,📝 메모,🎈 여가,👥 친구','Feature list: '+dialog.textContent);
    assert(rows().every(item=>item.querySelector('small').textContent.length>5),'Every feature needs a one-line description');
    assert(row('🕐 기록').textContent.includes('항상 켜짐')&&!row('🕐 기록').querySelector('[role=switch]'),'기록 cannot be turned off');
    assert(!option('🕐 기록','통제').checked&&!option('🕐 기록','통제').disabled,'통제 should be off but available');
    assert(option('🕐 기록','학습 기록').checked,'학습 기록 should be on by default');
    assert(!row('📋 할 일').querySelector('[role=switch]').checked&&option('📋 할 일','캘린더').disabled,'할 일 options wait for the feature');
    assert([...row('📋 할 일').querySelectorAll('.feature-option')].map(item=>item.textContent).join()==='캘린더','할 일 should offer 캘린더 only');
    assert(!row('📝 메모').querySelector('.feature-options'),'메모 has no sub options');

    // 할 일을 켜면 탭이 생기고 하위 칸(캘린더)을 고를 수 있다.
    await toggle(row('📋 할 일').querySelector('[role=switch]'));
    assert(views()==='planner,learning,today'&&tabLabels().join()==='🕐 기록,📋 할 일','Turning on 할 일: '+views());
    assert(!option('📋 할 일','캘린더').disabled&&!option('📋 할 일','캘린더').checked,'캘린더 should be selectable');
    await toggle(option('📋 할 일','캘린더'));
    await toggle(option('🕐 기록','통제'));
    await toggle(row('👥 친구').querySelector('[role=switch]'));
    assert(views()==='planner,control,learning,today,calendar,groups','Sub views: '+views());
    let saved=JSON.parse(localStorage.getItem('planer:tab-visibility:new-user'));
    assert(saved.calendar===true&&saved.checkin===false&&saved.learning===true,'Saved: '+JSON.stringify(saved));

    // 기능을 끄면 그 안의 화면이 모두 꺼진다.
    await toggle(row('📋 할 일').querySelector('[role=switch]'));
    assert(views()==='planner,control,learning,groups','Turning 할 일 off: '+views());
    saved=JSON.parse(localStorage.getItem('planer:tab-visibility:new-user'));
    assert(saved.today===false&&saved.calendar===false&&saved.control===true,'Saved after off: '+JSON.stringify(saved));

    // 왼쪽 손잡이를 끌어 놓으면 창의 목록과 탭 줄이 함께 바뀐다. 놓기 전에는 저장하지 않는다.
    const names=()=>rows().map(item=>item.querySelector('strong').textContent).join();
    const reset=dialog.querySelector('.feature-order-reset');
    const handle=name=>row(name).querySelector('.feature-handle');
    const pointer=(target,type,y)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,clientX:40,clientY:y}));
    const drag=async(name,targetName,below)=>{
      const from=handle(name).getBoundingClientRect(),box=row(targetName).getBoundingClientRect();
      pointer(handle(name),'pointerdown',from.top+5);await tick();
      pointer(window,'pointermove',below?box.bottom-4:box.top+4);await tick();
    };
    assert(reset.disabled,'Default order: nothing to reset');
    await drag('👥 친구','🔁 습관',false);
    assert(row('👥 친구').classList.contains('dragging')&&names()==='🕐 기록,📋 할 일,👥 친구,🔁 습관,📝 메모,🎈 여가','Drag preview: '+names());
    assert(localStorage.getItem('planer:tab-order:new-user')===null,'Order saved before dropping');
    pointer(window,'pointerup',0);await tick();
    assert(!dialog.querySelector('.dragging')&&names()==='🕐 기록,📋 할 일,👥 친구,🔁 습관,📝 메모,🎈 여가','Dropped order: '+names());
    assert(document.querySelector('dialog.feature-dialog[open]'),'Dropping closed the dialog');
    await drag('🕐 기록','👥 친구',true);pointer(window,'pointerup',0);await tick();
    assert(names()==='📋 할 일,👥 친구,🕐 기록,🔁 습관,📝 메모,🎈 여가','Dragged down: '+names());
    assert(tabLabels().join()==='👥 친구,🕐 기록','Tab bar order: '+tabLabels());
    // 키보드: 손잡이에서 ↑↓
    handle('🕐 기록').focus();handle('🕐 기록').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true}));await tick();
    assert(names()==='📋 할 일,🕐 기록,👥 친구,🔁 습관,📝 메모,🎈 여가','Keyboard move: '+names());
    assert(!reset.disabled,'Reset should be available after moving');
    await toggle(reset);
    assert(names()==='🕐 기록,📋 할 일,🔁 습관,📝 메모,🎈 여가,👥 친구'&&reset.disabled,'Reset order: '+names());

    // 여가: 매체·작품·음악을 모두 따로 켜고 끈다. 스위치를 켜면 셋 다 켜지고, 하나만 남겨도 여가 탭이 보인다.
    const leisure=()=>[...row('🎈 여가').querySelectorAll('.feature-option')].map(item=>item.textContent).join();
    assert(leisure()==='매체,작품,음악'&&option('🎈 여가','매체').disabled,'여가 options: '+leisure());
    await toggle(row('🎈 여가').querySelector('[role=switch]'));
    assert(views()==='planner,control,learning,media,works,music,groups','Turning on 여가: '+views());
    await toggle(option('🎈 여가','매체'));await toggle(option('🎈 여가','작품'));
    assert(views()==='planner,control,learning,music,groups'&&row('🎈 여가').querySelector('[role=switch]').checked,'Only 음악 left: '+views());
    await toggle(option('🎈 여가','음악'));
    assert(views()==='planner,control,learning,groups'&&!row('🎈 여가').querySelector('[role=switch]').checked,'All leisure views off: '+views());

    dialog.querySelector('.help-dialog-close').click();
    await wait(()=>!document.querySelector('dialog.feature-dialog'),'Dialog did not close');
    return 'ok';
  })()`);
  if(result!=='ok')throw Error(result);
  return 'feature dialog DOM test passed';
});
