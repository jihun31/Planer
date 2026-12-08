// 활동별 펫 확인: node previews/activity-pet/run.cjs
// 실제 PlannerTab·TimerBlock·휴식 타이머·펫 설정 창을 목 데이터(data.jsx)로 띄워, 배지 설정 창(①②③), 활동 타이머를 켜고 끌 때의
// 메인 화면·팝업, 휴식 타이머 팝업(일반·최소화), 설정 창 배지·카드 그림과 숨기기, 웹 떠 있는 카드를 previews/activity-pet/*.png로 남긴다.
// Electron 팝업은 electron/timer-popup.html을 그대로 띄우고, 그림은 메인 프로세스처럼 일정에서 지금 그림을 고른다.
const fs = require('node:fs'), path = require('node:path');
const here = __dirname, root = path.resolve(here, '..', '..');
if (!process.versions.electron) {
  (async () => {
    const { createServer } = await import('vite'), { default: react } = await import('@vitejs/plugin-react');
    const temporary = path.join(root, '.tmp'); fs.mkdirSync(temporary, { recursive: true });
    const profile = fs.mkdtempSync(path.join(temporary, 'activity-pet-'));
    const mock = path.join(here, 'data.jsx');
    // mode 'web'은 휴대폰 웹앱 배포본처럼 isWebApp이 켜진다(휴식 안내 줄·떠 있는 카드).
    const serve = mode => createServer({ configFile: false, root, mode, cacheDir: path.join(profile, `vite-cache-${mode}`), plugins: [{
      name: 'preview-private-data', enforce: 'pre', resolveId(source) {
        if (['/features/planner/usePlanner', '/features/planner/useControl', '/features/plans/useDayPlans'].some(s => source.endsWith(s))) return mock;
      },
    }, react()], optimizeDeps: { entries: ['previews/activity-pet/harness.html'] },
    server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/.tmp/**', '**/local-data/**'] } }, clearScreen: false, logLevel: 'warn' });
    const desktop = await serve('development'), web = await serve('web');
    try {
      await desktop.listen(); await web.listen();
      const url = server => `http://127.0.0.1:${server.httpServer.address().port}/previews/activity-pet/harness.html`;
      const env = { ...process.env, CHECK_PROFILE: profile, CHECK_URL: url(desktop), CHECK_WEB_URL: url(web) };
      delete env.ELECTRON_RUN_AS_NODE;
      const child = require('node:child_process').spawn(require('electron'), [__filename], { env, stdio: 'inherit' });
      const timeout = setTimeout(() => child.kill(), 120000);
      process.exitCode = await new Promise((resolve, reject) => { child.once('exit', code => resolve(code ?? 1)); child.once('error', reject); });
      clearTimeout(timeout);
    } finally {
      await desktop.close(); await web.close();
      if (path.dirname(profile) === temporary) fs.rmSync(profile, { recursive: true, force: true });
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow, ipcMain } = require('electron');
  app.setPath('userData', process.env.CHECK_PROFILE); app.disableHardwareAcceleration();
  const shot = async (win, name, rect) => {
    const image = await win.webContents.capturePage(rect);
    fs.writeFileSync(path.join(here, name), image.toPNG());
    console.log('saved', name);
  };
  const run = (win, code) => win.webContents.executeJavaScript(`(async()=>{${helpers}${code}})()`);
  const helpers = `
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const wait=async(p,msg)=>{const s=Date.now();while(!p()){if(Date.now()-s>8000)throw Error(msg);await sleep(40);}};
    const chip=(sel,name)=>[...document.querySelectorAll(sel+' .act-chip-start')].find(b=>b.textContent===name);
    const stop=sel=>[...document.querySelectorAll(sel+' .timer-btn')].find(b=>b.textContent.includes('정지'));
    const shown=()=>document.getElementById('shown').textContent;
    const badge=name=>[...document.querySelectorAll('.pet-target-badge')].find(b=>b.textContent.includes(name));
    const card=name=>[...document.querySelectorAll('.pet-type-card')].find(b=>b.textContent.includes(name));
    const steps=()=>[...document.querySelectorAll('.pet-preview-step')];
    const options=()=>[...document.querySelectorAll('.pet-art-option')];
    const dialog=()=>document.querySelector('dialog.pet-dialog');
    const scrollDialogTo=el=>{const d=dialog();d.scrollTop+=el.getBoundingClientRect().top-d.getBoundingClientRect().top-12;};
  `;
  // 팝업 데이터: 기록·통제 타이머(check:popup)와 휴식 타이머(check:rest)
  let popup = null, popupPet;
  ipcMain.handle('check:popup', (_e, data) => { popup = data; popupPet = data.pet; return { ok: true }; });
  ipcMain.handle('check:rest', (_e, data) => {
    popup = { ...data, mode: 'rest', key: data.startTs + ':' + data.endTs }; popupPet = data.pet; return { ok: true };
  });
  ipcMain.on('check:pet', (_e, pet) => { popupPet = pet; });
  ipcMain.on('check:close', () => { popup = null; popupPet = undefined; });
  const popupArt = () => {
    if (!popupPet) return null;
    let entry = popupPet.schedule[0];
    for (const item of popupPet.schedule) if (item.at <= Date.now()) entry = item;
    const art = popupPet.arts[entry.art];
    return art ? { src: art.src, width: art.width } : null;
  };
  // main.js placeTimerWindow와 같은 크기
  const showPopup = async (name, { wantPet = true } = {}) => {
    const start = Date.now();
    while ((!popup || (wantPet && !popupArt())) && Date.now() - start < 8000) await new Promise(r => setTimeout(r, 50));
    if (!popup) throw Error('popup not opened for ' + name);
    const compact = popup.compact === true, isRest = popup.mode === 'rest';
    const art = compact ? null : popupArt();
    if (wantPet && !art) throw Error('popup has no pet for ' + name);
    const width = compact ? 136 : art ? 4 + 20 + 8 + 86 + art.width : 176;
    const height = compact ? 66 : (isRest && !art ? 112 : 128);
    const win = new BrowserWindow({ show: false, width, height, frame: false, useContentSize: true,
      webPreferences: { preload: path.join(here, 'popup-preload.cjs'), contextIsolation: true, sandbox: false, offscreen: true } });
    await win.loadFile(path.join(root, 'electron', 'timer-popup.html'));
    win.webContents.send('timer:data', { ...popup, pet: art });
    await new Promise(r => setTimeout(r, 700));
    await shot(win, name);
    win.destroy();
  };
  app.whenReady().then(async () => {
    const opts = { show: false, width: 1360, height: 1000, webPreferences: { contextIsolation: true, sandbox: false, backgroundThrottling: false, offscreen: true } };
    const win = new BrowserWindow({ ...opts, webPreferences: { ...opts.webPreferences, preload: path.join(here, 'main-preload.cjs') } });
    const top = { x: 0, y: 0, width: 1360, height: 560 };
    const prefsKey = 'planer:pet-preferences:pet-user', restKey = 'planer:rest-plan:v1:pet-user', compactKey = 'planer:timer-compact:pet-user';
    try {
      await win.loadURL(process.env.CHECK_URL);
      await run(win, `localStorage.clear(); localStorage.setItem('${compactKey}','false');
        localStorage.setItem('${prefsKey}', JSON.stringify({ pet: 'maomao', enabled: true }));`);
      await win.loadURL(process.env.CHECK_URL);
      await run(win, `await wait(()=>chip('#study','독서'),'no chips'); await sleep(400);`);
      await shot(win, '01-timer-off-main.png', top);

      // ① 처음 열면 「기본 펫」 배지 선택
      await run(win, `document.getElementById('open-pet').click();
        await wait(()=>badge('기본 펫'),'no dialog'); await sleep(500);
        if (badge('기본 펫').getAttribute('aria-pressed')!=='true') throw Error('default badge not selected');`);
      await shot(win, '02-settings-1-default-badge.png');

      // ② 「독서」 배지 → 「프리렌」 카드
      await run(win, `badge('독서').click(); await sleep(100); card('프리렌').click(); await sleep(400);
        if (!document.querySelector('.pet-section-head h3').textContent.includes('프리렌')) throw Error('stage title not frieren');
        scrollDialogTo(document.querySelector('.pet-target-badges')); await sleep(300);`);
      await shot(win, '03-settings-2-reading-frieren.png');

      // ③ 4단계(목표 75%)를 「투키스」로
      await run(win, `steps()[4].click(); await wait(()=>options().length===6,'no picker'); options()[3].click(); await sleep(400);
        scrollDialogTo(document.querySelector('.pet-section-head')); await sleep(300);`);
      await shot(win, '04-settings-3-stage-art.png');

      // 휴식 → 웰시코기, 0단계(시작 전) 그림을 4번(종이비행기)으로
      const saved = await run(win, `badge('휴식').click(); await sleep(100); card('웰시코기').click(); await sleep(200);
        steps()[0].click(); await wait(()=>options().length===6,'no picker'); options()[4].click(); await sleep(200);
        dialog().close(); await sleep(200);
        return localStorage.getItem('${prefsKey}');`);
      console.log('saved prefs', saved);

      // 독서 타이머 → 프리렌(4단계에 투키스)
      const on = await run(win, `chip('#study','독서').click();
        await wait(()=>shown()==='frieren','reading pet not shown'); await sleep(800);
        return { shown: shown(), stage: document.querySelector('#study .pet-timer-stage').textContent,
          friend: document.getElementById('friend').textContent, nudge: document.getElementById('nudge').textContent };`);
      console.log('reading on', JSON.stringify(on));
      await shot(win, '05-reading-timer-main.png', top);
      await showPopup('06-reading-timer-popup.png');

      // 정지 → 기본 펫(마오마오)
      const off = await run(win, `stop('#study').click();
        await wait(()=>shown()==='maomao','default pet not back'); await sleep(600);
        return { shown: shown(), friend: document.getElementById('friend').textContent };`);
      console.log('stopped', JSON.stringify(off));
      await shot(win, '07-stopped-main.png', top);

      // 휴식 타이머 팝업: 일반(웰시코기, 휴식 0단계 그림) → 최소화(펫 없음)
      popup = null;
      await run(win, `globalThis.startRest(); await sleep(300);`);
      await showPopup('08-rest-popup.png');
      popup = null;
      await run(win, `localStorage.removeItem('${restKey}'); localStorage.setItem('${compactKey}','true');`);
      await win.loadURL(process.env.CHECK_URL);
      await run(win, `await wait(()=>chip('#study','독서'),'no chips'); await sleep(500); globalThis.startRest(); await sleep(600);`);
      await showPopup('09-rest-popup-compact.png', { wantPet: false });

      // 펫 설정 창 그림·숨기기: 독서(1단계에서 멈춤)·휴식(0단계 그림) 배지, 5단계 카드, 통제 0단계 설정, 숨기기
      await run(win, `localStorage.removeItem('${restKey}'); localStorage.setItem('${compactKey}','false');
        localStorage.setItem('${prefsKey}', JSON.stringify({ pet: 'maomao', enabled: true,
          petByActivity: { reading: 'frieren', rest: 'corgi' },
          stageArtByActivity: { reading: { frieren: [0, 1, 1, 1, 1, 1] }, rest: { corgi: [4, 1, 2, 3, 4, 5] } } }));`);
      await win.loadURL(process.env.CHECK_URL);
      const badgeArt = await run(win, `await wait(()=>chip('#study','독서'),'no chips'); await sleep(300);
        document.getElementById('open-pet').click(); await wait(()=>badge('기본 펫'),'no dialog'); await sleep(600);
        const alt=name=>badge(name).querySelector('img')?.alt||'';
        if (!alt('독서').includes('마도서 수집')) throw Error('reading badge not stage 1: '+alt('독서'));
        if (!alt('휴식').includes('종이비행기')) throw Error('rest badge not stage 0 art: '+alt('휴식'));
        return { reading: alt('독서'), rest: alt('휴식'), base: alt('기본 펫') };`);
      console.log('badge art', JSON.stringify(badgeArt));
      await shot(win, '13-settings-badge-art.png');
      await run(win, `scrollDialogTo(document.querySelector('.pet-pick-title')); await sleep(300);`);
      await shot(win, '14-settings-stage5-cards.png');
      await run(win, `badge('휴식').click(); await sleep(200); steps()[0].click(); await wait(()=>options().length===6,'no picker');
        if (steps().length!==1) throw Error('control should show stage 0 only');
        scrollDialogTo(document.querySelector('.pet-section-head')); await sleep(300);`);
      await shot(win, '15-settings-control-stage0.png');
      await run(win, `badge('기본 펫').click(); await sleep(100);
        [...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='숨기기').click(); await sleep(100);
        for (const name of ['고양이','부엉이','시바견','아기 용','식물','모닥불']) { card(name).click(); await sleep(80); }
        dialog().scrollTop=0; await sleep(100); scrollDialogTo(document.querySelector('.pet-pick-title')); await sleep(300);`);
      await shot(win, '16-settings-hide-edit.png');
      await run(win, `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='완료').click(); await sleep(200);
        if (card('고양이')) throw Error('hidden pets still shown');
        dialog().scrollTop=0; await sleep(100); scrollDialogTo(document.querySelector('.pet-pick-title')); await sleep(300);`);
      await shot(win, '17-settings-after-hide.png');
      await run(win, `dialog().close(); await sleep(100);`);

      // 휴대폰 웹앱(Electron 없음): 앱 안 떠 있는 카드
      const web = new BrowserWindow(opts);
      await web.loadURL(process.env.CHECK_WEB_URL);
      await run(web, `localStorage.clear(); localStorage.setItem('${compactKey}','false'); localStorage.setItem('${prefsKey}', ${JSON.stringify(saved)});`);
      await web.loadURL(process.env.CHECK_WEB_URL);
      const webOn = await run(web, `await wait(()=>chip('#study','독서'),'no chips'); await sleep(800);
        chip('#study','독서').click();
        await wait(()=>document.querySelector('.float-timer .ft-pet img')?.src,'float pet missing'); await sleep(600);
        return { shown: shown(), float: document.querySelector('.float-timer .ft-name').textContent };`);
      console.log('web reading on', JSON.stringify(webOn));
      await shot(web, '10-web-reading-float.png');
      await run(web, `stop('#study').click(); await wait(()=>shown()==='maomao' && !document.querySelector('.float-timer'),'web not back');
        globalThis.startRest();
        await wait(()=>document.querySelector('.float-timer-rest .ft-pet img')?.src,'rest float pet missing'); await sleep(600);`);
      await shot(web, '11-web-rest-float.png');
      await run(web, `localStorage.removeItem('${restKey}'); localStorage.setItem('${compactKey}','true');`);
      await web.loadURL(process.env.CHECK_WEB_URL);
      await run(web, `await wait(()=>chip('#study','독서'),'no chips'); await sleep(500); globalThis.startRest();
        await wait(()=>document.querySelector('.float-timer-rest.float-timer-compact'),'compact rest float missing'); await sleep(600);
        if (document.querySelector('.float-timer-rest .ft-pet')) throw Error('compact rest float should have no pet');`);
      await shot(web, '12-web-rest-float-compact.png');
      web.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    } finally { win.destroy(); }
  });
}
