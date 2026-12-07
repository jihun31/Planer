const fs=require('node:fs'),path=require('node:path');
// 메모 탭 › 매체: 종류(매일 → 올라올 때만 → 한 번 → 오늘 본 매일)로 묶고, 맨 위 매체가 보이고 링크로 간다.
// 매일의 오늘 봄·되돌리기·다음 날 다시 올라옴, 올라올 때만의 본 날, 한 번의 진행 +1·다 봄·되살리기,
// 종류·상태 거르기, 링크 넣기, 추가·수정·삭제(대화 상자), 순서 변경(같은 묶음 안 ↑↓·끌기).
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
        const label=text=>document.querySelector('[aria-label="'+text+'"]');
        const groups=()=>[...document.querySelectorAll('.media-list .media-group')].map(group=>[group.getAttribute('aria-label'),[...group.querySelectorAll('.media-row-name')].map(item=>item.textContent)]);
        const rowOf=name=>[...document.querySelectorAll('.media-row')].find(row=>row.querySelector('.media-row-name')?.textContent===name);
        const nextDay=()=>{mediaNow=new Date(mediaNow.getTime()+86400000);window.dispatchEvent(new Event('focus'));};
        ${code}
      })()`);

      // 처음: 오늘 아직 안 본 매일 → 올라올 때만 → 한 번. 종류 없던 매체(Valley 글매실)는 '한 번'. 다 본 것은 보관함에
      await step(`
        assert(JSON.stringify(groups())===JSON.stringify([['매일',['Valley 스페이스','X (돈스 등)']],['올라올 때만',['엉드루']],['한 번(긴 과정)',['Valley 글매실','읽는 중인 책']]]),'Groups: '+JSON.stringify(groups()));
        assert(topName()==='Valley 스페이스','Top should be the first daily: '+topName());
        const open=document.querySelector('.media-row-top .media-open-top');
        assert(open.href==='https://valley.example.com/space'&&open.target==='_blank'&&open.rel.includes('noopener'),'Top link must open in a new window');
        assert(document.querySelectorAll('.media-open-top').length===1,'Only the top media is emphasized');
        assert(rowOf('엉드루').textContent.includes('3일 전에 봄'),'Upload shows when it was last seen');
        assert(rowOf('Valley 글매실').textContent.includes('12/40강')&&rowOf('Valley 글매실').textContent.includes('다음: 13강 매매일지'),'Once shows progress and the next spot');
        assert(label('Valley 글매실 진행').getAttribute('aria-valuenow')==='12','Progress bar');
        assert(document.querySelector('.media-archive summary').textContent==='다 본 것 1개','Archive count');
        assert(document.documentElement.scrollWidth<=window.innerWidth,'Phone width must not scroll sideways: '+document.documentElement.scrollWidth);
        assert(document.querySelector('[role="status"]').textContent==='매체 5개','Summary counts media still to watch');
      `);

      // 매일: 오늘 봄 → 흐리게 맨 아래, 되돌리기, 다음 날 다시 위로
      await step(`
        label('Valley 스페이스 봄').click();
        await wait(()=>topName()==='X (돈스 등)','Seen daily should drop: '+topName());
        assert(lastWrite()==='["change","space"]','Seen write: '+lastWrite());
        assert(JSON.stringify(groups().at(-1))==='["오늘 이미 본 매일",["Valley 스페이스"]]','Seen daily at the bottom: '+JSON.stringify(groups()));
        assert(rowOf('Valley 스페이스').classList.contains('media-row-seen'),'Seen daily is dimmed');
        label('Valley 스페이스 본 것 되돌리기').click();
        await wait(()=>topName()==='Valley 스페이스','Undo should bring it back');
        label('Valley 스페이스 봄').click();
        await wait(()=>groups().at(-1)[0]==='오늘 이미 본 매일','seen again');
        label('엉드루 봄').click();
        await wait(()=>rowOf('엉드루').textContent.includes('오늘 봄')&&label('엉드루 본 것 되돌리기'),'Upload seen today');
        assert(groups()[1][1][0]==='엉드루','Upload is not reordered');
      `);
      await shot('after-phone-pick.png');
      await step(`window.scrollTo(0,document.documentElement.scrollHeight);`);
      await shot('after-phone-seen.png');
      await step(`
        window.scrollTo(0,0);
        nextDay();
        await wait(()=>topName()==='Valley 스페이스','Next day the daily comes back on top: '+JSON.stringify(groups()));
        assert(!groups().some(group=>group[0]==='오늘 이미 본 매일'),'No seen group on the next day');
        assert(rowOf('엉드루').textContent.includes('어제 봄'),'Upload shows yesterday: '+rowOf('엉드루').textContent);
      `);

      // 한 번: +1, 끝까지 보면 다 봄 → 보관함, 되살리기
      await step(`
        label('Valley 글매실 진행 +1').click();
        await wait(()=>rowOf('Valley 글매실').textContent.includes('13/40강'),'+1 should step the progress');
        label('읽는 중인 책 진행 +1').click();
        await wait(()=>label('읽는 중인 책 다 봄'),'Finished once shows 다 봄');
        label('읽는 중인 책 다 봄').click();
        await wait(()=>document.querySelector('.media-archive summary')?.textContent==='다 본 것 2개'&&!groups().at(-1)[1].includes('읽는 중인 책'),'Archived');
        document.querySelector('.media-archive summary').click();
        label('읽는 중인 책 되살리기').click();
        await wait(()=>groups().at(-1)[1].includes('읽는 중인 책'),'Restore brings it back: '+JSON.stringify(groups()));
      `);

      // 종류·상태 거르기
      await step(`
        chip('종류','매일').click();
        await wait(()=>JSON.stringify(groups())==='[["매일",["Valley 스페이스","X (돈스 등)"]]]','Daily filter: '+JSON.stringify(groups()));
        assert(document.querySelector('[role="status"]').textContent.includes('5개 중 2개'),'Summary shows the match count');
        chip('상태','휴식').click();
        await wait(()=>topName()==='X (돈스 등)','Daily + rest should show X');
        chip('종류','한 번').click();
        await wait(()=>document.querySelector('.media-empty')?.textContent.includes('맞는 매체가 없어요'),'Empty match message missing');
        button('조건 풀기').click();
        await wait(()=>topName()==='Valley 스페이스','조건 풀기 should reset both filters');
      `);

      // 링크가 없는 매체: '링크 넣기' 한 번으로 링크 칸이 열리고, 앞부분 없이 붙여 넣어도 https://를 붙인다
      await step(`
        button('링크 넣기',rowOf('읽는 중인 책')).click();
        await wait(()=>dialog(),'Dialog did not open');
        assert(document.activeElement===input('url'),'Link field should get focus');
        assert(input('name').value==='읽는 중인 책'&&input('done').value==='120'&&input('total').value==='120','Dialog keeps the values');
        setValue(input('url'),'books.example.com/reading');
        await wait(()=>input('url').value==='books.example.com/reading','url input');
        button('변경 저장',dialog()).click();
        await wait(()=>!dialog(),'Dialog should close after saving');
        assert(writes.at(-1)[0]==='update'&&writes.at(-1)[2].url==='https://books.example.com/reading'&&writes.at(-1)[2].done===120,'Update write: '+lastWrite());
        await wait(()=>rowOf('읽는 중인 책').querySelector('.media-open')?.href==='https://books.example.com/reading','Row should now open the link');
      `);

      // 추가: 이름이 없으면 막는다. '한 번'을 고르면 진행·다음에 볼 곳 칸이 나온다
      await step(`
        button('＋ 추가').click();
        await wait(()=>dialog(),'Add dialog did not open');
        assert(document.activeElement===input('name'),'Name field should get focus');
        assert(!input('done'),'No progress fields for upload');
        button('추가',dialog()).click();
        await wait(()=>dialog().querySelector('[role="alert"]'),'Empty name must be rejected');
        const count=writes.length;
        setValue(input('name'),'Valley 포트폴리오');
        setValue(input('url'),'valley.example.com/portfolio');
        button('한 번',dialog().querySelector('[aria-label="종류"]')).click();
        await wait(()=>input('done'),'Once shows progress fields');
        button('집중',dialog().querySelector('[aria-label="집중도"]')).click();
        setValue(input('done'),'11');setValue(input('total'),'10');setValue(input('unit'),'강');setValue(input('next'),'4강 자산배분');
        await wait(()=>input('next').value==='4강 자산배분','inputs');
        button('추가',dialog()).click();
        await wait(()=>dialog().querySelector('[role="alert"]')?.textContent.includes('전체보다'),'Done over total must be rejected');
        setValue(input('done'),'3');
        await wait(()=>input('done').value==='3','done');
        assert(writes.length===count,'Nothing saved yet');
      `);
      await shot('after-phone-dialog.png');
      await step(`
        button('추가',dialog()).click();
        await wait(()=>!dialog(),'Dialog should close after adding');
        assert(lastWrite()===JSON.stringify(['add',{name:'Valley 포트폴리오',url:'https://valley.example.com/portfolio',kind:'once',focus:'focus',memo:'',done:3,total:10,unit:'강',next:'4강 자산배분'}]),'Add write: '+lastWrite());
        await wait(()=>groups().at(-1)[1].at(-1)==='Valley 포트폴리오'&&rowOf('Valley 포트폴리오').textContent.includes('3/10강'),'New media should appear at the end of its group');
      `);

      // 수정은 ✎ 한 번: 종류 바꾸기, 수정 창에서 다 봄, 삭제
      await step(`
        label('X (돈스 등) 수정').click();
        await wait(()=>dialog(),'Edit dialog did not open');
        assert(input('name').value==='X (돈스 등)','Edit keeps the current name');
        button('올라올 때만',dialog().querySelector('[aria-label="종류"]')).click();
        setValue(input('memo'),'아침에만');
        await wait(()=>input('memo').value==='아침에만','memo input');
        button('변경 저장',dialog()).click();
        await wait(()=>!dialog(),'Edit dialog should close');
        assert(writes.at(-1)[0]==='update'&&writes.at(-1)[2].kind==='upload'&&writes.at(-1)[2].memo==='아침에만','Update write: '+lastWrite());
        await wait(()=>groups()[1][1].includes('X (돈스 등)'),'X moves to the upload group: '+JSON.stringify(groups()));
        label('Valley 글매실 수정').click();
        await wait(()=>dialog(),'Edit dialog did not open');
        button('다 봄',dialog()).click();
        await wait(()=>!dialog()&&document.querySelector('.media-archive summary').textContent==='다 본 것 2개','Archive from the dialog');
        label('Valley 포트폴리오 수정').click();
        await wait(()=>dialog(),'Edit dialog did not open');
        window.confirm=()=>false;
        button('삭제',dialog()).click();
        await new Promise(resolve=>setTimeout(resolve,60));
        assert(dialog()&&names().includes('Valley 포트폴리오'),'Cancelled delete keeps the item');
        window.confirm=()=>true;
        button('삭제',dialog()).click();
        await wait(()=>!dialog()&&!names().includes('Valley 포트폴리오'),'Delete did not remove the item');
      `);

      // 순서 변경: 같은 묶음 안에서 ↑↓, 손가락으로 끌기(다른 묶음으로는 안 감), 저장 실패면 되돌림
      await step(`
        button('순서 변경').click();
        await wait(()=>document.querySelector('.media-drag'),'Ordering mode did not open');
        assert(!document.querySelector('.media-row-top'),'Ordering mode shows a plain list');
        assert(!document.querySelector('.media-archive'),'Archive is hidden while ordering');
        assert(JSON.stringify(groups())===JSON.stringify([['매일',['Valley 스페이스']],['올라올 때만',['X (돈스 등)','엉드루']],['한 번(긴 과정)',['읽는 중인 책']]]),'Ordering groups: '+JSON.stringify(groups()));
        assert(label('X (돈스 등) 위로').disabled&&label('엉드루 아래로').disabled,'Moves stop at group edges');
        label('엉드루 위로').click();
        await wait(()=>JSON.stringify(groups()[1][1])==='["엉드루","X (돈스 등)"]','Up within the group: '+JSON.stringify(groups()));
        await wait(()=>writes.at(-1)[0]==='reorder'&&!label('X (돈스 등) 위로').disabled,'Move was not saved');
        const handle=label('X (돈스 등) 끌어서 순서 바꾸기');
        assert(getComputedStyle(handle).touchAction==='none','Drag handle must not scroll the page on touch');
        const fire=(type,target)=>{const box=target.getBoundingClientRect();handle.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:7,pointerType:'touch',isPrimary:true,button:0,clientX:box.x+60,clientY:box.y+box.height/2}));};
        const before=writes.length;
        fire('pointerdown',handle);
        fire('pointermove',document.querySelector('[data-media-id="space"]'));
        await new Promise(resolve=>setTimeout(resolve,60));
        assert(groups()[0][1].length===1,'Cannot drag into another group: '+JSON.stringify(groups()));
        fire('pointermove',document.querySelector('[data-media-id="yt"]'));
        await wait(()=>groups()[1][1][0]==='X (돈스 등)','Dragging should preview the new spot: '+JSON.stringify(groups()));
        fire('pointerup',document.querySelector('[data-media-id="yt"]'));
        await wait(()=>writes.length===before+1&&writes.at(-1)[0]==='reorder'&&!handle.disabled,'Drop should save the order');
      `);
      await shot('after-phone-order.png');
      await step(`
        failWrites=true;
        label('X (돈스 등) 아래로').click();
        await wait(()=>document.querySelector('.calendar-error[role="alert"]'),'A failed save must be reported');
        await wait(()=>groups()[1][1][0]==='X (돈스 등)','Failed move must roll back: '+JSON.stringify(groups()));
        failWrites=false;
        button('완료').click();
        await wait(()=>topName()==='Valley 스페이스','Top after reorder: '+topName());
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
      console.log(JSON.stringify({groups:true,daily:true,undo:true,nextDay:true,upload:true,progress:true,archive:true,filter:true,addLink:true,add:true,edit:true,delete:true,reorder:true,touchDrag:true,failure:true,empty:true}));app.exit(0);
    }catch(error){console.error(error?.stack||String(error));app.exit(1);}
  });
}
