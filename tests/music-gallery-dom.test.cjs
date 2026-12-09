const assert = require('node:assert/strict');
const fs = require('node:fs');
const { once } = require('node:events');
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
      win.webContents.setWindowOpenHandler(({ url, frameName }) =>
        ({ action: url === 'about:blank' && frameName === 'planner-music-detail' ? 'allow' : 'deny' }));
      win.webContents.on('did-create-window', child => {
        child.webContents.setWindowOpenHandler(({ url }) => { external = url; return { action: 'deny' }; });
      });
      await win.loadURL(process.env.MUSIC_TEST_URL + (phone ? '?music&phone' : '?music'));
      const run = code => win.webContents.executeJavaScript(code, true);
      const helpers = `
        window.waitFor = async (predicate, label = '') => {
          const start = Date.now();
          while (!predicate()) {
            if (Date.now() - start > 6000) throw Error('화면 대기 시간 초과 ' + label + '\\n' + document.body.innerText);
            await new Promise(resolve => setTimeout(resolve, 20));
          }
        };
        window.button = text => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text);
        window.fill = (input, text) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, text);
          input.dispatchEvent(new Event('input', { bubbles: true }));
        };
        void 0;
      `;
      await run(helpers);
      await run(`(async () => {
        await waitFor(() => button('음악')); button('음악').click();
        await waitFor(() => document.querySelector('.music-featured strong')?.textContent === 'Blue in Green');
      })()`);
      assert.equal(await run("document.querySelector('.music-featured .music-series').textContent"), '재즈 탐구');
      assert.equal(await run("!!button('데이터 폴더')"), !phone);
      assert.equal(await run("!!button('다시 불러오기')"), !phone);
      assert.equal(await run('document.documentElement.scrollWidth <= innerWidth'), true);
      await run(`(async () => {
        button('음악 공부').click();
        await waitFor(() => document.querySelector('.music-study'));
        if (document.querySelector('dialog')) throw Error('음악 공부는 같은 화면에서 열려야 해요.');
        const study = document.querySelector('.music-study');
        if (!study.querySelector('[aria-label="용어"]') || !study.querySelector('[aria-label="코드"]'))
          throw Error('용어와 코드 카드가 각각 있어야 해요.');
        for (const removed of ['샘플링', '즉흥연주', '바탕음', '리프']) {
          fill(study.querySelector('input'), removed);
          await waitFor(() => study.querySelector('[role=status]') && !study.querySelector('.music-study-tile'));
        }
        fill(study.querySelector('input'), '뱀프');
        await waitFor(() => study.querySelectorAll('.music-study-tile').length === 1);
        study.querySelector('.music-study-tile').click();
        await waitFor(() => study.querySelector('h3')?.textContent === '뱀프');
        button('음악 갤러리').click();
        await waitFor(() => !document.querySelector('.music-study'));
      })()`);
      if (!phone) {
        await run("button('데이터 폴더').click()");
        await run("button('다시 불러오기').click(); waitFor(() => document.body.innerText.includes('시리즈 1개를 불러왔어요.'))");
        assert.equal(opened, 1);
      }

      const detailWindow = async selector => {
        const after = once(win.webContents, 'did-create-window');
        await run(selector + '.click()');
        const [child] = await after;
        if (child.webContents.isLoading()) await once(child.webContents, 'did-finish-load');
        const childRun = code => child.webContents.executeJavaScript(code, true);
        await childRun(helpers);
        await childRun('waitFor(() => document.querySelector(".music-card"))');
        return { child, childRun };
      };
      const before = await run('JSON.stringify(musicFixtureStats.days())');
      const tile = "[...document.querySelectorAll('.music-preview .music-song-tile')].find(tile => tile.textContent.includes('브레멘'))";
      const tileText = await run(tile + '.textContent');
      assert.match(tileText, /되풀이되는 반주 위에/);
      assert.doesNotMatch(tileText, /피아노로 잔잔한 여운/);
      const song = await detailWindow(tile);
      assert.equal(await song.childRun("document.querySelector('.music-card h1').textContent"), '브레멘');
      await song.childRun(`(async () => {
        const detail = document.querySelector('.music-card');
        if (detail.querySelector('details') || detail.querySelectorAll('.music-details .music-sources a').length !== 4
            || !detail.textContent.includes('해석에 참고한 자료')) throw Error('상세 구역과 출처가 처음부터 보여야 해요.');
        if (getComputedStyle(detail).display !== 'grid') throw Error('상세 창에 앱 스타일이 빠졌어요.');
        detail.querySelector('.music-detail-header a').click();
        button('도미넌트').click();
        const lesson = () => document.querySelector('.music-study .music-lesson');
        await waitFor(() => lesson()?.textContent.includes('G7 → C'), '도미넌트 용어');
        if (lesson().querySelectorAll('dt').length !== 3) throw Error('뜻, 역할, 듣는 방법을 각각 안내해야 해요.');
        button('예시 듣기').click();
        await waitFor(() => button('재생 멈추기'), '예시 시작');
        await waitFor(() => button('예시 듣기'), '예시 종료');
        if (lesson().querySelector('[role=alert]')) throw Error('소리 예시 재생 실패');
        button('← 곡 상세').click();
        await waitFor(() => button('E9'));
        button('E9').click();
        await waitFor(() => lesson()?.textContent.includes('솔♯'), 'E9 코드');
        button('← 곡 상세').click();
        const stars = () => document.querySelector('[aria-label="3.5점"]');
        await waitFor(() => stars() && !stars().disabled);
        stars().click();
        await waitFor(() => stars().getAttribute('aria-pressed') === 'true' && !stars().disabled);
        fill(document.querySelector('.music-note input'), '긴장이 풀리는 순간이 좋아요.');
        button('저장').click();
      })()`);
      assert.match(external, /^https:\/\/music\.youtube\.com\//);
      await run(`waitFor(() => musicFixtureStats.reviews().find(r => r.id === 'bremen').note === '긴장이 풀리는 순간이 좋아요.')`);
      assert.match(await run(tile + '.textContent'), /3\.5점/);
      assert.equal(await run('JSON.stringify(musicFixtureStats.days())'), before);
      assert.equal(await run('document.documentElement.scrollWidth <= innerWidth'), true);
      const closedSong = once(song.child, 'closed');
      await song.childRun("button('닫기').click()").catch(error => { if (!song.child.isDestroyed()) throw error; });
      await closedSong;

      const history = await detailWindow("document.querySelector('.music-history .music-song-tile')");
      await history.childRun(`waitFor(() => document.querySelector('[aria-label="4점"]')?.getAttribute('aria-pressed') === 'true')`);
      assert.equal(await history.childRun("document.querySelector('.music-card h1').textContent"), 'Peace Piece');
      assert.equal(await history.childRun("document.querySelector('.music-card').textContent.includes('이전에 ‘좋았어요’를 남겼어요.')"), true);
      assert.equal(await history.childRun("document.querySelector('.music-details').textContent.includes('아티스트 배경')"), false);
      await run('musicFixtureStats.reloadDetails()');
      await history.childRun("waitFor(() => document.querySelector('.music-details').textContent.includes('아침에 읽었던 이야기'))");
      assert.equal(await history.childRun("document.querySelector('.music-details').textContent.includes('새 듣기 포인트')"), true);
      assert.equal(await history.childRun("document.querySelector('[aria-label=\"4점\"]').getAttribute('aria-pressed')"), 'true');
      assert.equal(await run('JSON.stringify(musicFixtureStats.days())'), before);
      const closedHistory = once(history.child, 'closed');
      await run("button('휴식').click(); waitFor(() => !document.querySelector('.music-gallery'))");
      await closedHistory;
      win.destroy();
    }
    console.log('음악 갤러리 PC·폰 화면, 곡 상세·출처, 용어 이동·검색·재생, 기존 카드·별점·한 줄 평과 외부 링크 통과');
    app.exit(0);
  }).catch(error => { console.error(error); app.exit(1); });
}
