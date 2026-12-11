const assert = require('node:assert/strict');
const fs = require('node:fs');
const { once } = require('node:events');
const path = require('node:path');

const { runDomTest } = require('./helpers/dom-harness.cjs');

runDomTest(__filename, { fixture: 'tests/fixtures/media-tab.html', timeout: 60000, load: false }, async ({ app, profile, url }) => {
  const { BrowserWindow, ipcMain } = require('electron');
  const { readMusicFiles } = require('../electron/music-files.cjs');
  app.on('window-all-closed', () => {});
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
      ({ action: url === 'about:blank' && frameName === 'planner-music-detail' ? 'allow' : 'deny',
        overrideBrowserWindowOptions: { show: false } }));
    win.webContents.on('did-create-window', child => {
      child.webContents.setWindowOpenHandler(({ url }) => { external = url; return { action: 'deny' }; });
    });
    await win.loadURL(url + (phone ? '?music&phone' : '?music'));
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
      if (!study.querySelector('[aria-label="처음부터 차근차근"]')
          || !study.querySelector('[aria-label="용어"]') || !study.querySelector('[aria-label="코드"]'))
        throw Error('기초 커리큘럼, 용어, 코드 카드가 각각 있어야 해요.');
      const chordTiles = () => [...study.querySelectorAll('[aria-label="코드"] .music-study-tile strong')].map(t => t.textContent);
      if (chordTiles().join() !== '코드') throw Error('목록에는 코드 카드 하나만 있어야 해요: ' + chordTiles());
      study.querySelector('[aria-label="코드"] .music-study-tile').click();
      await waitFor(() => study.querySelector('h4'), '코드 모아보기');
      const groups = [...study.querySelectorAll('h4')].map(h => h.textContent).join();
      if (groups !== '장·단화음,7화음,9화음,기타') throw Error('코드 갈래가 달라요: ' + groups);
      button('Dmaj7').click();
      await waitFor(() => study.querySelector('h3')?.textContent === 'Dmaj7', '코드 설명');
      button('다른 코드 보기 →').click();
      await waitFor(() => study.querySelector('h4'));
      button('← 음악 공부 목록').click();
      await waitFor(() => study.querySelector('input'));
      fill(study.querySelector('input'), 'Dmaj7');
      await waitFor(() => chordTiles().includes('Dmaj7'), '코드 검색');
      fill(study.querySelector('input'), '파워 코드');
      await waitFor(() => study.querySelector('[aria-label="용어"] strong')?.textContent === '파워 코드', '시리즈 공부 카드');
      for (const removed of ['샘플링', '즉흥연주', '바탕음', '리프']) {
        fill(study.querySelector('input'), removed);
        await waitFor(() => study.querySelector('[role=status]') && !study.querySelector('.music-study-tile'));
      }
      fill(study.querySelector('input'), '뱀프');
      await waitFor(() => study.querySelectorAll('.music-study-tile').length >= 1);
      [...study.querySelectorAll('.music-study-tile')].find(t => t.querySelector('strong').textContent === '뱀프').click();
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
      const headings = [...detail.querySelectorAll('.music-detail-section h2')].map(h => h.textContent);
      if (detail.querySelector('details') || detail.querySelector('.music-sources')
          || JSON.stringify(headings) !== JSON.stringify(['아티스트 소개', '곡 소개', '감상 이야기', '귀로 따라 듣기'])
          || detail.textContent.includes('해석에 참고한 자료'))
        throw Error('출처와 배경 표현 없이 새 상세 구역이 보여야 해요: ' + headings.join(', '));
      if (getComputedStyle(detail).display !== 'grid') throw Error('상세 창에 앱 스타일이 빠졌어요.');
      detail.querySelector('.music-detail-header a').click();
      button('도미넌트').click();
      const lesson = () => document.querySelector('.music-study .music-lesson');
      await waitFor(() => lesson()?.textContent.includes('G7 → C'), '도미넌트 용어');
      if (lesson().querySelectorAll('dt').length !== 3) throw Error('세 가지 안내 항목이 있어야 해요.');
      if (lesson().querySelectorAll('.music-example-row').length < 2) throw Error('비교 재생 예시가 2개 이상 있어야 해요.');
      const playButton = lesson().querySelector('.music-example-row button');
      let started = false;
      const playback = new MutationObserver(() => {
        started ||= playButton.textContent.trim() === '재생 멈추기';
      });
      playback.observe(playButton, { childList: true, characterData: true, subtree: true });
      try {
        playButton.click();
        await waitFor(() => started, '예시 시작');
      } finally {
        playback.disconnect();
      }
      await waitFor(() => !button('재생 멈추기'), '예시 종료');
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

    const merged = await detailWindow(
      "[...document.querySelectorAll('.music-preview .music-song-tile')].find(tile => tile.textContent.includes('리라이트'))");
    external = '';
    await merged.childRun(`(async () => {
      const headings = () => [...document.querySelectorAll('.music-detail-section h2')].map(h => h.textContent).join();
      if (headings() !== '아티스트 소개,곡 이야기,귀로 따라 듣기') throw Error('새 형식 구역이 달라요: ' + headings());
      const story = document.querySelectorAll('.music-detail-section .music-story')[1].textContent;
      if (story !== '녹음과 발매를 설명하는 예시예요.\\n\\n반주가 같은 자리로 돌아오는 듯하다는 감상이에요.')
        throw Error('곡 이야기가 합쳐지지 않았어요: ' + story);
      button('파워 코드').click();
      await waitFor(() => document.querySelector('.music-lesson h3')?.textContent === '파워 코드', '시리즈 카드 열기');
      if (document.querySelectorAll('.music-lesson dt').length !== 1) throw Error('적은 항목만 보여야 해요.');
      if (!document.querySelector('.music-example-row')?.textContent.includes('E → E5')) throw Error('코드 예시가 없어요.');
      button('← 곡 상세').click();
      await waitFor(() => button('C#m'));
      button('C#m').click();
      await waitFor(() => document.querySelector('.music-lesson h3')?.textContent === 'C#m', '코드 바로 열기');
      button('← 곡 상세').click();
      await waitFor(() => document.querySelector('.music-detail-header'));
      [...document.querySelectorAll('.music-detail-header a')].find(a => a.textContent.startsWith('가사 보기')).click();
    })()`);
    assert.equal(external, 'https://namu.wiki/w/Re:Re:#s-5');
    assert.equal(await merged.childRun('document.documentElement.scrollWidth <= innerWidth'), true);
    const closedMerged = once(merged.child, 'closed');
    await merged.childRun("button('닫기').click()").catch(error => { if (!merged.child.isDestroyed()) throw error; });
    await closedMerged;

    const history = await detailWindow("document.querySelector('.music-history .music-song-tile')");
    await history.childRun(`waitFor(() => document.querySelector('[aria-label="4점"]')?.getAttribute('aria-pressed') === 'true')`);
    assert.equal(await history.childRun("document.querySelector('.music-card h1').textContent"), 'Peace Piece');
    assert.equal(await history.childRun("document.querySelector('.music-card').textContent.includes('이전에 ‘좋았어요’를 남겼어요.')"), true);
    assert.equal(await history.childRun("document.querySelector('.music-details').textContent.includes('아티스트 소개')"), false);
    await run('musicFixtureStats.reloadDetails()');
    await history.childRun("waitFor(() => document.querySelector('.music-details').textContent.includes('새 듣기 포인트'))");
    assert.equal(await history.childRun("document.querySelector('.music-details').textContent.includes('아침에 읽었던 이야기')"), false);
    assert.equal(await history.childRun("document.querySelector('[aria-label=\"4점\"]').getAttribute('aria-pressed')"), 'true');
    assert.equal(await run('JSON.stringify(musicFixtureStats.days())'), before);
    const closedHistory = once(history.child, 'closed');
    if (phone) {
      await history.childRun("button('닫기').click()").catch(error => { if (!history.child.isDestroyed()) throw error; });
      await closedHistory;
      // 인라인(웹앱) 모드에서 코드 설명 뒤로가기 시 곡 상세로 복귀, 한 번 더 뒤로가기 시 갤러리로 복귀
      await run(`(async () => {
        const origOpen = window.open;
        window.open = () => null;
        try {
          ${tile}.click();
          await waitFor(() => document.querySelector('.music-card h1')?.textContent === '브레멘');
          button('도미넌트').click();
          await waitFor(() => document.querySelector('.music-lesson h3')?.textContent === '도미넌트');
          window.history.back();
          await waitFor(() => document.querySelector('.music-card h1')?.textContent === '브레멘');
          window.history.back();
          await waitFor(() => !document.querySelector('.music-card') && document.querySelector('.music-featured'));
        } finally { window.open = origOpen; }
      })()`);
      await run("button('매체').click(); waitFor(() => !document.querySelector('.music-gallery'))");
    } else {
      await run("button('매체').click(); waitFor(() => !document.querySelector('.music-gallery'))");
      await closedHistory;
    }
    win.destroy();
  }
  return '음악 갤러리 PC·폰 화면, 곡 상세·출처, 용어 이동·검색·재생, 기존 카드·별점·한 줄 평과 외부 링크 통과';
});
