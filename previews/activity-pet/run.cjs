// 활동별 펫 확인: node previews/activity-pet/run.cjs
// 실제 PlannerTab·TimerBlock·펫 설정 창을 띄워 활동 펫을 지정하고, 타이머를 켜고 끌 때 메인 화면·팝업·떠 있는 카드·친구 값이
// 어떻게 바뀌는지 previews/activity-pet/*.png로 남긴다. Electron 팝업은 electron/timer-popup.html을 그대로 쓴다.
const fs = require('node:fs'), path = require('node:path');
const here = __dirname, root = path.resolve(here, '..', '..');
if (!process.versions.electron) {
  (async () => {
    const { createServer } = await import('vite'), { default: react } = await import('@vitejs/plugin-react');
    const temporary = path.join(root, '.tmp'); fs.mkdirSync(temporary, { recursive: true });
    const profile = fs.mkdtempSync(path.join(temporary, 'activity-pet-'));
    const mock = path.join(root, 'tests/fixtures/timer-switch-data.jsx');
    const server = await createServer({ configFile: false, root, cacheDir: path.join(profile, 'vite-cache'), plugins: [{
      name: 'preview-private-data', enforce: 'pre', resolveId(source) {
        if (['/features/planner/usePlanner', '/features/planner/useControl', '/features/plans/useDayPlans'].some(s => source.endsWith(s))) return mock;
      },
    }, react()], optimizeDeps: { entries: ['previews/activity-pet/harness.html'] },
    server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/.tmp/**', '**/local-data/**'] } }, clearScreen: false });
    try {
      await server.listen();
      const env = { ...process.env, CHECK_PROFILE: profile, CHECK_URL: `http://127.0.0.1:${server.httpServer.address().port}/previews/activity-pet/harness.html` };
      delete env.ELECTRON_RUN_AS_NODE;
      const child = require('node:child_process').spawn(require('electron'), [__filename], { env, stdio: 'inherit' });
      const timeout = setTimeout(() => child.kill(), 90000);
      process.exitCode = await new Promise((resolve, reject) => { child.once('exit', code => resolve(code ?? 1)); child.once('error', reject); });
      clearTimeout(timeout);
    } finally {
      await server.close();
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
  const run = (win, code) => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
  const helpers = `
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const wait=async(p,msg)=>{const s=Date.now();while(!p()){if(Date.now()-s>8000)throw Error(msg);await sleep(40);}};
    const chip=(sel,name)=>[...document.querySelectorAll(sel+' .act-chip-start')].find(b=>b.textContent===name);
    const stop=sel=>[...document.querySelectorAll(sel+' .timer-btn')].find(b=>b.textContent.includes('정지'));
    const shown=()=>document.getElementById('shown').textContent;
  `;
  // 팝업: 메인 프로세스처럼 일정에서 지금 그림을 골라 timer-popup.html에 보낸다.
  let popup = null, popupPet = undefined;
  ipcMain.handle('check:popup', (_e, data) => { popup = data; popupPet = data.pet; return { ok: true }; });
  ipcMain.on('check:pet', (_e, pet) => { popupPet = pet; });
  ipcMain.on('check:close', () => { popup = null; popupPet = undefined; });
  const popupArt = () => {
    if (!popupPet) return null;
    let entry = popupPet.schedule[0];
    for (const item of popupPet.schedule) if (item.at <= Date.now()) entry = item;
    const art = popupPet.arts[entry.art];
    return art ? { src: art.src, width: art.width } : null;
  };
  const showPopup = async (name) => {
    const start = Date.now();
    while (!popupArt() && Date.now() - start < 8000) await new Promise(r => setTimeout(r, 50));
    const art = popupArt();
    const width = art ? 4 + 20 + 8 + 86 + art.width : 176;
    const win = new BrowserWindow({ show: false, width, height: 128, frame: false, useContentSize: true,
      webPreferences: { preload: path.join(here, 'popup-preload.cjs'), contextIsolation: true, sandbox: false, offscreen: true } });
    await win.loadFile(path.join(root, 'electron', 'timer-popup.html'));
    win.webContents.send('timer:data', { ...popup, pet: art });
    await new Promise(r => setTimeout(r, 600));
    await shot(win, name);
    win.destroy();
    return art;
  };
  app.whenReady().then(async () => {
    const opts = { show: false, width: 1360, height: 1000, webPreferences: { contextIsolation: true, sandbox: false, backgroundThrottling: false, offscreen: true } };
    const win = new BrowserWindow({ ...opts, webPreferences: { ...opts.webPreferences, preload: path.join(here, 'main-preload.cjs') } });
    const top = { x: 0, y: 0, width: 1360, height: 560 };
    try {
      await win.loadURL(process.env.CHECK_URL);
      await run(win, `localStorage.setItem('planer:timer-compact:pet-user','false');
        localStorage.setItem('planer:pet-preferences:pet-user', JSON.stringify({ pet: 'cat', enabled: true }));`);
      await win.loadURL(process.env.CHECK_URL);
      await run(win, helpers + `await wait(()=>chip('#study','강의'),'no chips'); await sleep(400);`);
      await shot(win, '1-before-timer-off.png', top);

      // 펫 설정 창: 강의 → 프리렌, 유튜브 → 웰시코기
      const saved = await run(win, helpers + `
        document.getElementById('open-pet').click();
        await wait(()=>document.querySelector('select[aria-label="강의 펫"]'),'no dialog');
        const choose=(name,v)=>{const s=document.querySelector('select[aria-label="'+name+' 펫"]');s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}));};
        choose('강의','frieren'); choose('유튜브','corgi'); await sleep(300);
        document.querySelector('.pet-activity-section').scrollIntoView();
        await sleep(300);
        return localStorage.getItem('planer:pet-preferences:pet-user');`);
      console.log('saved prefs', saved);
      await shot(win, '2-settings-activity-pets.png');
      await run(win, helpers + `document.querySelector('dialog.pet-dialog').close(); await sleep(200);`);

      // 강의 타이머 시작 → 프리렌
      const studyOn = await run(win, helpers + `chip('#study','강의').click();
        await wait(()=>shown()==='frieren','study pet not shown'); await sleep(800);
        return { shown: shown(), running: document.getElementById('running').textContent, friend: document.getElementById('friend').textContent, nudge: document.getElementById('nudge').textContent };`);
      console.log('study on', JSON.stringify(studyOn));
      await shot(win, '3-study-timer-on-main.png', top);
      const studyArt = await showPopup('4-study-timer-on-popup.png');
      if (!studyArt) throw Error('study popup has no pet');

      // 정지 → 기본 펫(고양이)
      const studyOff = await run(win, helpers + `stop('#study').click();
        await wait(()=>shown()==='cat','default pet not back'); await sleep(600);
        return { shown: shown(), running: document.getElementById('running').textContent, friend: document.getElementById('friend').textContent };`);
      console.log('study off', JSON.stringify(studyOff));
      await shot(win, '5-study-timer-off-main.png', top);

      // 통제(유튜브) 타이머 → 웰시코기, 팝업은 0단계 그림
      const controlOn = await run(win, helpers + `chip('#control','유튜브').click();
        await wait(()=>shown()==='corgi','control pet not shown'); await sleep(800);
        document.getElementById('control').scrollIntoView(); await sleep(200);
        return { shown: shown(), friend: document.getElementById('friend').textContent, nudge: document.getElementById('nudge').textContent };`);
      console.log('control on', JSON.stringify(controlOn));
      await run(win, `window.scrollTo(0,0)`);
      await shot(win, '6-control-timer-on-main.png', top);
      const controlArt = await showPopup('7-control-timer-on-popup.png');
      if (!controlArt) throw Error('control popup has no pet');
      await run(win, helpers + `stop('#control').click(); await wait(()=>shown()==='cat','default pet not back after control');`);

      // 웹앱처럼 Electron이 없을 때: 앱 안 떠 있는 카드
      const web = new BrowserWindow(opts);
      await web.loadURL(process.env.CHECK_URL);
      const webOn = await run(web, helpers + `await wait(()=>chip('#study','강의'),'no chips');
        chip('#study','강의').click();
        await wait(()=>document.querySelector('.float-timer .ft-pet img')?.src,'float pet missing'); await sleep(600);
        return { shown: shown(), float: document.querySelector('.float-timer .ft-name').textContent };`);
      console.log('web on', JSON.stringify(webOn));
      await shot(web, '8-web-float-on.png');
      await run(web, helpers + `stop('#study').click(); await wait(()=>shown()==='cat' && !document.querySelector('.float-timer'),'web not back');`);
      await shot(web, '9-web-float-off.png', top);
      web.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    } finally { win.destroy(); }
  });
}
