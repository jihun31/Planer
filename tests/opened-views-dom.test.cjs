// 앱을 처음 켜면 첫 화면이 바로 그려져야 한다(빈 화면 버그). 계정을 바꾸면 이전 계정에서 연 화면은 닫는다.
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{
  fixture:'tests/fixtures/opened-views.html',
  timeout:60000,
  window:{width:800,height:600,offscreen:true},
},async({win})=>{
  const result=await win.webContents.executeJavaScript(`(async()=>{
    const assert=(condition,message)=>{if(!condition)throw Error(message);};
    const tick=()=>new Promise(resolve=>setTimeout(resolve,80));
    const shown=()=>[...document.querySelectorAll('section')].filter(item=>item.textContent).map(item=>item.id).join();
    await tick();
    assert(shown()==='today','First screen is blank: '+JSON.stringify(shown()));
    harness.selectView('notes');await tick();
    assert(shown()==='today,notes','Opened screens should stay mounted: '+shown());
    harness.setUid('bob');await tick();
    assert(shown()==='today','Switching account should close the old screens: '+shown());
    return 'ok';
  })()`);
  if(result!=='ok')throw Error(result);
  return 'opened views DOM test passed';
});
