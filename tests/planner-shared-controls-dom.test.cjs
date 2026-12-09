// 여러 화면이 같이 쓰는 조작을 확인한다: 시간표 탭의 ←/→ 날짜 이동(useArrowKeys),
// 기록 폼·타이머의 "직접 입력" 칸(CustomActivityFields).
const fs=require('node:fs'),path=require('node:path');
if(!process.versions.electron){
  (async()=>{
    const {createServer}=await import('vite'),{default:react}=await import('@vitejs/plugin-react');
    const root=path.resolve(__dirname,'..'),temporary=path.join(root,'.tmp');fs.mkdirSync(temporary,{recursive:true});
    const profile=fs.mkdtempSync(path.join(temporary,'planner-shared-controls-'));
    const mock=path.join(root,'tests/fixtures/planner-preview-data.jsx');
    const server=await createServer({configFile:false,root,cacheDir:path.join(profile,'vite-cache'),plugins:[{
      name:'preview-private-data',enforce:'pre',resolveId(source){
        if(['/features/planner/usePlanner','/features/planner/useControl','/features/plans/useDayPlans'].some(suffix=>source.endsWith(suffix)))return mock;
      },
    },react()],optimizeDeps:{entries:['tests/fixtures/planner-shared-controls.html']},server:{host:'127.0.0.1',port:0,watch:{ignored:['**/.tmp/**','**/local-data/**']}},clearScreen:false});
    try{
      await server.listen();const env={...process.env,PLANER_PREVIEW_PROFILE:profile,PLANER_PREVIEW_URL:`http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/planner-shared-controls.html`};delete env.ELECTRON_RUN_AS_NODE;
      const child=require('node:child_process').spawn(require('electron'),[__filename],{env,stdio:'inherit'}),timeout=setTimeout(()=>child.kill(),60000);
      process.exitCode=await new Promise((resolve,reject)=>{child.once('exit',code=>resolve(code??1));child.once('error',reject);});clearTimeout(timeout);
    }finally{await server.close();if(path.dirname(profile)===temporary&&path.basename(profile).startsWith('planner-shared-controls-'))fs.rmSync(profile,{recursive:true,force:true});}
  })().catch(error=>{console.error(error);process.exitCode=1;});
}else{
  const {app,BrowserWindow}=require('electron');app.setPath('userData',process.env.PLANER_PREVIEW_PROFILE);app.disableHardwareAcceleration();
  app.whenReady().then(async()=>{
    const win=new BrowserWindow({show:false,width:1360,height:980,webPreferences:{contextIsolation:true,sandbox:true,backgroundThrottling:false,offscreen:true}});
    try{
      await win.loadURL(process.env.PLANER_PREVIEW_URL);
      const result=await win.webContents.executeJavaScript(`(async()=>{
        const assert=(condition,message)=>{if(!condition)throw Error(message);};
        const wait=async(predicate,message='UI timed out: '+predicate)=>{const start=Date.now();while(!predicate()){if(Date.now()-start>8000)throw Error(message);await new Promise(resolve=>setTimeout(resolve,20));}};
        const study=document.querySelector('#study'),control=document.querySelector('#control');
        await wait(()=>study.querySelector('.cal-sel')&&control.querySelector('.cal-sel')&&study.querySelector('.ds-form-row select'));
        const result={};

        // ←/→: 보이는(active) 탭만 날짜를 옮기고, 글 입력 중이거나 보조키를 누르면 옮기지 않는다.
        const selected=root=>root.querySelector('.cal-sel')?.textContent;
        const press=(key,init={},target=window)=>target.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...init}));
        const start=selected(study),controlStart=selected(control);
        press('ArrowRight');await wait(()=>selected(study)!==start,'ArrowRight did not move the planner date');
        assert(selected(control)===controlStart,'An inactive tab reacted to the arrow key');
        press('ArrowLeft');await wait(()=>selected(study)===start,'ArrowLeft did not move back');
        press('ArrowRight',{shiftKey:true});await new Promise(resolve=>setTimeout(resolve,100));
        assert(selected(study)===start,'Shift+Arrow moved the date');
        const field=document.createElement('input');study.append(field);field.focus();
        press('ArrowRight',{},field);await new Promise(resolve=>setTimeout(resolve,100));
        assert(selected(study)===start,'Arrow key moved the date while typing');field.remove();
        result.arrowKeys=true;

        // "직접 입력": 공부는 색·학습 기록 칸, 통제는 그룹 선택이 나온다.
        const choose=(select,value)=>{Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(select,value);select.dispatchEvent(new Event('change',{bubbles:true}));};
        for(const [root,isControl] of [[study,false],[control,true]]){
          const customSelects=[...root.querySelectorAll('select')].filter(item=>[...item.options].some(option=>option.value==='__custom__'));
          assert(customSelects.length===2,'Expected record and timer activity selects');
          for(const form of ['record','timer']){
            const select=customSelects.find(item=>Boolean(item.closest('.ds-form-row'))===(form==='record'));
            assert(select,'No custom option in '+form+(isControl?' (control)':''));
            await wait(()=>!select.disabled&&!select.closest('fieldset')?.disabled,'Activity select stayed disabled in '+form);
            choose(select,'__custom__');
            const scope=form==='record'?select.closest('.ds-form-row'):select.parentElement;
            await wait(()=>scope.querySelector('input[placeholder="활동명"]'),'Custom name input missing in '+form);
            const name=scope.querySelector('input[placeholder="활동명"]');
            assert(name.required===(form==='record'),'Custom name required flag changed in '+form);
            assert(Boolean(scope.querySelector('.color-palette'))===!isControl,'Color palette visibility wrong in '+form);
            assert(Boolean(scope.querySelector('.learning-custom-checkbox'))===!isControl,'Learning checkbox visibility wrong in '+form);
            const group=[...scope.querySelectorAll('select')].find(item=>[...item.options].some(option=>option.value==='foolish'));
            assert(Boolean(group)===isControl,'Group select visibility wrong in '+form);
            if(!isControl){
              const dots=scope.querySelectorAll('.color-dot');dots[1].click();
              await wait(()=>scope.querySelectorAll('.color-dot')[1]?.classList.contains('color-selected'),'Picking a color did not select it in '+form);
            }
          }
        }
        result.customFields=true;
        return result;
      })()`);
      console.log(JSON.stringify(result));app.exit(0);
    }catch(error){console.error(error?.stack||String(error));app.exit(1);}
  });
}
