const fs=require('node:fs'),path=require('node:path');
// 📺 매체 탭: 시간·상태로 거르면 맨 위 매체가 보이고 링크로 간다. 추가·수정·삭제, ↑↓와 끌어서(터치) 순서 바꾸기.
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
      await win.loadURL(process.env.PLANER_MEDIA_URL+'?phone');
      await win.webContents.executeJavaScript(`new Promise(resolve=>{const wait=()=>document.querySelector('.media-top')?resolve():setTimeout(wait,20);wait();})`);
      const step=code=>win.webContents.executeJavaScript(`(async()=>{
        const assert=(condition,message)=>{if(!condition)throw Error(message);};
        const wait=async(predicate,message)=>{const start=Date.now();while(!predicate()){if(Date.now()-start>5000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
        const button=(text,root=document)=>[...root.querySelectorAll('button')].find(item=>item.textContent.trim()===text);
        const chip=(group,text)=>button(text,document.querySelector('.media-pick [aria-label="'+group+'"]'));
        const topName=()=>document.querySelector('.media-top-name')?.textContent;
        const restNames=()=>[...document.querySelectorAll('.media-list .media-row-name')].map(item=>item.textContent);
        const setValue=(input,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));};
        const field=(form,label)=>[...form.querySelectorAll('label')].find(item=>item.textContent.startsWith(label)).querySelector('input');
        const lastWrite=()=>JSON.stringify(writes.at(-1));
        ${code}
      })()`);

      // 거르기 전: 내가 정한 순서의 맨 위가 '지금은 이것', 링크는 새 창으로
      await step(`
        assert(topName()==='Valley 가치투자 강의','Top should be the first item: '+topName());
        const open=document.querySelector('.media-top .media-open');
        assert(open.href==='https://valley.example.com/course'&&open.target==='_blank'&&open.rel.includes('noopener'),'Top link must open in a new window');
        assert(document.documentElement.scrollWidth<=window.innerWidth,'Phone width must not scroll sideways');
        chip('시간','짧음').click();
        await wait(()=>topName()==='유튜브 시장 브리핑 채널','Short filter should put the YouTube channel on top: '+topName());
        assert(JSON.stringify(restNames())==='["X 펀드매니저 계정"]','Other short items: '+JSON.stringify(restNames()));
        chip('상태','휴식').click();
        await wait(()=>topName()==='X 펀드매니저 계정','Short + rest should show the X account');
        assert(!document.querySelector('.media-list'),'No other matches expected');
        chip('상태','집중').click();
        await wait(()=>document.querySelector('.media-empty')?.textContent.includes('맞는 매체가 없어요'),'Empty match message missing');
        button('조건 풀기').click();
        await wait(()=>topName()==='Valley 가치투자 강의','조건 풀기 should reset both filters');
        chip('시간','중간').click();
        await wait(()=>topName()==='읽는 중인 책','Medium filter: book');
        assert(!document.querySelector('.media-top .media-open')&&document.querySelector('.media-no-link'),'A media without a link shows no open button');
        chip('시간','전체').click();
      `);
      await step(`chip('시간','짧음').click();await wait(()=>topName()==='유튜브 시장 브리핑 채널','short');`);
      await shot('media-phone-pick.png');
      await step(`chip('시간','전체').click();await wait(()=>topName()==='Valley 가치투자 강의','reset');`);

      // 추가: 이름이 없으면 막고, 링크 앞부분을 빼고 적어도 https://를 붙인다
      await step(`
        button('＋ 매체 추가').click();
        await wait(()=>document.querySelector('.media-form'),'Add form did not open');
        const form=document.querySelector('.media-form');
        button('추가',form).click();
        await wait(()=>form.querySelector('.media-error'),'Empty name must be rejected');
        assert(writes.length===0,'Nothing should be saved');
        setValue(field(form,'이름'),'넷플릭스 다큐');
        setValue(field(form,'링크'),'netflix.com/title/1');
        button('긺',form.querySelector('[aria-label="길이"]')).click();
        button('휴식',form.querySelector('[aria-label="집중도"]')).click();
        await wait(()=>button('긺',form).getAttribute('aria-pressed')==='true'&&button('휴식',form).getAttribute('aria-pressed')==='true','Length/focus choice did not stick');
        button('추가',form).click();
        await wait(()=>!document.querySelector('.media-form'),'Form should close after adding');
        assert(lastWrite()===JSON.stringify(['add',{name:'넷플릭스 다큐',url:'https://netflix.com/title/1',length:'long',focus:'rest',memo:''}]),'Add write: '+lastWrite());
        await wait(()=>restNames().includes('넷플릭스 다큐'),'New media should appear at the end');
      `);

      // 편집: ↑↓, 수정, 삭제
      await step(`
        button('순서·수정').click();
        await wait(()=>document.querySelector('.media-list-edit'),'Edit list did not open');
        const names=()=>[...document.querySelectorAll('.media-list-edit .media-row-name')].map(item=>item.textContent);
        document.querySelector('[aria-label="읽는 중인 책 위로"]').click();
        await wait(()=>names()[2]==='읽는 중인 책','Up should move the book above X: '+JSON.stringify(names()));
        await wait(()=>writes.at(-1)[0]==='reorder'&&!document.querySelector('[aria-label="X 펀드매니저 계정 수정"]').disabled,'Move was not saved');
        assert(document.querySelector('[aria-label="Valley 가치투자 강의 위로"]').disabled,'The first item cannot move up');
        document.querySelector('[aria-label="X 펀드매니저 계정 수정"]').click();
        await wait(()=>document.querySelector('.media-row-form'),'Edit form did not open');
        const form=document.querySelector('.media-row-form');
        assert(field(form,'이름').value==='X 펀드매니저 계정','Edit form keeps the current name');
        setValue(field(form,'메모'),'아침에만');
        await wait(()=>field(form,'메모').value==='아침에만','Memo input');
        button('저장',form).click();
        await wait(()=>!document.querySelector('.media-row-form'),'Edit form should close');
        assert(writes.at(-1)[0]==='update'&&writes.at(-1)[2].memo==='아침에만','Update write: '+lastWrite());
        window.confirm=()=>false;
        document.querySelector('[aria-label="넷플릭스 다큐 삭제"]').click();
        await new Promise(resolve=>setTimeout(resolve,60));
        assert(names().includes('넷플릭스 다큐'),'Cancelled delete keeps the item');
        window.confirm=()=>true;
        document.querySelector('[aria-label="넷플릭스 다큐 삭제"]').click();
        await wait(()=>!names().includes('넷플릭스 다큐'),'Delete did not remove the item');
      `);

      // 끌어서 옮기기(손가락): 맨 아래 X 계정을 맨 위 강의 자리로
      await step(`
        const names=()=>[...document.querySelectorAll('.media-list-edit .media-row-name')].map(item=>item.textContent);
        assert(JSON.stringify(names())==='["Valley 가치투자 강의","유튜브 시장 브리핑 채널","읽는 중인 책","X 펀드매니저 계정"]','Before drag: '+JSON.stringify(names()));
        const handle=document.querySelector('[aria-label="X 펀드매니저 계정 끌어서 순서 바꾸기"]');
        assert(getComputedStyle(handle).touchAction==='none','Drag handle must not scroll the page on touch');
        const from=handle.getBoundingClientRect(),to=document.querySelector('[data-media-id="valley"]').getBoundingClientRect();
        const fire=(type,x,y)=>handle.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:7,pointerType:'touch',isPrimary:true,button:0,clientX:x,clientY:y}));
        fire('pointerdown',from.x+5,from.y+5);
        fire('pointermove',to.x+40,to.y+to.height/2);
        await wait(()=>names()[0]==='X 펀드매니저 계정','Dragging should preview the new spot: '+JSON.stringify(names()));
        fire('pointerup',to.x+40,to.y+to.height/2);
        await wait(()=>writes.at(-1)[0]==='reorder','Drop should save the order');
        await new Promise(resolve=>setTimeout(resolve,80));
        assert(JSON.stringify(names())==='["X 펀드매니저 계정","Valley 가치투자 강의","유튜브 시장 브리핑 채널","읽는 중인 책"]','After drop: '+JSON.stringify(names()));
      `);
      await shot('media-phone-edit.png');

      // 저장 실패는 알리고 순서를 되돌린다. 편집을 끝내면 바뀐 순서의 맨 위가 '지금은 이것'
      await step(`
        const names=()=>[...document.querySelectorAll('.media-list-edit .media-row-name')].map(item=>item.textContent);
        failWrites=true;
        document.querySelector('[aria-label="X 펀드매니저 계정 아래로"]').click();
        await wait(()=>document.querySelector('.media-error[role="alert"]'),'A failed save must be reported');
        assert(names()[0]==='X 펀드매니저 계정','Failed move must roll back: '+JSON.stringify(names()));
        failWrites=false;
        button('편집 끝내기').click();
        await wait(()=>topName()==='X 펀드매니저 계정','Top after reorder: '+topName());
      `);

      win.setSize(1200,800);
      await win.loadURL(process.env.PLANER_MEDIA_URL);
      await win.webContents.executeJavaScript(`new Promise(resolve=>{const wait=()=>document.querySelector('.media-top')?resolve():setTimeout(wait,20);wait();})`);
      await shot('media-pc-pick.png');
      console.log(JSON.stringify({pick:true,filter:true,link:true,add:true,edit:true,delete:true,reorder:true,touchDrag:true,failure:true}));app.exit(0);
    }catch(error){console.error(error?.stack||String(error));app.exit(1);}
  });
}
