// 진짜 App.jsx의 PC 앱 껍데기: 미로그인 시작, 로그인 직후, Tab 키 하위 화면 전환, 계정 전환.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/app-shell.html',
  stubs:{'/features/auth/useAuth':'tests/fixtures/app-shell-auth-stub.mjs','/firebase/config':'tests/fixtures/app-shell-firebase-stub.mjs'},
  timeout:60000,
  window:{width:1200,height:800,offscreen:true},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>10000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const tick=()=>new Promise(resolve=>setTimeout(resolve,150));
    const noCrash=()=>assert(!document.body.innerText.includes('문제가 발생했습니다'),'ErrorBoundary crash: '+document.body.innerText.slice(0,200));
    const mounted=()=>[...document.querySelectorAll('.main > div')].filter(item=>item.children.length).length;
    const shown=()=>[...document.querySelectorAll('.main > div')].filter(item=>!item.hidden&&item.children.length).length;
    const user=(uid,name)=>({uid,displayName:name,metadata:{creationTime:'2026-01-01T00:00:00Z'}});

    // 확인하는 동안 로그인 상태를 기다리는 화면이 먼저 보이고, 미로그인이면 시작 화면이 나온다.
    await wait(()=>globalThis.setAppAuth,'auth stub missing');
    assert(document.querySelector('.splash'),'Splash is missing while auth loads');
    setAppAuth(null);
    await wait(()=>document.querySelector('.landing-card'),'Landing did not render');
    assert(document.body.innerText.includes('Google로 시작하기'),'Login button is missing');
    assert(!document.querySelector('.tab-nav'),'Tabs must not show while signed out');
    noCrash();

    // 로그인 직후: 머리줄, 탭 줄, 첫 화면 하나만 붙는다.
    setAppAuth(user('alice','앨리스'));
    await wait(()=>document.querySelector('.tab-nav .tab-btn'),'Tabs did not render');
    await tick();noCrash();
    assert(document.querySelector('.header .user-name').textContent==='앨리스','Header user name');
    const tabs=()=>[...document.querySelectorAll('.tab-nav .tab-btn:not(.tab-add)')].map(button=>button.textContent);
    assert(tabs().length>=3&&tabs()[0].includes('할 일')&&tabs().some(label=>label.includes('기록')),'Tabs: '+tabs());
    assert(document.querySelector('.tab-nav .tab-add'),'Add-feature tab is missing');
    assert(mounted()===1&&shown()===1,'Only the first view should be attached: '+mounted());

    // 머리줄의 도움말과 탭 줄의 기능 추가는 각각 창을 연다. 닫으면 창이 사라진다.
    document.querySelector('.header-help').click();
    await wait(()=>document.querySelector('dialog.help-dialog[open]'),'Help dialog did not open');
    document.querySelector('dialog.help-dialog .help-dialog-close').click();
    await wait(()=>!document.querySelector('dialog.help-dialog'),'Help dialog did not close');
    document.querySelector('.tab-nav .tab-add').click();
    await wait(()=>document.querySelector('dialog.feature-dialog[open]'),'Feature dialog did not open');
    document.querySelector('dialog.feature-dialog .help-dialog-close').click();
    await wait(()=>!document.querySelector('dialog.feature-dialog'),'Feature dialog did not close');

    // 다른 탭을 누르면 그 화면이 붙고, 먼저 본 화면은 숨긴 채 남는다.
    const record=[...document.querySelectorAll('.tab-nav .tab-btn')].find(button=>button.textContent.includes('기록'));
    record.click();await wait(()=>mounted()===2,'Record view was not attached');
    assert(shown()===1,'Exactly one view must be visible');
    noCrash();

    // Tab / Shift+Tab은 하위 화면이 있는 탭 안에서만 화면을 바꾼다.
    const today=[...document.querySelectorAll('.tab-nav .tab-btn')].find(button=>button.textContent.includes('할 일'));
    today.click();await tick();
    const current=()=>document.querySelector('.subtab-btn[aria-pressed=true]')?.dataset.view;
    assert(current()==='season','Sub-view before Tab: '+current());
    const press=shiftKey=>{document.body.focus();document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey,bubbles:true,cancelable:true}));};
    press(false);await wait(()=>current()==='today','Tab did not step to the next sub-view: '+current());
    press(true);await wait(()=>current()==='season','Shift+Tab did not step back: '+current());

    // 계정을 바꾸면 이전 계정에서 연 화면·선택이 초기화되고 새 계정의 첫 화면부터 시작한다.
    setAppAuth(user('bob','밥'));
    await wait(()=>document.querySelector('.header .user-name')?.textContent==='밥','Account switch did not update the header');
    await tick();noCrash();
    assert(mounted()===1&&shown()===1,'Switching account must reset opened views: '+mounted());
    assert(document.querySelector('.subtab-btn[aria-pressed=true]')?.dataset.view==='season','Switching account must return to the first view');

    // 로그아웃하면 다시 시작 화면이다.
    setAppAuth(null);
    await wait(()=>document.querySelector('.landing-card'),'Landing did not return after sign-out');
    noCrash();

    // 새 계정(처음 설치 안내가 켜지는 계정)도 첫 화면 하나로 시작한다. 새 계정은 기록만 켠 채로 시작한다.
    setAppAuth({uid:'carol',displayName:'캐롤',metadata:{creationTime:new Date().toISOString()}});
    await wait(()=>document.querySelector('.tab-nav .tab-btn'),'New account tabs did not render');
    await tick();noCrash();
    assert(mounted()===1&&shown()===1,'New account must start with one view: '+mounted());
    assert(!document.querySelector('.subtab-nav')||document.querySelector('.subtab-btn[aria-pressed=true]'),'New account sub-view state');
    return 'ok';
  })()`);
  if(result!=='ok')throw Error(result);
  return 'app shell DOM test passed';
});
