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
      const run = code => win.webContents.executeJavaScript(code, true);
      await run(`(async () => {
        window.waitFor = async (predicate, label = '') => {
          const start = Date.now();
          while (!predicate()) {
            if (Date.now() - start > 6000) throw Error('화면 대기 시간 초과 ' + label + '\\n' + document.body.innerText);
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
      await run(`(async () => {
        button('음악 공부').focus(); button('음악 공부').click();
        const dialog = () => document.querySelector('.music-study[open]');
        await waitFor(dialog);
        const search = dialog().querySelector('input');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, '뱀프');
        search.dispatchEvent(new Event('input', { bubbles: true }));
        await waitFor(() => dialog().querySelectorAll('li').length === 1);
        button('뱀프').click();
        await waitFor(() => dialog().querySelector('h3')?.textContent === '뱀프');
        button('닫기').click();
        await waitFor(() => !dialog());
        if (document.activeElement !== button('음악 공부')) throw Error('공부 창을 닫았을 때 초점이 돌아오지 않았어요.');
      })()`);
      if (!phone) {
        await run("button('데이터 폴더').click()");
        await run("button('다시 불러오기').click(); waitFor(() => document.body.innerText.includes('시리즈 1개를 불러왔어요.'))");
        assert.equal(opened, 1);
      }
      await run("document.querySelector('.music-actions a').click()");
      assert.equal(external, 'https://music.youtube.com/search?q=Miles+Davis+Blue+in+Green');
      await run(`(async () => {
        const row = [...document.querySelectorAll('.music-preview-row, .music-preview .music-history-row')]
          .find(row => row.textContent.includes('브레멘'));
        const before = JSON.stringify(musicFixtureStats.days());
        row.click();
        const preview = () => document.querySelector('.music-preview .music-card');
        await waitFor(() => preview()?.querySelector('h3')?.textContent === '브레멘');
        if (!row.textContent.includes('되풀이되는 반주 위에') || !row.textContent.includes('피아노로 잔잔한 여운'))
          throw Error('곡을 열기 전에 짧은 소개가 보여야 해요.');
        if (JSON.stringify(musicFixtureStats.days()) !== before || musicFixtureStats.reviews().find(r => r.id === 'bremen').rating)
          throw Error('곡을 펼칠 때 카드나 별점이 바뀌었어요.');
        const summary = text => [...preview().querySelectorAll('summary')].find(item => item.textContent === text);
        summary('곡 상세').click();
        for (const name of ['아티스트 배경', '곡의 배경', '감상 해석', '귀로 확인할 포인트']) summary(name).click();
        if (preview().querySelectorAll('details[open] .music-sources a').length !== 4
            || !preview().textContent.includes('해석에 참고한 자료')) throw Error('상세의 구역과 출처가 빠졌어요.');
        button('도미넌트').focus(); button('도미넌트').click();
        const lesson = () => document.querySelector('.music-study[open] .music-lesson');
        await waitFor(() => lesson()?.textContent.includes('G7 → C'), '도미넌트 용어');
        if (lesson().querySelectorAll('dt').length !== 3) throw Error('뜻, 역할, 듣는 방법을 각각 안내해야 해요.');
        if (document.querySelector('.music-study').scrollWidth > document.querySelector('.music-study').clientWidth)
          throw Error('음악 공부 창에 가로 넘침이 있어요.');
        button('예시 듣기').click();
        await waitFor(() => button('재생 멈추기'), '예시 시작');
        await waitFor(() => button('예시 듣기'), '예시 종료');
        if (lesson().querySelector('[role=alert]')) throw Error('소리 예시 재생 실패');
        button('닫기').click();
        await waitFor(() => !document.querySelector('.music-study'), '도미넌트 창 닫기');
        if (document.activeElement !== button('도미넌트')) throw Error('눌렀던 용어로 초점이 돌아오지 않았어요.');
        button('E9').click();
        await waitFor(() => lesson()?.textContent.includes('솔♯'), 'E9 코드');
        button('닫기').click();
        await waitFor(() => !document.querySelector('.music-study'), 'E9 창 닫기');
        const stars = () => preview().querySelector('[aria-label="3점"]');
        await waitFor(() => !stars().disabled);
        stars().click();
        await waitFor(() => stars().getAttribute('aria-pressed') === 'true' && !stars().disabled);
        const note = preview().querySelector('input');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(note, '긴장이 풀리는 순간이 좋아요.');
        note.dispatchEvent(new Event('input', { bubbles: true }));
        preview().querySelector('button[type=submit]').click();
        await waitFor(() => musicFixtureStats.reviews().find(r => r.id === 'bremen').note === '긴장이 풀리는 순간이 좋아요.');
        if (!row.textContent.includes('3점') || JSON.stringify(musicFixtureStats.days()) !== before)
          throw Error('미리 평가해도 오늘과 지난 카드를 그대로 두어야 해요.');
      })()`);
      assert.equal(await run('document.documentElement.scrollWidth <= innerWidth'), true);
      if (process.env.PLANER_MUSIC_SHOT) {
        win.showInactive();
        await new Promise(resolve => setTimeout(resolve, 300));
        fs.writeFileSync(path.join(process.env.PLANER_MUSIC_SHOT, phone ? 'music-phone.png' : 'music-pc.png'),
          (await win.webContents.capturePage()).toPNG());
      }
      await run("document.querySelector('.music-history .music-history-row').click(); waitFor(() => document.querySelector('.music-history h3')?.textContent === 'Peace Piece' && document.querySelector('.music-history [aria-label=\"4점\"]').getAttribute('aria-pressed') === 'true')");
      assert.equal(await run("document.querySelector('.music-history').textContent.includes('이전에 ‘좋았어요’를 남겼어요.')"), true);
      await run(`(async () => {
        const archived = document.querySelector('.music-history .music-card');
        if (archived.querySelector('.music-intro')) throw Error('이전에는 상세 설명이 없었어요.');
        const before = JSON.stringify(musicFixtureStats.days());
        musicFixtureStats.reloadDetails();
        await waitFor(() => archived.querySelector('.music-intro'));
        archived.querySelector('.music-details > summary').click();
        const sections = [...archived.querySelectorAll('.music-detail-section summary')];
        if (!sections.some(summary => summary.textContent === '아침에 읽었던 이야기')) throw Error('예전 이야기 누락');
        sections.find(summary => summary.textContent === '귀로 확인할 포인트').click();
        if (!archived.textContent.includes('새 듣기 포인트') || JSON.stringify(musicFixtureStats.days()) !== before
            || archived.querySelector('[aria-label="4점"]').getAttribute('aria-pressed') !== 'true')
          throw Error('상세를 갱신해도 이전 카드에는 같은 평가가 남아야 해요.');
      })()`);
      await run("button('휴식').click(); waitFor(() => !document.querySelector('.music-gallery'))");
      win.destroy();
    }
    console.log('음악 갤러리 PC·폰 화면, 곡 상세·출처, 용어 이동·검색·재생, 기존 카드·별점·한 줄 평과 외부 링크 통과');
    app.exit(0);
  }).catch(error => { console.error(error); app.exit(1); });
}
