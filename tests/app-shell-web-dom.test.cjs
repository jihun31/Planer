// 진짜 App.jsx의 휴대폰 웹앱 껍데기: 홈·전체 서비스·서비스 화면 이동과 계정 전환 때의 초기화.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/app-shell.html',
  stubs:{'/features/auth/useAuth':'tests/fixtures/app-shell-auth-stub.mjs','/firebase/config':'tests/fixtures/app-shell-firebase-stub.mjs','/lib/platform':'tests/fixtures/app-shell-web-platform-stub.mjs'},
  timeout:60000,
  window:{width:390,height:844,offscreen:true},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const wait=async(predicate,message)=>{const start=performance.now();while(!predicate()){if(performance.now()-start>10000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
    const tick=()=>new Promise(resolve=>setTimeout(resolve,150));
    const noCrash=()=>assert(!document.body.innerText.includes('문제가 발생했습니다'),'ErrorBoundary crash: '+document.body.innerText.slice(0,200));
    const user=(uid,name)=>({uid,displayName:name,metadata:{creationTime:'2026-01-01T00:00:00Z'}});
    const nav=label=>[...document.querySelectorAll('.m-nav button')].find(button=>button.textContent.includes(label));
    const heading=()=>document.querySelector('.m-heading h2')?.textContent;

    await wait(()=>globalThis.setAppAuth,'auth stub missing');
    setAppAuth(null);
    await wait(()=>document.querySelector('.landing-card'),'Landing did not render');
    noCrash();

    // 로그인 직후: 휴대폰 머리줄·아래 메뉴·홈이 보이고 PC 탭 줄은 없다.
    setAppAuth(user('alice','앨리스'));
    await wait(()=>document.querySelector('.m-home'),'Mobile home did not render');
    assert(document.querySelector('.m-header')&&document.querySelector('.m-nav'),'Mobile header and menu are missing');
    assert(!document.querySelector('.tab-nav'),'PC tab bar must not show in the web app');
    assert(nav('홈').getAttribute('aria-current')==='page','Home menu is not current');
    noCrash();

    // 전체 서비스에서 서비스를 열면 그 화면이 보이고, 하위 화면은 위쪽 버튼으로 바꾼다.
    nav('전체 서비스').click();
    await wait(()=>document.querySelector('.m-services'),'All services did not open');
    document.querySelector('.m-tile[data-service=time]').click();
    await wait(()=>heading()==='기록','Service heading did not show');
    assert(!document.querySelector('.m-services'),'Services list must close when a service opens');
    const segment=name=>[...document.querySelectorAll('.m-segment button')].find(button=>button.textContent.includes(name));
    assert(segment('기록').getAttribute('aria-pressed')==='true','First sub-view is not selected');
    segment('통제').click();
    await wait(()=>segment('통제').getAttribute('aria-pressed')==='true','Sub-view did not change');
    noCrash();

    // 뒤로 가면 서비스 목록, 홈 메뉴를 누르면 홈이다.
    [...document.querySelectorAll('.m-heading button')].find(button=>button.textContent==='뒤로').click();
    await wait(()=>document.querySelector('.m-services')&&!heading()?.includes('기록'),'Back did not return to the services list');
    nav('홈').click();
    await wait(()=>document.querySelector('.m-home'),'Home did not return');

    // 서비스를 연 채 계정을 바꾸면 홈으로 돌아온다.
    nav('전체 서비스').click();
    await wait(()=>document.querySelector('.m-tile[data-service=time]'),'All services did not open again');
    document.querySelector('.m-tile[data-service=time]').click();
    await wait(()=>heading()==='기록','Service did not open before the switch');
    setAppAuth(user('bob','밥'));
    await wait(()=>document.querySelector('.m-home'),'Account switch did not return to the home');
    await tick();noCrash();
    assert(!heading()||heading()==='홈','Service heading stayed after the account switch: '+heading());
    return 'ok';
  })()`);
  if(result!=='ok')throw Error(result);
  return 'app shell web DOM test passed';
});
