'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { runDomTest } = require('./helpers/dom-harness.cjs');

runDomTest(__filename, { fixture: 'tests/fixtures/media-tab.html', timeout: 45000, load: false }, async ({ app, profile, url }) => {
  const { BrowserWindow, ipcMain } = require('electron');
  const { createGalleryStore, registerGalleryIpc } = require('../electron/gallery-store.cjs');

  const galleryDir = path.join(profile, 'gallery');
  const galleryUrl = pathToFileURL(path.join(__dirname, '../electron/gallery.html')).href;
  const { createGalleryView } = require('../electron/gallery-view.cjs');

  // 1x1 유효 PNG
  const SAMPLE_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2m8AAAAASUVORK5CYII=',
    'base64',
  );

  app.on('window-all-closed', event => event.preventDefault());
  const store = createGalleryStore(galleryDir);
  let galleryWin = null;
  const view = createGalleryView(store);
  const fromGallery = event => event.sender === view.contents()
    || (!!galleryWin && !galleryWin.isDestroyed() && event.sender === galleryWin.webContents);
  registerGalleryIpc({
    ipcMain,
    shell: { openPath: async () => '' },
    fromGallery,
    store,
  });

  // 1) 앱 화면의 여가 › 작품: webview에 갤러리가 갤러리 preload로 붙고, 앱과 같은 CSP에서도 목록이 뜬다.
  assert.equal(view.url, galleryUrl);
  const appWin = new BrowserWindow({
    show: false,
    width: 1100,
    height: 760,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, webviewTag: true },
  });
  view.attach(appWin);
  const waitFor = async (predicate, label) => {
    const start = Date.now();
    while (!(await predicate())) {
      if (Date.now() - start > 10000) throw new Error(label + ' timed out');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  };
  const app$ = code => appWin.webContents.executeJavaScript(code);
  const guest$ = code => view.contents().executeJavaScript(code);
  await appWin.loadURL(url + '?gallery=' + encodeURIComponent(view.url));
  await app$(`localStorage.removeItem('planer.media.mode')`);
  await waitFor(() => app$(`!!document.querySelector('.media-mode')`), 'leisure screen');
  // index.html과 같은 제한(frame-src·object-src 'none')을 걸어도 webview는 열려야 한다.
  const csp = /(frame-src[^;]*; object-src[^;]*)/.exec(fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8'))[1];
  await app$(`{const meta=document.createElement('meta');meta.httpEquiv='Content-Security-Policy';meta.content=${JSON.stringify(csp)};document.head.append(meta);
    [...document.querySelectorAll('.media-mode button')].find(item=>item.textContent==='작품').click();}`);
  await waitFor(() => view.contents() && !view.contents().isLoading(), 'gallery webview');
  const empty = () => guest$(`!!window.galleryAPI && !document.getElementById('gallery-empty').hidden`);
  await waitFor(empty, 'empty gallery in the app');
  const box = await app$(`(()=>{const r=document.querySelector('webview.media-works').getBoundingClientRect();return {width:r.width,height:r.height};})()`);
  assert.ok(box.width > 600 && box.height >= 460, 'webview size: ' + JSON.stringify(box));
  // 다른 탭에 갔다 오면(화면 숨김) 같은 갤러리가 그대로 남는다.
  const first = view.contents();
  await app$(`document.getElementById('root').style.display='none'`);
  await app$(`document.getElementById('root').style.display=''`);
  assert.equal(view.contents(), first);
  await waitFor(empty, 'gallery after hiding the screen');
  // 매체로 바꾸면 webview가 사라지고, 다시 작품을 누르면 새로 붙는다.
  const press = label => app$(`[...document.querySelectorAll('.media-mode button')].find(item=>item.textContent==='${label}').click()`);
  await press('매체');
  await waitFor(() => view.contents() === null, 'webview detach');
  await press('작품');
  await waitFor(() => view.contents() && !view.contents().isLoading(), 'webview attaches again');
  await waitFor(empty, 'gallery again');
  appWin.destroy();
  await waitFor(() => view.contents() === null, 'webview closes with the window');

  // 2) Claude가 JSON에 직접 샘플 작품과 표지 이미지를 넣어 둔 상태를 준비
  fs.mkdirSync(path.join(galleryDir, 'covers'), { recursive: true });
  fs.writeFileSync(path.join(galleryDir, 'covers', 'dune-1.png'), SAMPLE_PNG);
  fs.writeFileSync(
    path.join(galleryDir, 'works.json'),
    JSON.stringify(
      {
        version: 1,
        updatedAt: '2026-12-02T04:00:00.000Z',
        works: [
          {
            id: 'dune-1',
            type: 'book',
            title: '듄 1',
            creator: '프랭크 허버트',
            year: 1965,
            cover: 'covers/dune-1.png',
            status: 'done',
            rating: 4,
            progress: '완독',
            memo: 'Claude가 JSON에 직접 넣은 샘플 작품',
            createdAt: '2026-12-02T04:00:00.000Z',
            updatedAt: '2026-12-02T04:00:00.000Z',
          },
        ],
      },
      null,
      2,
    ),
    'utf8',
  );

  // 3) 갤러리 페이지의 동작은 창 하나에 직접 띄워 확인한다
  galleryWin = new BrowserWindow({
    show: false,
    width: 1120,
    height: 780,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      preload: path.join(__dirname, '../electron/gallery-preload.cjs'),
    },
  });
  galleryWin.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) console.error('[gallery console]', message);
  });
  await galleryWin.loadURL(galleryUrl);

  const firstPass = await galleryWin.webContents.executeJavaScript(`(async () => {
    const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
    const wait = async (fn, label = 'Gallery UI') => {
      const start = Date.now();
      while (!fn()) {
        if (Date.now() - start > 7000) throw new Error(label + ' timed out');
        await new Promise(r => setTimeout(r, 25));
      }
    };
    const cards = () => [...document.querySelectorAll('.work-card')];
    await wait(() => cards().length === 1 && document.querySelector('.work-cover-img'), 'initial sample load');
    assert(cards()[0].textContent.includes('듄 1'), 'JSON sample work not shown');
    assert(document.querySelector('.work-cover-img').src.startsWith('data:image/png;base64,'), 'Cover image not loaded');

    // 페이지에서 새 작품 직접 추가 (표지 드롭 포함)
    document.getElementById('add-work-btn').click();
    await wait(() => !document.getElementById('work-modal').hidden, 'open add modal');
    document.getElementById('field-type').value = 'movie';
    document.getElementById('field-type').dispatchEvent(new Event('change'));
    document.getElementById('field-title').value = '인터스텔라';
    document.getElementById('field-creator').value = '크리스토퍼 놀란';
    document.getElementById('field-year').value = '2014';
    document.querySelector('#status-picker [data-status="in_progress"]').click();
    document.querySelector('.star-btn[data-value="5"]').click();
    document.getElementById('field-progress').value = '1시간 20분까지';
    document.getElementById('field-memo').value = '우주와 음악이 웅장하다.';

    // 표지 파일 드롭 시뮬레이션
    const pngBytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2m8AAAAASUVORK5CYII='), c => c.charCodeAt(0));
    const file = new File([pngBytes], 'interstellar.png', { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    document.getElementById('cover-dropzone').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await wait(() => !document.getElementById('cover-preview').hidden, 'cover drop preview');

    document.getElementById('save-work-btn').click();
    await wait(() => document.getElementById('work-modal').hidden && cards().length === 2, 'save new work');

    // 필터 테스트: 영화만 보기
    document.querySelector('[data-type-filter="movie"]').click();
    await wait(() => cards().length === 1 && cards()[0].textContent.includes('인터스텔라'), 'movie filter');
    // 상태 필터 테스트: 다 봄 -> 영화 중 다 봄은 0개
    document.querySelector('[data-status-filter="done"]').click();
    await wait(() => cards().length === 0 && !document.getElementById('gallery-empty').hidden, 'empty filter');
    // 전체로 복구
    document.querySelector('[data-type-filter="all"]').click();
    document.querySelector('[data-status-filter="all"]').click();
    await wait(() => cards().length === 2, 'reset filters');

    // 상태순 정렬: 다 봄(듄 1)과 보는 중(인터스텔라)의 순서가 양방향으로 바뀐다.
    const sortBy = value => {
      const select = document.getElementById('sort-select');
      select.value = value;
      select.dispatchEvent(new Event('change'));
    };
    const order = () => cards().map(c => c.dataset.status).join();
    sortBy('status-done');
    assert(order() === 'done,in_progress', 'Status sort (done first) failed: ' + order());
    sortBy('status-planned');
    assert(order() === 'in_progress,done', 'Status sort (planned first) failed: ' + order());
    sortBy('updated');

    // 기존 작품 수정 (인터스텔라 상태를 다 봄으로 변경)
    cards().find(c => c.textContent.includes('인터스텔라')).click();
    await wait(() => !document.getElementById('work-modal').hidden, 'open edit modal');
    document.querySelector('#status-picker [data-status="done"]').click();
    document.getElementById('field-progress').value = '완주';
    document.getElementById('save-work-btn').click();
    await wait(() => document.getElementById('work-modal').hidden, 'save edit modal close');
    await wait(() => cards().find(c => c.textContent.includes('인터스텔라'))?.dataset.status === 'done', 'edited card update');

    return { countBeforeReload: cards().length };
  })()`);

  // 4) 창을 닫았다 다시 열어도(리로드) 추가·수정한 작품과 표지가 남아 있는지 확인
  await galleryWin.loadURL(galleryUrl);
  const secondPass = await galleryWin.webContents.executeJavaScript(`(async () => {
    const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
    const wait = async fn => {
      const start = Date.now();
      while (!fn()) {
        if (Date.now() - start > 7000) throw new Error('Reloaded gallery timed out');
        await new Promise(r => setTimeout(r, 25));
      }
    };
    const cards = () => [...document.querySelectorAll('.work-card')];
    await wait(() => cards().length === 2 && document.querySelectorAll('.work-cover-img').length === 2);
    const movieCard = cards().find(c => c.textContent.includes('인터스텔라'));
    assert(movieCard && movieCard.dataset.status === 'done', 'Edited status did not persist across reload');
    movieCard.click();
    await wait(() => !document.getElementById('work-modal').hidden);
    assert(document.getElementById('field-progress').value === '완주', 'Edited progress did not persist across reload');
    document.getElementById('modal-cancel-btn').click();
    await wait(() => document.getElementById('work-modal').hidden);
    return { persistedCount: cards().length, coversLoaded: document.querySelectorAll('.work-cover-img').length };
  })()`);

  // 5) 외부(Claude)에서 works.json에 새 작품을 추가하고 external-change 이벤트를 보내면 자동 반영되는지 확인
  const disk = JSON.parse(fs.readFileSync(path.join(galleryDir, 'works.json'), 'utf8'));
  disk.works.push({
    id: 'ok-computer',
    type: 'music',
    title: 'OK Computer',
    creator: '라디오헤드',
    year: 1997,
    status: 'done',
    rating: 5,
  });
  fs.writeFileSync(path.join(galleryDir, 'works.json'), JSON.stringify(disk, null, 2), 'utf8');
  galleryWin.webContents.send('gallery:external-change');

  const thirdPass = await galleryWin.webContents.executeJavaScript(`(async () => {
    const wait = async fn => {
      const start = Date.now();
      while (!fn()) {
        if (Date.now() - start > 7000) throw new Error('External change reload timed out');
        await new Promise(r => setTimeout(r, 25));
      }
    };
    const cards = () => [...document.querySelectorAll('.work-card')];
    await wait(() => cards().length === 3 && cards().some(c => c.textContent.includes('OK Computer')));
    return { afterExternalAdd: cards().length };
  })()`);
  return { firstPass, secondPass, thirdPass };
});
