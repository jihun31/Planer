'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

if (!process.versions.electron) {
  (async () => {
    const { createServer } = await import('vite');
    const { default: react } = await import('@vitejs/plugin-react');
    const temporary = path.resolve(__dirname, '../.tmp');
    fs.mkdirSync(temporary, { recursive: true });
    const profile = fs.mkdtempSync(path.join(temporary, 'gallery-dom-test-'));
    const server = await createServer({
      configFile: false,
      root: path.resolve(__dirname, '..'),
      cacheDir: path.join(profile, 'vite-cache'),
      plugins: [react()],
      optimizeDeps: { entries: ['tests/fixtures/notes-gallery-entry.html'] },
      server: { host: '127.0.0.1', port: 0, watch: { ignored: ['**/.tmp/**', '**/local-data/**'] } },
      clearScreen: false,
    });
    try {
      await server.listen();
      const env = {
        ...process.env,
        PLANER_GALLERY_TEST_PROFILE: profile,
        PLANER_GALLERY_NOTES_URL: `http://127.0.0.1:${server.httpServer.address().port}/tests/fixtures/notes-gallery-entry.html`,
      };
      delete env.ELECTRON_RUN_AS_NODE;
      const child = require('node:child_process').spawn(require('electron'), [__filename], { env, stdio: 'inherit' });
      const timeout = setTimeout(() => child.kill(), 45000);
      process.exitCode = await new Promise((resolve, reject) => {
        child.once('exit', code => resolve(code ?? 1));
        child.once('error', reject);
      });
      clearTimeout(timeout);
    } finally {
      await server.close();
      if (path.dirname(profile) === temporary && path.basename(profile).startsWith('gallery-dom-test-')) {
        fs.rmSync(profile, { recursive: true, force: true });
      }
    }
  })().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
} else {
  const { app, BrowserWindow, ipcMain } = require('electron');
  const { createGalleryStore, registerGalleryIpc } = require('../electron/gallery-store.cjs');

  const profile = process.env.PLANER_GALLERY_TEST_PROFILE;
  const galleryDir = path.join(profile, 'gallery');
  const galleryUrl = pathToFileURL(path.join(__dirname, '../electron/gallery.html')).href;

  // 1x1 유효 PNG
  const SAMPLE_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2m8AAAAASUVORK5CYII=',
    'base64',
  );

  app.setPath('userData', profile);
  app.disableHardwareAcceleration();
  app.on('window-all-closed', event => event.preventDefault());

  app.whenReady().then(async () => {
    const store = createGalleryStore(galleryDir);
    let galleryWin = null;
    const fromGallery = event => !!galleryWin && !galleryWin.isDestroyed() && event.sender === galleryWin.webContents;
    registerGalleryIpc({
      ipcMain,
      shell: { openPath: async () => '' },
      fromGallery,
      store,
    });

    try {
      // 1) 메모 탭 버튼 테스트: 메모 오류가 있어도 "작품 갤러리" 버튼은 활성화되고 클릭 시 openWorksGallery 호출
      const notesWin = new BrowserWindow({
        show: false,
        width: 1100,
        height: 760,
        webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
      });
      await notesWin.loadURL(process.env.PLANER_GALLERY_NOTES_URL);
      const notesResult = await notesWin.webContents.executeJavaScript(`(async () => {
        const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
        const wait = async fn => {
          const start = Date.now();
          while (!fn()) {
            if (Date.now() - start > 7000) throw new Error('Notes UI timed out');
            await new Promise(r => setTimeout(r, 20));
          }
        };
        await wait(() => document.querySelector('.notes-gallery-button'));
        const btn = document.querySelector('.notes-gallery-button');
        assert(btn.textContent.includes('작품 갤러리'), 'Gallery button label missing');
        assert(btn.disabled === false, 'Gallery button must stay enabled even when notes have an error');
        let opened = 0;
        window.electronAPI = { openWorksGallery: async () => { opened += 1; return { ok: true }; } };
        btn.click();
        await wait(() => opened === 1);
        return { opened };
      })()`);
      notesWin.destroy();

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

      // 3) 독립 갤러리 HTML 창 열기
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

      console.log(JSON.stringify({ notesResult, firstPass, secondPass, thirdPass }));
      app.exit(0);
    } catch (error) {
      console.error(error?.stack || String(error));
      app.exit(1);
    }
  });
}
