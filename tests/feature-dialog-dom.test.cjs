// 새 계정은 ⚔️ 할 일(목표) · 🕐 기록으로 시작하고, ＋ 기능 추가 창에서 기능과 하위 화면을 켜고 끄고 탭 순서를 바꾼다.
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
    assert(views()==='season,planner'&&tabLabels().join()==='⚔️ 할 일,🕐 기록','A new account should start with 목표 and 기록: '+views()+' / '+tabLabels().join());

    document.querySelector('.tab-add').click();
    await wait(()=>document.querySelector('dialog.feature-dialog[open]'),'Feature dialog did not open');
    const dialog=document.querySelector('dialog.feature-dialog');
    const rows=()=>[...dialog.querySelectorAll('.feature-row')];
    const row=name=>rows().find(item=>item.querySelector('strong').textContent===name);
    const option=(name,label)=>[...row(name).querySelectorAll('.feature-option')].find(item=>item.textContent===label).querySelector('input');
    const toggle=async input=>{input.click();await tick();};
    assert(rows().map(item=>item.querySelector('strong').textContent).join()==='⚔️ 할 일,🕐 기록,🔁 습관,📝 메모,🎈 여가,👥 친구','Feature list: '+dialog.textContent);
    assert(rows().every(item=>item.querySelector('small').textContent.length>5),'Every feature needs a one-line description');
    assert(row('🕐 기록').textContent.includes('항상 켜짐')&&!row('🕐 기록').querySelector('[role=switch]'),'기록 cannot be turned off');
    assert(!option('🕐 기록','통제').checked&&!option('🕐 기록','통제').disabled,'통제 should be off but available');
    assert(row('⚔️ 할 일').querySelector('[role=switch]').checked,'할 일 should be on by default via 목표');
    assert(!row('📝 메모').querySelector('.feature-options'),'메모 has no sub options');

    // 할 일 하위 화면, 통제, 친구 켜기
    await toggle(option('⚔️ 할 일','할 일'));
    await toggle(option('🕐 기록','통제'));
    await toggle(row('👥 친구').querySelector('[role=switch]'));
    assert(views()==='season,today,planner,control,groups','Sub views: '+views());

    // 기능을 끄면 그 안의 화면이 모두 꺼진다.
    await toggle(row('⚔️ 할 일').querySelector('[role=switch]'));
    assert(views()==='planner,control,groups','Turning 할 일 off: '+views());
    const saved=JSON.parse(localStorage.getItem('planer:tab-visibility:new-user'));
    assert(saved.season===false&&saved.today===false&&saved.control===true,'Saved after off: '+JSON.stringify(saved));

    // 왼쪽 손잡이를 끌어 놓으면 창의 목록과 탭 줄이 함께 바뀐다.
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
    assert(row('👥 친구').classList.contains('dragging')&&names()==='⚔️ 할 일,🕐 기록,👥 친구,🔁 습관,📝 메모,🎈 여가','Drag preview: '+names());
    pointer(window,'pointerup',0);await tick();
    assert(!dialog.querySelector('.dragging')&&names()==='⚔️ 할 일,🕐 기록,👥 친구,🔁 습관,📝 메모,🎈 여가','Dropped order: '+names());
    assert(!reset.disabled,'Reset should be available after moving');
    await toggle(reset);
    assert(names()==='⚔️ 할 일,🕐 기록,🔁 습관,📝 메모,🎈 여가,👥 친구'&&reset.disabled,'Reset order: '+names());

    // 여가: 매체·작품·음악 토글
    await toggle(row('🎈 여가').querySelector('[role=switch]'));
    assert(views()==='planner,control,media,works,music,groups','Turning on 여가: '+views());
    await toggle(option('🎈 여가','매체'));await toggle(option('🎈 여가','작품'));
    assert(views()==='planner,control,music,groups'&&row('🎈 여가').querySelector('[role=switch]').checked,'Only 음악 left: '+views());
    await toggle(option('🎈 여가','음악'));
    assert(views()==='planner,control,groups'&&!row('🎈 여가').querySelector('[role=switch]').checked,'All leisure views off: '+views());

    dialog.querySelector('.help-dialog-close').click();
    await wait(()=>!document.querySelector('dialog.feature-dialog'),'Dialog did not close');
    return 'ok';
  })()`);
  if(result!=='ok')throw Error(result);
  return 'feature dialog DOM test passed';
});
