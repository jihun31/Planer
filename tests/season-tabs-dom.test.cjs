// 시즌 보드를 탭 두 개로 열었을 때: 실제 브라우저의 Web Locks와 localStorage로, 적어 둔 작업을 한 탭만 한 번씩 보내는지 확인한다.
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {runDomTest}=require('./helpers/dom-harness.cjs');

runDomTest(__filename,{fixture:'tests/fixtures/season-tabs.html',stubs:{'/seasonService':'tests/fixtures/season-tabs-service-stub.mjs'},timeout:60000,load:false},async({BrowserWindow,url})=>{
  const assert=require('node:assert/strict');
  const {session}=require('electron');
  const {normalizeSeasonBoard}=await import(pathToFileURL(path.resolve(__dirname,'../src/features/season/seasonModel.mjs')));
  const server={board:null,stamp:0,active:0,overlaps:0,writes:0};
  await session.defaultSession.protocol.handle('http',async request=>{
    const target=new URL(request.url);
    if(target.hostname!=='season.test')return session.defaultSession.fetch(request,{bypassCustomProtocolHandlers:true});
    const {board}=await request.json();
    if(target.pathname==='/begin'){if(server.active++)server.overlaps++;}
    else{server.active--;if(board){server.board=board;server.stamp++;server.writes++;}}
    return Response.json(target.pathname==='/begin'?server.board:{stamp:String(server.stamp).padStart(6,'0')},{headers:{'access-control-allow-origin':'*'}});
  });
  const openTab=async()=>{
    const win=new BrowserWindow({show:false,webPreferences:{contextIsolation:false,sandbox:true,backgroundThrottling:false}});
    await win.loadURL(url);
    const run=code=>win.webContents.executeJavaScript(`(async()=>{${code}})()`);
    await run(`while(!globalThis.loaded)await new Promise(resolve=>setTimeout(resolve,20));`);
    return {run,pid:win.webContents.getOSProcessId()};
  };
  const [a,b]=[await openTab(),await openTab()];
  assert.equal(await a.run('return typeof navigator.locks.request'),'function');
  console.log('두 탭의 프로세스:',a.pid===b.pid?'같음':'다름');

  const rounds=40;
  for(let round=0;round<rounds;round++){
    Object.assign(server,{writes:0,board:normalizeSeasonBoard({
      season:{number:1,title:'겨울'},stats:[{id:'st',name:'공부',kind:'multi',rankIdx:1,xp:0,seasonXp:0}],
      activeQuests:[{id:'q1',title:'강의',statId:'st',subquests:[{id:'s1',title:'1강',done:false}]}],
    })});
    server.stamp++;
    const connect=tab=>tab.run(`tab.receive(${JSON.stringify(server.board)},{stamp:'${String(server.stamp).padStart(6,'0')}',connected:true})`);
    // a가 끊긴 채 체크→해제하는 사이 b가 열린다. 짝수 번은 체크만, 홀수 번은 둘 다 읽은 상태다.
    await a.run('openTab();await check(true);');
    if(round%2)await a.run('await check(false);');
    await b.run('for(let i=0;i<100&&!kept();i++)await new Promise(resolve=>setTimeout(resolve,5));openTab();');
    if(!(round%2))await a.run('await check(false);');
    await Promise.all(round%3?[connect(a),connect(b)]:[connect(b),connect(a)]);
    for(const tab of [a,b])await tab.run(`for(let i=0;i<200&&kept();i++)await new Promise(resolve=>setTimeout(resolve,10));await navigator.locks.request('planer-season-edit:alice:',()=>{});`);
    const {subquests:[{done}]}=server.board.activeQuests[0],{xp}=server.board.stats[0];
    assert.deepEqual({done,xp,writes:server.writes,kept:await a.run('return kept()'),problems:[await a.run('return problem'),await b.run('return problem')]},
      {done:false,xp:5,writes:2,kept:0,problems:[null,null]},`${round}번째`);
  }
  assert.equal(server.overlaps,0,'두 탭이 겹쳐 보냈다');
  return {rounds,overlaps:server.overlaps};
});
