const fs=require('node:fs'),path=require('node:path');
// 메모 탭 › 매체: 시간·상태로 거르면 맨 위 매체가 보이고 링크로 간다. 링크 넣기, 추가·수정·삭제(대화 상자), 순서 변경(↑↓·끌기).
// PLANER_MEDIA_SHOT=폴더 를 주면 휴대폰 폭·PC 폭 화면을 PNG로 남긴다.
if(!process.versions.electron){
  (async()=>{
    const {createServer}=await import('vite'),{default:react}=await import('@vitejs/plugin-react');
    const root=path.resolve(__dirname,'..'),temporary=path.join(root,'.tmp');fs.mkdirSync(temporary,{recursive:true});
    const profile=fs.mkdtempSync(path.join(temporary,'media-'));
    const server=await createServer({configFile:false,root,cacheDir:path.join(profile,'vite-cache'),plugins:[react()],
      optimizeDeps:{entries:['tests/fixtures/media-tab.html']},server:{host:'127.0.0.1',port:0,watch:{ignored:['**/.tmp/**','**/local-data/**']}},clearScreen:false});
    try{
      await server.listen();const env={...process.env,PLANER_MEDIA_PROFILE:profile,PLANER_MEDIA_URL:`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/media-tab.html`};delete env.ELECTRON_RUN_AS_NODE;
      const child=require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:'inherit'}),timeout=setTimeout(()=>child.kill(),60000);
      process.exitCode=await new Promise((resolve,reject)=>{child.once('exit',code=>resolve(code??1));child.once('error',reject);});clearTimeout(timeout);
    }finally{await server.close();if(path.dirname(profile)===temporary&&path.basename(profile).startsWith('media-'))fs.rmSync(profile,{recursive:true,force:true});}
  })().catch(error=>{console.error(error);process.exitCode=1;});
}else{
  const {app,BrowserWindow}=require('electron');app.setPath('userData',process.env.PLANER_MEDIA_PROFILE);app.disableHardwareAcceleration();
  app.whenReady().then(async()=>{
    const win=new BrowserWindow({show:false,width:390,height:844,webPreferences:{contextIsolation:true,sandbox:true,backgroundThrottling:false}});
    const shot=async name=>{
      if(!process.env.PLANER_MEDIA_SHOT)return;
      win.showInactive();await new Promise(resolve=>setTimeout(resolve,600));
      fs.writeFileSync(path.join(process.env.PLANER_MEDIA_SHOT,name),(await win.webContents.capturePage()).toPNG());
    };
    try{
      const load=async query=>{
        await win.loadURL(process.env.PLANER_MEDIA_URL+query);
        await win.webContents.executeJavaScript(`new Promise(resolve=>{const wait=()=>document.querySelector('.media-list,.media-empty')?resolve():setTimeout(wait,20);wait();})`);
      };
      await load('?phone');
      const step=code=>win.webContents.executeJavaScript(`(async()=>{
        const assert=(condition,message)=>{if(!condition)throw Error(message);};
        const wait=async(predicate,message)=>{const start=Date.now();while(!predicate()){if(Date.now()-start>5000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
        const button=(text,root=document)=>[...root.querySelectorAll('button')].find(item=>item.textContent.trim()===text);
        const chip=(group,text)=>button(text,document.querySelector('.media-filters [aria-label="'+group+'"]'));
        const topName=()=>document.querySelector('.media-row-top .media-row-name')?.textContent;
        const names=()=>[...document.querySelectorAll('.media-list .media-row-name')].map(item=>item.textContent);
        const dialog=()=>document.querySelector('dialog.media-dialog[open]');
        const input=name=>dialog().querySelector('input[name="'+name+'"]');
        const setValue=(el,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));};
        const lastWrite=()=>JSON.stringify(writes.at(-1));
        ${code}
      })()`);

      // 거르기 전: 내가 정한 순서의 맨 위가 '지금은 이것', 열기는 새 창으로
      await step(`
        assert(topName()==='Valley 가치투자 강의','Top should be the first item: '+topName());
        const open=document.querySelector('.media-row-top .media-open-top');
        assert(open.href==='https://valley.example.com/course'&&open.target==='_blank'&&open.rel.includes('noopener'),'Top link must open in a new window');
        assert(document.querySelectorAll('.media-open-top').length===1,'Only the top media is emphasized');
        assert(document.documentElement.scrollWidth<=window.innerWidth,'Phone width must not scroll sideways: '+document.documentElement.scrollWidth);
        chip('시간','짧음').click();
        await wait(()=>topName()==='유튜브 시장 브리핑 채널','Short filter should put the YouTube channel on top: '+topName());
        assert(JSON.stringify(names())==='["유튜브 시장 브리핑 채널","X 펀드매니저 계정"]','Short items: '+JSON.stringify(names()));
        assert(document.querySelector('[role="status"]').textContent.includes('4개 중 2개'),'Summary shows the match count');
        chip('상태','휴식').click();
        await wait(()=>topName()==='X 펀드매니저 계정','Short + rest should show the X account');
        chip('상태','집중').click();
        await wait(()=>document.querySelector('.media-empty')?.textContent.includes('맞는 매체가 없어요'),'Empty match message missing');
        button('조건 풀기').click();
        await wait(()=>topName()==='Valley 가치투자 강의','조건 풀기 should reset both filters');
        chip('시간','짧음').click();
        await wait(()=>topName()==='유튜브 시장 브리핑 채널','short');
      `);
      await shot('after-phone-pick.png');

      // 링크가 없는 매체: '링크 넣기' 한 번으로 링크 칸이 열리고, 앞부분 없이 붙여 넣어도 https://를 붙인다
      await step(`
        chip('시간','중간').click();
        await wait(()=>topName()==='읽는 중인 책','Medium filter: book');
        assert(!document.querySelector('.media-row-top .media-open'),'No open button without a link');
        button('링크 넣기',document.querySelector('.media-row-top')).click();
        await wait(()=>dialog(),'Dialog did not open');
        assert(document.activeElement===input('url'),'Link field should get focus');
        assert(input('name').value==='읽는 중인 책','Dialog keeps the name');
        setValue(input('url'),'books.example.com/reading');
        await wait(()=>input('url').value==='books.example.com/reading','url input');
        button('변경 저장',dialog()).click();
        await wait(()=>!dialog(),'Dialog should close after saving');
        assert(writes.at(-1)[0]==='update'&&writes.at(-1)[2].url==='https://books.example.com/reading','Update write: '+lastWrite());
        await wait(()=>document.querySelector('.media-row-top .media-open-top')?.href==='https://books.example.com/reading','Top should now open the link');
        chip('시간','전체').click();
        await wait(()=>topName()==='Valley 가치투자 강의','reset');
      `);

      // 추가: 이름이 없으면 막는다. 고른 길이·집중도는 그대로 저장
      await step(`
        button('＋ 추가').click();
        await wait(()=>dialog(),'Add dialog did not open');
        assert(document.activeElement===input('name'),'Name field should get focus');
        button('추가',dialog()).click();
        await wait(()=>dialog().querySelector('[role="alert"]'),'Empty name must be rejected');
        const count=writes.length;
        setValue(input('name'),'넷플릭스 다큐');
        setValue(input('url'),'netflix.com/title/1');
        button('긺',dialog().querySelector('[aria-label="길이"]')).click();
        button('휴식',dialog().querySelector('[aria-label="집중도"]')).click();
        await wait(()=>button('긺',dialog()).getAttribute('aria-pressed')==='true'&&button('휴식',dialog()).getAttribute('aria-pressed')==='true','Length/focus choice did not stick');
        assert(writes.length===count,'Nothing saved yet');
      `);
      await shot('after-phone-dialog.png');
      await step(`
        button('추가',dialog()).click();
        await wait(()=>!dialog(),'Dialog should close after adding');
        assert(lastWrite()===JSON.stringify(['add',{name:'넷플릭스 다큐',url:'https://netflix.com/title/1',length:'long',focus:'rest',memo:''}]),'Add write: '+lastWrite());
        await wait(()=>names().at(-1)==='넷플릭스 다큐','New media should appear at the end');
      `);

      // 수정은 ✎ 한 번, 삭제는 수정 창 안에서
      await step(`
        document.querySelector('[aria-label="X 펀드매니저 계정 수정"]').click();
        await wait(()=>dialog(),'Edit dialog did not open');
        assert(input('name').value==='X 펀드매니저 계정','Edit keeps the current name');
        setValue(input('memo'),'아침에만');
        await wait(()=>input('memo').value==='아침에만','memo input');
        button('변경 저장',dialog()).click();
        await wait(()=>!dialog(),'Edit dialog should close');
        assert(writes.at(-1)[0]==='update'&&writes.at(-1)[2].memo==='아침에만','Update write: '+lastWrite());
        document.querySelector('[aria-label="넷플릭스 다큐 수정"]').click();
        await wait(()=>dialog(),'Edit dialog did not open');
        window.confirm=()=>false;
        button('삭제',dialog()).click();
        await new Promise(resolve=>setTimeout(resolve,60));
        assert(dialog()&&names().includes('넷플릭스 다큐'),'Cancelled delete keeps the item');
        window.confirm=()=>true;
        button('삭제',dialog()).click();
        await wait(()=>!dialog()&&!names().includes('넷플릭스 다큐'),'Delete did not remove the item');
      `);

      // 순서 변경: ↑↓, 손가락으로 끌기, 저장 실패면 되돌림. 완료하면 바뀐 순서의 맨 위가 '지금은 이것'
      await step(`
        button('순서 변경').click();
        await wait(()=>document.querySelector('.media-drag'),'Ordering mode did not open');
        assert(!document.querySelector('.media-row-top'),'Ordering mode shows a plain list');
        document.querySelector('[aria-label="읽는 중인 책 위로"]').click();
        await wait(()=>names()[2]==='읽는 중인 책','Up should move the book above X: '+JSON.stringify(names()));
        await wait(()=>writes.at(-1)[0]==='reorder'&&!document.querySelector('[aria-label="X 펀드매니저 계정 위로"]').disabled,'Move was not saved');
        assert(document.querySelector('[aria-label="Valley 가치투자 강의 위로"]').disabled,'The first item cannot move up');
        const handle=document.querySelector('[aria-label="X 펀드매니저 계정 끌어서 순서 바꾸기"]');
        assert(getComputedStyle(handle).touchAction==='none','Drag handle must not scroll the page on touch');
        const from=handle.getBoundingClientRect(),to=document.querySelector('[data-media-id="valley"]').getBoundingClientRect();
        const fire=(type,x,y)=>handle.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:7,pointerType:'touch',isPrimary:true,button:0,clientX:x,clientY:y}));
        const before=writes.length;
        fire('pointerdown',from.x+5,from.y+5);
        fire('pointermove',to.x+60,to.y+to.height/2);
        await wait(()=>names()[0]==='X 펀드매니저 계정','Dragging should preview the new spot: '+JSON.stringify(names()));
        fire('pointerup',to.x+60,to.y+to.height/2);
        await wait(()=>writes.length===before+1&&writes.at(-1)[0]==='reorder'&&!handle.disabled,'Drop should save the order');
        assert(JSON.stringify(names())==='["X 펀드매니저 계정","Valley 가치투자 강의","유튜브 시장 브리핑 채널","읽는 중인 책"]','After drop: '+JSON.stringify(names()));
      `);
      await shot('after-phone-order.png');
      await step(`
        failWrites=true;
        document.querySelector('[aria-label="X 펀드매니저 계정 아래로"]').click();
        await wait(()=>document.querySelector('.calendar-error[role="alert"]'),'A failed save must be reported');
        await wait(()=>names()[0]==='X 펀드매니저 계정','Failed move must roll back: '+JSON.stringify(names()));
        failWrites=false;
        button('완료').click();
        await wait(()=>topName()==='X 펀드매니저 계정','Top after reorder: '+topName());
      `);

      // 빈 목록: 거르기 대신 첫 매체 추가 안내
      await load('?phone&empty');
      await step(`
        assert(!document.querySelector('.media-filters'),'No filters for an empty list');
        assert(button('첫 매체 추가'),'Empty state offers the first add');
      `);

      win.setSize(1200,800);
      await load('');
      await shot('after-pc-pick.png');
      console.log(JSON.stringify({pick:true,filter:true,link:true,addLink:true,add:true,edit:true,delete:true,reorder:true,touchDrag:true,failure:true,empty:true}));app.exit(0);
    }catch(error){console.error(error?.stack||String(error));app.exit(1);}
  });
}
