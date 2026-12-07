const fs=require('node:fs'),path=require('node:path');
// 메모 탭 › 매체(C안 · 동그라미 줄): 위쪽에서 배움·휴식을 전환하고(마지막 선택 기억),
// 매일·올라올 때만은 동그라미 줄(누르면 열리고 오늘 본 것으로, 되돌리기), 긴 과정은 진행 고리 격자(+1·다 봄·되살리기).
// 링크 넣기, 추가·수정·삭제(대화 상자), 편집에서 같은 묶음 안 순서 바꾸기(‹ ›·끌기), 좁은 폭에서 넘침 없음.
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
    // 동그라미·고리(링크)를 누르면 새 창이 열린다. 열린 주소만 남기고 실제 창은 띄우지 않는다.
    const openedLinks=[];win.webContents.setWindowOpenHandler(({url})=>{openedLinks.push(url);return {action:'deny'};});
    const shot=async name=>{
      if(!process.env.PLANER_MEDIA_SHOT)return;
      win.showInactive();await new Promise(resolve=>setTimeout(resolve,600));
      fs.writeFileSync(path.join(process.env.PLANER_MEDIA_SHOT,name),(await win.webContents.capturePage()).toPNG());
    };
    try{
      const load=async query=>{
        await win.loadURL(process.env.PLANER_MEDIA_URL+query);
        await win.webContents.executeJavaScript(`new Promise(resolve=>{const wait=()=>document.querySelector('.media-section,.media-empty')?resolve():setTimeout(wait,20);wait();})`);
      };
      await load('?phone');
      const step=code=>win.webContents.executeJavaScript(`(async()=>{
        const assert=(condition,message)=>{if(!condition)throw Error(message);};
        const wait=async(predicate,message)=>{const start=Date.now();while(!predicate()){if(Date.now()-start>5000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
        const button=(text,root=document)=>[...root.querySelectorAll('button')].find(item=>item.textContent.trim()===text);
        const stories=()=>[...document.querySelectorAll('.media-stories .media-story-name')].map(item=>item.textContent);
        const story=name=>[...document.querySelectorAll('.media-story')].find(item=>item.querySelector('.media-story-name').textContent===name);
        // 줄 안의 순서(구분선은 '|')
        const rowOrder=()=>[...document.querySelectorAll('.media-stories > li')].map(item=>item.classList.contains('media-story-divider')?'|':item.querySelector('.media-story-name').textContent);
        const statuses=()=>[...document.querySelectorAll('.media-stories .media-story-status')].map(item=>item.textContent);
        const statusOf=name=>story(name)?.querySelector('.media-story-status').textContent;
        const courses=()=>[...document.querySelectorAll('.media-course')].map(item=>[item.querySelector('.media-course-name').textContent,item.querySelector('.media-ring > span').textContent,item.querySelector('.media-course-progress').textContent]);
        const course=name=>[...document.querySelectorAll('.media-course')].find(item=>item.querySelector('.media-course-name').textContent===name);
        const names=()=>[...document.querySelectorAll('.media-story-name,.media-course-name')].map(item=>item.textContent);
        const oneLine=()=>{const boxes=['.media-mode','.media-toolbar-actions'].map(selector=>document.querySelector(selector).getBoundingClientRect());return Math.abs(boxes[0].top+boxes[0].height/2-(boxes[1].top+boxes[1].height/2))<2&&boxes[0].right<=boxes[1].left;};
        const dialog=()=>document.querySelector('dialog.media-dialog[open]');
        const input=name=>dialog().querySelector('input[name="'+name+'"]');
        const setValue=(el,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));};
        const lastWrite=()=>JSON.stringify(writes.at(-1));
        const label=text=>document.querySelector('[aria-label="'+text+'"]');
        const mode=text=>button(text,document.querySelector('.media-mode'));
        const nextDay=()=>{mediaNow=new Date(mediaNow.getTime()+86400000);window.dispatchEvent(new Event('focus'));};
        ${code}
      })()`);

      // 처음: 동그라미 줄(안 본 매일 → 올라올 때만), 긴 과정 고리. 종류 없던 매체(Valley 글매실)는 긴 과정. 종류 거르기는 없다
      await step(`
        assert(JSON.stringify(stories())===JSON.stringify(['Valley 스페이스','X (돈스 등)','엉드루','SixSigma']),'Stories: '+JSON.stringify(stories()));
        assert(JSON.stringify(rowOrder())===JSON.stringify(['Valley 스페이스','X (돈스 등)','|','엉드루','SixSigma']),'Divider between daily and upload: '+JSON.stringify(rowOrder()));
        const divider=document.querySelector('.media-story-divider').getBoundingClientRect(),avatar=document.querySelector('.media-avatar').getBoundingClientRect();
        assert(divider.width>=1&&divider.height>=avatar.height&&divider.top<=avatar.top&&divider.bottom>=avatar.bottom,'Divider spans the circles');
        assert(JSON.stringify(statuses())===JSON.stringify(['매일','매일','3일 전','링크 넣기']),'Statuses: '+JSON.stringify(statuses()));
        assert(story('Valley 스페이스').classList.contains('media-story-daily')&&story('엉드루').classList.contains('media-story-upload'),'Ring colour by kind');
        assert(story('Valley 스페이스').querySelector('.media-avatar').textContent==='V스'&&story('엉드루').querySelector('.media-avatar').textContent==='엉','Initials');
        assert(story('Valley 스페이스').href==='https://valley.example.com/space'&&story('Valley 스페이스').target==='_blank'&&story('Valley 스페이스').rel.includes('noopener'),'Story opens its link in a new window');
        assert(JSON.stringify(courses())===JSON.stringify([['Valley 글매실','30%','12/40강'],['Valley 포트폴리오','3강','3강까지'],['읽는 중인 책','99%','119/120쪽']]),'Courses: '+JSON.stringify(courses()));
        assert(course('Valley 글매실').textContent.includes('다음: 13강 매매일지'),'Next spot on the card');
        assert(!document.querySelector('.media-filters')&&!document.body.textContent.includes('올라올 때만 한 번'),'No kind filter');
        assert(!names().includes('잔잔한 음악 채널')&&!JSON.stringify(courses()).includes('넷플릭스'),'Rest media stay out of learn');
        assert(document.querySelector('.media-archive summary').textContent==='다 본 것 1개','Archive count');
        assert(oneLine(),'Mode, edit and add sit on one line');
        assert(document.documentElement.scrollWidth<=window.innerWidth,'Phone width must not scroll sideways: '+document.documentElement.scrollWidth);
        assert(getComputedStyle(document.querySelector('.media-stories')).overflowX==='auto','Stories scroll sideways inside their row');
        assert(getComputedStyle(document.querySelector('.media-courses')).gridTemplateColumns.split(' ').length===3,'Three columns on a phone');
      `);

      // 매일: 동그라미를 누르면 열리고 오늘 봄(회색, 줄 끝으로), 되돌리기 막대, 다시 누르면 기록 안 함
      await step(`
        story('Valley 스페이스').click();
        await wait(()=>stories()[1]==='Valley 스페이스'&&story('Valley 스페이스').classList.contains('media-story-seen'),'Seen daily goes gray to the end of the daily group: '+JSON.stringify(stories()));
        assert(JSON.stringify(rowOrder())==='["X (돈스 등)","Valley 스페이스","|","엉드루","SixSigma"]','Seen daily stays left of the divider: '+JSON.stringify(rowOrder()));
        assert(lastWrite()==='["change","space"]','Seen write: '+lastWrite());
        assert(statusOf('Valley 스페이스')==='오늘 봄','Seen status');
        assert(document.querySelector('.media-undo')?.textContent.includes('Valley 스페이스'),'Undo bar');
        button('되돌리기',document.querySelector('.media-undo')).click();
        await wait(()=>stories()[0]==='Valley 스페이스'&&!story('Valley 스페이스').classList.contains('media-story-seen'),'Undo brings it back');
        story('Valley 스페이스').click();
        await wait(()=>stories()[1]==='Valley 스페이스'&&story('Valley 스페이스').classList.contains('media-story-seen'),'seen again');
        const count=writes.length;
        story('Valley 스페이스').click();
        await new Promise(resolve=>setTimeout(resolve,80));
        assert(writes.length===count,'Opening something already seen today saves nothing');
        story('엉드루').click();
        await wait(()=>statusOf('엉드루')==='오늘 봄'&&story('엉드루').classList.contains('media-story-seen'),'Upload seen today goes gray');
        assert(JSON.stringify(stories())==='["X (돈스 등)","Valley 스페이스","엉드루","SixSigma"]','Upload keeps its place: '+JSON.stringify(stories()));
      `);
      await shot('after-phone-pick.png');
      await step(`
        nextDay();
        await wait(()=>stories()[0]==='Valley 스페이스'&&!story('Valley 스페이스').classList.contains('media-story-seen'),'Next day the daily comes back first: '+JSON.stringify(stories()));
        assert(statusOf('엉드루')==='어제','Upload shows yesterday: '+statusOf('엉드루'));
      `);

      // 긴 과정: +1, 끝까지 보면 다 봄 → 보관함, 되살리기
      await step(`
        label('Valley 글매실 진행 +1').click();
        await wait(()=>JSON.stringify(courses()[0])==='["Valley 글매실","32%","13/40강"]','+1 should step the progress: '+JSON.stringify(courses()));
        label('읽는 중인 책 진행 +1').click();
        await wait(()=>label('읽는 중인 책 다 봄'),'Finished course shows 다 봄');
        label('읽는 중인 책 다 봄').click();
        await wait(()=>document.querySelector('.media-archive summary')?.textContent==='다 본 것 2개'&&!course('읽는 중인 책'),'Archived');
        document.querySelector('.media-archive summary').click();
        label('읽는 중인 책 되살리기').click();
        await wait(()=>course('읽는 중인 책'),'Restore brings it back');
      `);

      // 링크가 없는 동그라미: 누르면 링크 칸이 열린 수정 창
      await step(`
        story('SixSigma').click();
        await wait(()=>dialog(),'Dialog did not open');
        assert(document.activeElement===input('url')&&input('name').value==='SixSigma','Link field should get focus');
        setValue(input('url'),'youtube.com/@sixsigma');
        await wait(()=>input('url').value==='youtube.com/@sixsigma','url input');
        button('변경 저장',dialog()).click();
        await wait(()=>!dialog()&&story('SixSigma').href==='https://youtube.com/@sixsigma','The story should now open the link');
        assert(statusOf('SixSigma')==='아직 안 봄','Status after adding a link');
      `);

      // 추가: 이름이 없으면 막는다. '한 번'을 고르면 진행·다음에 볼 곳 칸이 나온다
      await step(`
        button('＋ 추가').click();
        await wait(()=>dialog(),'Add dialog did not open');
        assert(document.activeElement===input('name'),'Name field should get focus');
        button('추가',dialog()).click();
        await wait(()=>dialog().querySelector('[role="alert"]'),'Empty name must be rejected');
        const count=writes.length;
        setValue(input('name'),'Valley 신규 강의');
        setValue(input('url'),'valley.example.com/new');
        button('한 번',dialog().querySelector('[aria-label="종류"]')).click();
        await wait(()=>input('done'),'Once shows progress fields');
        assert(button('배움',dialog().querySelector('[aria-label="구분"]')).getAttribute('aria-pressed')==='true','Starts on the shown side');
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
        assert(lastWrite()===JSON.stringify(['add',{name:'Valley 신규 강의',url:'https://valley.example.com/new',kind:'once',mode:'learn',memo:'',done:3,total:10,unit:'강',next:'4강 자산배분'}]),'Add write: '+lastWrite());
        await wait(()=>JSON.stringify(courses().at(-1))==='["Valley 신규 강의","30%","3/10강"]','New course at the end: '+JSON.stringify(courses()));
      `);

      // 편집: 누르면 수정 창(링크는 안 열림), 종류 바꾸기, 오늘 본 것 취소, 다 봄, 삭제
      await step(`
        story('엉드루').click();
        await wait(()=>statusOf('엉드루')==='오늘 봄','seen again today');
        button('편집').click();
        await wait(()=>document.querySelector('.media-hint'),'Edit mode hint');
        assert(!document.querySelector('.media-stories a')&&!document.querySelector('.media-courses a'),'Nothing opens a link while editing');
        assert(!document.querySelector('.media-undo'),'Undo bar closes in edit mode');
        label('X (돈스 등) 수정').click();
        await wait(()=>dialog(),'Edit dialog did not open');
        assert(input('name').value==='X (돈스 등)','Edit keeps the current name');
        button('올라올 때만',dialog().querySelector('[aria-label="종류"]')).click();
        setValue(input('memo'),'아침에만');
        await wait(()=>input('memo').value==='아침에만','memo input');
        button('변경 저장',dialog()).click();
        await wait(()=>!dialog()&&story('X (돈스 등)').classList.contains('media-story-upload'),'X becomes upload');
        assert(writes.at(-1)[0]==='update'&&writes.at(-1)[2].kind==='upload'&&writes.at(-1)[2].memo==='아침에만','Update write: '+lastWrite());
        label('엉드루 수정').click();
        await wait(()=>dialog(),'Edit dialog did not open');
        button('오늘 본 것 취소',dialog()).click();
        await wait(()=>!dialog()&&statusOf('엉드루')==='어제','Undo from the dialog: '+statusOf('엉드루'));
        label('Valley 글매실 수정').click();
        await wait(()=>dialog(),'Edit dialog did not open');
        button('다 봄',dialog()).click();
        await wait(()=>!dialog()&&!course('Valley 글매실'),'Archive from the dialog');
        label('Valley 신규 강의 수정').click();
        await wait(()=>dialog(),'Edit dialog did not open');
        window.confirm=()=>false;
        button('삭제',dialog()).click();
        await new Promise(resolve=>setTimeout(resolve,60));
        assert(dialog()&&course('Valley 신규 강의'),'Cancelled delete keeps the item');
        window.confirm=()=>true;
        button('삭제',dialog()).click();
        await wait(()=>!dialog()&&!course('Valley 신규 강의'),'Delete did not remove the item');
      `);

      // 편집: 같은 묶음 안에서 ‹ ›, 손가락으로 끌기(다른 묶음으로는 안 감), 저장 실패면 되돌림
      await step(`
        assert(JSON.stringify(stories())==='["Valley 스페이스","X (돈스 등)","엉드루","SixSigma"]','Edit order: '+JSON.stringify(stories()));
        assert(label('Valley 스페이스 앞으로').disabled&&label('Valley 스페이스 뒤로').disabled,'A group of one cannot move');
        assert(label('X (돈스 등) 앞으로').disabled&&label('SixSigma 뒤로').disabled,'Moves stop at group edges');
        label('엉드루 앞으로').click();
        await wait(()=>JSON.stringify(stories())==='["Valley 스페이스","엉드루","X (돈스 등)","SixSigma"]','Move within the group: '+JSON.stringify(stories()));
        await wait(()=>writes.at(-1)[0]==='reorder'&&!label('X (돈스 등) 앞으로').disabled,'Move was not saved');
        const handle=label('SixSigma 끌어서 순서 바꾸기');
        assert(getComputedStyle(handle).touchAction==='none','Drag handle must not scroll the page on touch');
        const fire=(type,target)=>{const box=target.getBoundingClientRect();handle.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:7,pointerType:'touch',isPrimary:true,button:0,clientX:box.x+box.width/2,clientY:box.y+20}));};
        const before=writes.length;
        fire('pointerdown',handle);
        fire('pointermove',document.querySelector('[data-media-id="space"]'));
        await new Promise(resolve=>setTimeout(resolve,60));
        assert(stories()[0]==='Valley 스페이스','Cannot drag into another group: '+JSON.stringify(stories()));
        fire('pointermove',document.querySelector('[data-media-id="yt"]'));
        await wait(()=>stories()[1]==='SixSigma','Dragging should preview the new spot: '+JSON.stringify(stories()));
        fire('pointerup',document.querySelector('[data-media-id="yt"]'));
        await wait(()=>writes.length===before+1&&writes.at(-1)[0]==='reorder'&&!handle.disabled,'Drop should save the order');
        assert(JSON.stringify(courses().map(entry=>entry[0]))==='["Valley 포트폴리오","읽는 중인 책"]','Courses unchanged: '+JSON.stringify(courses()));
        label('읽는 중인 책 앞으로').click();
        await wait(()=>courses()[0][0]==='읽는 중인 책','Courses reorder too');
      `);
      await shot('after-phone-edit.png');
      await step(`
        await wait(()=>!label('읽는 중인 책 뒤로').disabled,'saved');
        failWrites=true;
        label('읽는 중인 책 뒤로').click();
        await wait(()=>document.querySelector('.calendar-error[role="alert"]'),'A failed save must be reported');
        await wait(()=>courses()[0][0]==='읽는 중인 책','Failed move must roll back: '+JSON.stringify(courses()));
        failWrites=false;
        button('완료').click();
        await wait(()=>story('Valley 스페이스')?.tagName==='A','Links work again after editing');
      `);
      const opened=openedLinks.join(' ');
      if((opened.match(/valley\.example\.com\/space/g)||[]).length!==3||(opened.match(/@udr/g)||[]).length!==2)throw Error('Opened links: '+opened);

      // 좁은 휴대폰(320px): 화면이 가로로 밀리지 않고, 동그라미 줄은 줄 안에서 넘겨 본다
      win.setSize(320,700);
      await step(`
        await new Promise(resolve=>setTimeout(resolve,200));
        assert(window.innerWidth<=330,'narrow width: '+window.innerWidth);
        assert(document.documentElement.scrollWidth<=window.innerWidth,'Narrow phone must not scroll sideways: '+document.documentElement.scrollWidth);
        assert(oneLine(),'Toolbar stays on one line at 320px');
      `);
      await shot('after-phone-narrow.png');
      win.setSize(390,844);

      // 휴식: 배움과 섞이지 않고, 마지막으로 고른 쪽을 기억한다
      await step(`
        mode('휴식').click();
        await wait(()=>JSON.stringify(stories())==='["잔잔한 음악 채널"]','Rest stories: '+JSON.stringify(stories()));
        assert(!document.querySelector('.media-story-divider'),'No divider when one side is empty');
        assert(JSON.stringify(courses())==='[["넷플릭스 다큐","25%","2/8화"]]','Rest courses: '+JSON.stringify(courses()));
        assert(!document.querySelector('.media-archive'),'The learn archive is not shown in rest');
      `);
      await load('?phone');
      await step(`
        assert(mode('휴식').getAttribute('aria-pressed')==='true','The last choice should be remembered');
        assert(JSON.stringify(stories())==='["잔잔한 음악 채널"]','Rest after reopening');
      `);
      await shot('after-phone-rest.png');

      // 빈 목록: 그쪽 매체 추가 안내
      await load('?phone&empty');
      await step(`
        assert(button('휴식 매체 추가'),'Empty state offers adding to the shown side');
        assert(!button('편집'),'Nothing to edit');
        mode('배움').click();
        await wait(()=>button('배움 매체 추가'),'Empty learn state');
      `);

      win.setSize(1200,800);
      await load('');
      await step(`
        await wait(()=>window.innerWidth>=1000,'PC width: '+window.innerWidth);
        await wait(()=>getComputedStyle(document.querySelector('.media-courses')).gridTemplateColumns.split(' ').length>3,'More columns on a PC: '+getComputedStyle(document.querySelector('.media-courses')).gridTemplateColumns);
      `);
      await shot('after-pc-pick.png');
      console.log(JSON.stringify({stories:true,courses:true,openMarksSeen:true,undo:true,nextDay:true,upload:true,progress:true,archive:true,addLink:true,add:true,edit:true,undoInDialog:true,delete:true,reorder:true,touchDrag:true,failure:true,narrow:true,learnRest:true,remembered:true,empty:true,pcGrid:true}));app.exit(0);
    }catch(error){console.error(error?.stack||String(error));app.exit(1);}
  });
}
