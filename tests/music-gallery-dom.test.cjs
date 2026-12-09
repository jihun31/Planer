const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const fixture = 'tests/fixtures/media-tab.html';

if (!process.versions.electron) {
  (async () => {
    const { createServer } = await import('vite');
    const { default: react } = await import('@vitejs/plugin-react');
    const root = path.resolve(__dirname, '..');
    const tmp = path.join(root, '.tmp');
    fs.mkdirSync(tmp, { recursive: true });
    const profile = fs.mkdtempSync(path.join(tmp, 'music-dom-'));
    const server = await createServer({ configFile: false, root, plugins: [react()], cacheDir: path.join(profile, 'vite'),
      optimizeDeps: { entries: [fixture] }, server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/.tmp/**'] } } });
    try {
      await server.listen();
      const env = { ...process.env, MUSIC_TEST_PROFILE: profile,
        MUSIC_TEST_URL: 'http://127.0.0.1:' + server.httpServer.address().port + '/' + fixture };
      delete env.ELECTRON_RUN_AS_NODE;
      const child = require('node:child_process').spawn(require('electron'), [__filename], { env, stdio: 'inherit' });
      const timer = setTimeout(() => child.kill(), 60000);
      try { process.exitCode = await new Promise((resolve, reject) => {
        child.once('exit', code => resolve(code ?? 1)); child.once('error', reject);
      }); } finally { clearTimeout(timer); }
    } finally {
      await server.close();
      if (path.dirname(profile) === tmp && path.basename(profile).startsWith('music-dom-'))
        fs.rmSync(profile, { recursive: true, force: true });
    }
  })().catch(error => { console.error(error); process.exitCode = 1; });
} else {
  const { app, BrowserWindow, ipcMain } = require('electron');
  const { readMusicFiles } = require('../electron/music-files.cjs');
  const profile = process.env.MUSIC_TEST_PROFILE;
  app.setPath('userData', profile);
  app.disableHardwareAcceleration();
  app.on('window-all-closed', () => {});
  app.whenReady().then(async () => {
    const folder = path.join(profile, 'music');
    fs.mkdirSync(folder);
    fs.copyFileSync(path.join(__dirname, 'fixtures/jazz.json'), path.join(folder, 'jazz.json'));
    ipcMain.handle('music:read', async () => ({ files: await readMusicFiles(folder) }));
    let opened = 0;
    ipcMain.handle('music:open-folder', () => { opened++; return true; });
    for (const phone of [false, true]) {
      const win = new BrowserWindow({ show: false, width: phone ? 390 : 1080, height: 820,
        webPreferences: { contextIsolation: true, backgroundThrottling: false,
          preload: phone ? undefined : path.resolve(__dirname, '../electron/preload.cjs') } });
      let external;
      win.webContents.setWindowOpenHandler(({ url }) => { external = url; return { action: 'deny' }; });
      await win.loadURL(process.env.MUSIC_TEST_URL + (phone ? '?music&phone' : '?music'));
      const run = code => win.webContents.executeJavaScript(code);
      await run(`(async () => {
        window.waitFor = async predicate => {
          const start = Date.now();
          while (!predicate()) {
            if (Date.now() - start > 6000) throw Error('화면 대기 시간 초과: ' + document.body.innerText);
            await new Promise(resolve => setTimeout(resolve, 20));
          }
        };
        window.button = text => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text);
        await waitFor(() => button('음악')); button('음악').click();
        await waitFor(() => document.querySelector('.music-card h3')?.textContent === 'Blue in Green');
      })()`);
      assert.equal(await run("document.querySelector('.music-series').textContent"), '재즈 탐구 · 2번째 곡');
      assert.equal(await run("!!button('데이터 폴더')"), !phone);
      assert.equal(await run("!!button('다시 불러오기')"), !phone);
      assert.equal(await run('document.documentElement.scrollWidth <= innerWidth'), true);
      if (!phone) {
        await run("button('데이터 폴더').click()");
        await run("button('다시 불러오기').click(); waitFor(() => document.body.innerText.includes('시리즈 1개를 불러왔어요.'))");
        assert.equal(opened, 1);
      }
      await run("document.querySelector('.music-actions a').click()");
      assert.equal(external, 'https://music.youtube.com/search?q=Miles+Davis+Blue+in+Green');
      await run("document.querySelector('.music-actions [aria-pressed]').click(); waitFor(() => document.querySelector('.music-actions [aria-pressed=true]'))");
      if (process.env.PLANER_MUSIC_SHOT) {
        win.showInactive();
        await new Promise(resolve => setTimeout(resolve, 300));
        fs.writeFileSync(path.join(process.env.PLANER_MUSIC_SHOT, phone ? 'music-phone.png' : 'music-pc.png'),
          (await win.webContents.capturePage()).toPNG());
      }
      await run("document.querySelector('.music-history-row').click(); waitFor(() => document.querySelector('.music-history h3')?.textContent === 'Peace Piece')");
      await run("button('휴식').click(); waitFor(() => !document.querySelector('.music-gallery'))");
      win.destroy();
    }
    console.log('음악 갤러리 PC·폰 화면, 폴더 읽기, 반응, 지난 카드와 외부 링크 통과');
    app.exit(0);
  }).catch(error => { console.error(error); app.exit(1); });
}
