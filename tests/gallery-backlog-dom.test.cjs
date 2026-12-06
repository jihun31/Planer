'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

if (!process.versions.electron) {
  const temporary = path.resolve(__dirname, '../.tmp');
  fs.mkdirSync(temporary, { recursive: true });
  const profile = fs.mkdtempSync(path.join(temporary, 'gallery-backlog-dom-test-'));
  const env = { ...process.env, PLANER_GALLERY_TEST_PROFILE: profile };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawn(require('electron'), [__filename], { env, stdio: 'inherit' });
  const timeout = setTimeout(() => child.kill(), 45000);
  const finish = code => {
    clearTimeout(timeout);
    process.exitCode = code;
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  child.once('exit', code => finish(code ?? 1));
  child.once('error', error => {
    console.error(error);
    finish(1);
  });
} else {
  const { app, BrowserWindow, ipcMain } = require('electron');
  const { createGalleryStore, registerGalleryIpc } = require('../electron/gallery-store.cjs');

  const profile = process.env.PLANER_GALLERY_TEST_PROFILE;
  const galleryDir = path.join(profile, 'gallery');
  const backlogPath = path.join(galleryDir, 'backlog.json');
  const galleryUrl = pathToFileURL(path.join(__dirname, '../electron/gallery.html')).href;
  const readJson = name => JSON.parse(fs.readFileSync(path.join(galleryDir, name), 'utf8'));

  const HELPERS = `
    const $ = selector => document.querySelector(selector);
    const $$ = selector => [...document.querySelectorAll(selector)];
    const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
    const wait = async (fn, label) => {
      const start = Date.now();
      while (!fn()) {
        if (Date.now() - start > 7000) throw new Error(label + ' timed out');
        await new Promise(r => setTimeout(r, 20));
      }
    };
    const titles = () => $$('.backlog-title').map(node => node.textContent);
    const row = title => $$('.backlog-row').find(node => node.querySelector('.backlog-title').textContent === title);
    const change = (node, value) => { node.value = value; node.dispatchEvent(new Event('change', { bubbles: true })); };
    const search = value => { $('#backlog-search').value = value; $('#backlog-search').dispatchEvent(new Event('input')); };
  `;

  app.setPath('userData', profile);
  app.disableHardwareAcceleration();
  app.on('window-all-closed', event => event.preventDefault());

  app.whenReady().then(async () => {
    let win = null;
    registerGalleryIpc({
      ipcMain,
      shell: { openPath: async () => '' },
      fromGallery: event => event.sender === win?.webContents,
      store: createGalleryStore(galleryDir),
    });

    try {
      fs.mkdirSync(galleryDir, { recursive: true });
      fs.writeFileSync(backlogPath, JSON.stringify({
        items: [
          { id: 'low', type: 'anime', title: '하이큐', priority: 'low' },
          { id: 'normal', type: 'drama', title: '99.9', memo: '김요팬 추천' },
          { id: 'cut', title: '컷' },
        ],
      }), 'utf8');

      win = new BrowserWindow({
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
      const run = body => win.webContents.executeJavaScript(`(async () => { ${HELPERS} ${body} })()`);
      const typeText = async text => {
        for (const keyCode of text) win.webContents.sendInputEvent({ type: 'char', keyCode });
        await run(`await wait(() => document.activeElement.value === ${JSON.stringify(text)}, 'typing ${text}');`);
      };
      const pressEnter = () => {
        win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
        win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' });
        win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
      };
      await win.loadURL(galleryUrl);
      win.webContents.focus();

      // 1) 갤러리에는 보관함 항목이 보이지 않고, 보관함은 우선순위 높은 것부터 보인다.
      await run(`
        await wait(() => $('#backlog-tab-count').textContent === '3', 'backlog load');
        assert($$('.work-card').length === 0 && $('#backlog-view').hidden, 'Backlog items leaked into the gallery');
        $('#backlog-tab').click();
        assert($('#gallery-view').hidden && $('#add-work-btn').hidden && !$('#backlog-view').hidden, 'View did not switch');
        assert(document.activeElement === $('#backlog-add-title'), 'Title input should be ready to type');
        assert(titles().join() === '99.9,컷,하이큐', 'Wrong order: ' + titles());
        assert(row('99.9').textContent.includes('김요팬 추천'), 'Memo is not visible in the list');
      `);

      // 2) 제목만 치고 Enter, 이어서 바로 다음 제목. 메모 칸에서도 Enter로 끝난다.
      await typeText('first');
      pressEnter();
      await run(`
        await wait(() => row('first'), 'title-only add');
        assert(document.activeElement === $('#backlog-add-title') && $('#backlog-add-title').value === '', 'Not ready for the next title');
        assert(row('first').dataset.priority === 'normal' && row('first').querySelector('.backlog-type').textContent === '', 'Wrong defaults');
      `);
      await typeText('second');
      await run(`$('#backlog-add-memo').focus();`);
      await typeText('why');
      pressEnter();
      await run(`
        await wait(() => row('second'), 'add with memo');
        assert(row('second').querySelector('.backlog-memo').textContent === 'why', 'Memo was not saved');
        assert($('#backlog-add-memo').value === '' && document.activeElement === $('#backlog-add-title'), 'Add form was not reset');
      `);

      // 2-1) 적을 때 우선순위를 고른다. 적은 뒤에는 보통으로 돌아오고, "선택 유지"를 켜면 그대로 남는다.
      await run(`
        const chip = key => $('#backlog-add-priority [data-priority="' + key + '"]');
        const pressed = () => $$('#backlog-add-priority .priority-chip').filter(node => node.getAttribute('aria-pressed') === 'true').map(node => node.dataset.priority).join();
        assert($$('#backlog-add-priority .priority-chip').length === 4 && pressed() === 'normal', 'Normal should be the default: ' + pressed());
        chip('high').click();
        assert(pressed() === 'high' && document.activeElement === $('#backlog-add-title'), 'Priority chip did not apply');
        $('#backlog-add-title').value = 'urgent';
        $('#backlog-add-form').requestSubmit();
        await wait(() => row('urgent'), 'add with a chosen priority');
        assert(row('urgent').dataset.priority === 'high' && titles()[0] === 'urgent', 'Chosen priority was ignored');
        assert(pressed() === 'normal', 'Priority should go back to normal after adding: ' + pressed());

        chip('seen').click();
        assert(!$('#backlog-add-seen-note').hidden, 'Seen should explain where it shows up');
        chip('normal').click();
        assert($('#backlog-add-seen-note').hidden, 'Seen note should go away');

        $('#backlog-add-keep').click();
        chip('low').click();
        $('#backlog-add-title').value = 'kept';
        $('#backlog-add-form').requestSubmit();
        await wait(() => row('kept'), 'add with a kept priority');
        assert(row('kept').dataset.priority === 'low' && pressed() === 'low', 'Priority should stay while it is kept');

        const press = key => $('#backlog-add-title').dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }));
        press('ArrowUp');
        assert(pressed() === 'normal', 'Ctrl+Up should go to a higher priority: ' + pressed());
        press('ArrowDown'); press('ArrowDown');
        assert(pressed() === 'seen', 'Ctrl+Down should go to a lower priority: ' + pressed());
        press('ArrowDown');
        assert(pressed() === 'high', 'Ctrl+Down should wrap around: ' + pressed());
        $('#backlog-add-keep').click();
        chip('normal').click();

        window.confirm = () => true;
        row('urgent').querySelector('.backlog-remove').click();
        await wait(() => !row('urgent'), 'delete urgent');
        row('kept').querySelector('.backlog-remove').click();
        await wait(() => !row('kept'), 'delete kept');
      `);

      // 2-2) 테마는 바로 바뀌고, 다시 열어도 기억한다.
      await run(`
        const root = document.documentElement;
        assert(root.dataset.theme === 'dark', 'Dark should be the default theme');
        $('[data-theme-choice="light"]').click();
        assert(root.dataset.theme === 'light' && $('[data-theme-choice="light"]').getAttribute('aria-pressed') === 'true', 'Light theme did not apply');
        assert(getComputedStyle(document.body).backgroundColor === 'rgb(243, 245, 248)', 'Light palette did not apply');
        $('[data-theme-choice="sepia"]').click();
        assert(root.dataset.theme === 'sepia', 'Sepia theme did not apply');
      `);
      await win.loadURL(galleryUrl);
      await run(`
        assert(document.documentElement.dataset.theme === 'sepia', 'Theme was not remembered');
        $('[data-theme-choice="auto"]').click();
        assert(['dark', 'light'].includes(document.documentElement.dataset.theme), 'Auto theme did not resolve');
        $('[data-theme-choice="dark"]').click();
        await wait(() => $('#backlog-tab-count').textContent === '5', 'reload after the theme test');
        $('#backlog-tab').click();
      `);

      // 3) 우선순위 변경, 메모 수정, 종류 필터, 메모 검색
      await run(`
        change(row('컷').querySelector('.backlog-priority'), 'high');
        await wait(() => titles()[0] === '컷', 'priority change');

        row('하이큐').querySelector('.backlog-text').click();
        assert(!$('#backlog-modal').hidden, 'Edit dialog did not open');
        $('#backlog-field-memo').value = '배구 만화';
        $('#backlog-field-type').value = 'comic';
        $('#backlog-save').click();
        await wait(() => $('#backlog-modal').hidden && row('하이큐').textContent.includes('배구 만화'), 'memo edit');

        $('[data-backlog-filter="comic"]').click();
        assert(titles().join() === '하이큐', 'Type filter failed');
        assert($('#backlog-add-type').value === 'comic', 'New items should follow the chosen type');
        assert(!$('[data-backlog-filter=""]'), 'No-type filter should be gone');

        // 본 것으로 바꾸면 종류 필터에서 빠지고, 종류는 남는다.
        change(row('하이큐').querySelector('.backlog-priority'), 'seen');
        await wait(() => titles().length === 0, 'seen item leaves the type filter');
        $('[data-backlog-filter="seen"]').click();
        assert(titles().join() === '하이큐' && row('하이큐').querySelector('.backlog-type').textContent === '만화', 'Seen filter failed');
        assert($('#backlog-add-type').value === '', 'Seen is not a type');
        row('하이큐').querySelector('.backlog-move').click();
        assert(document.activeElement.dataset.moveStatus === 'done', 'Seen item should suggest done');
        $('#backlog-add-title').value = '이미 본 것';
        $('#backlog-add-form').requestSubmit();
        await wait(() => row('이미 본 것'), 'add while the seen filter is on');
        window.confirm = () => true;
        row('이미 본 것').querySelector('.backlog-remove').click();
        await wait(() => !row('이미 본 것'), 'delete seen item');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        $('[data-backlog-filter="all"]').click();
        assert(titles().at(-1) === '하이큐', 'Seen items should come last');
        search('김요팬');
        assert(titles().join() === '99.9', 'Memo search failed');
        search('');
      `);

      // 4) 꺼내기: 상태를 고르면 갤러리로 옮겨지고 메모가 따라간다. 취소하면 그대로다. 더블클릭의 두 번째 클릭은 상태를 고르지 않는다.
      await run(`
        row('99.9').querySelector('.backlog-move').click();
        assert($$('[data-move-status]').length === 3, 'Status choices missing');
        assert($$('[data-move-status]').map(b => b.textContent).join() === '볼 예정,보는 중,다 봄', 'Status labels are wrong');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assert($$('[data-move-status]').length === 0 && row('99.9'), 'Escape should cancel the move');
        row('99.9').querySelector('.backlog-move').click();
        $('[data-move-status="planned"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
        await new Promise(r => setTimeout(r, 200));
        assert(row('99.9'), 'Second click of a double click must not pick a status');
        $('[data-move-status="in_progress"]').click();
        await wait(() => !row('99.9') && $('#gallery-tab-count').textContent === '1', 'move');
        $('#gallery-tab').click();
        const card = $('.work-card');
        assert(card.dataset.type === 'drama' && card.dataset.status === 'in_progress', 'Moved card is wrong');
        card.click();
        assert($('#field-memo').value === '김요팬 추천', 'Memo did not move along');
        $('#modal-cancel-btn').click();
      `);

      // 5) 지우기
      await run(`
        $('#backlog-tab').click();
        window.confirm = () => true;
        row('first').querySelector('.backlog-remove').click();
        await wait(() => !row('first'), 'delete');
      `);

      // 6) 창을 다시 열어도 모두 남아 있다.
      await win.loadURL(galleryUrl);
      await run(`
        await wait(() => $('#backlog-tab-count').textContent === '3' && $$('.work-card').length === 1, 'reload');
        $('#backlog-tab').click();
        assert(titles().join() === '컷,second,하이큐', 'Reloaded list is wrong: ' + titles());
        assert(row('하이큐').textContent.includes('배구 만화'), 'Memo did not persist');
      `);

      // 7) 고치는 동안 Claude가 같은 항목을 바꾸면 덮어쓰지 않고 묻는다. 입력하던 글은 남는다.
      await run(`row('second').querySelector('.backlog-text').click(); $('#backlog-field-memo').value = '내가 쓰던 메모';`);
      const disk = readJson('backlog.json');
      disk.items.find(item => item.title === 'second').memo = 'Claude 메모';
      disk.items.push({ title: 'Claude 항목', type: 'book' });
      fs.writeFileSync(backlogPath, JSON.stringify(disk, null, 2), 'utf8');
      win.webContents.send('gallery:external-change');
      await run(`
        await wait(() => row('Claude 항목') && !$('#backlog-conflict').hidden, 'external change');
        assert($('#backlog-field-memo').value === '내가 쓰던 메모', 'Draft was lost');
        $('#backlog-save').click();
        await new Promise(r => setTimeout(r, 200));
        assert(!$('#backlog-modal').hidden, 'Conflicting save must not close the dialog');
        $('#backlog-conflict-overwrite').click();
        await wait(() => $('#backlog-modal').hidden && row('second').textContent.includes('내가 쓰던 메모'), 'overwrite');
      `);

      // 8) 책을 고르면 책 분류 필터가 나타나고, 분류는 저장되어 갤러리까지 따라간다.
      await run(`
        assert($('#backlog-genre-filters').hidden && $('#backlog-add-genre').hidden, 'Genre controls should be for books only');
        $('[data-backlog-filter="book"]').click();
        assert(!$('#backlog-genre-filters').hidden && !$('#backlog-add-genre').hidden, 'Genre controls did not appear');
        assert([...$('#backlog-add-genre').options].some(option => option.value === 'essay' && option.textContent === '에세이'), 'Essay genre is missing');
        assert(!!$('[data-backlog-genre="essay"]'), 'Essay genre filter is missing');
        row('Claude 항목').querySelector('.backlog-text').click();
        $('#backlog-field-genre').value = 'science';
        $('#backlog-save').click();
        await wait(() => $('#backlog-modal').hidden && row('Claude 항목').querySelector('.backlog-type').textContent === '과학·기술', 'genre edit');

        $('[data-backlog-genre="literature"]').click();
        assert(titles().length === 0 && $('#backlog-add-genre').value === 'literature', 'Genre filter failed');
        $('#backlog-add-title').value = '새 소설';
        $('#backlog-add-form').requestSubmit();
        await wait(() => titles().join() === '새 소설', 'add with the chosen genre');
        $('[data-backlog-genre="science"]').click();
        assert(titles().join() === 'Claude 항목', 'Genre filter failed: ' + titles());

        row('Claude 항목').querySelector('.backlog-move').click();
        $('[data-move-status="planned"]').click();
        await wait(() => $('#gallery-tab-count').textContent === '2', 'move book');
        $('[data-backlog-filter="anime"]').click();
        assert($('#backlog-genre-filters').hidden, 'Genre filter should hide for other types');
        $('[data-backlog-filter="all"]').click();
        assert(row('새 소설') && row('컷'), 'Genre filter was not cleared');

        $('#gallery-tab').click();
        assert($('#genre-filters').hidden, 'Gallery genre filter should be for books only');
        $('[data-type-filter="book"]').click();
        $('[data-genre-filter="literature"]').click();
        assert($$('.work-card').length === 0, 'Gallery genre filter failed');
        $('[data-genre-filter="science"]').click();
        assert($$('.work-card').length === 1, 'Genre did not move along');
        $('.work-card').click();
        assert(!$('#genre-field').hidden && $('#field-genre').value === 'science', 'Genre is missing in the form');
        change($('#field-type'), 'movie');
        assert($('#genre-field').hidden, 'Genre field should hide for other types');
        $('#modal-cancel-btn').click();
        $('[data-type-filter="all"]').click();
        assert($$('.work-card').length === 2, 'Gallery genre filter was not cleared');
        $('#backlog-tab').click();
      `);

      // 9) backlog.json이 손상되면 보관함에만 오류를 보여 주고 파일은 건드리지 않는다.
      fs.writeFileSync(backlogPath, '{ broken', 'utf8');
      win.webContents.send('gallery:external-change');
      await run(`
        await wait(() => !$('#error-banner').hidden && $('#error-banner-text').textContent.includes('backlog.json'), 'error banner');
        $('#backlog-add-title').value = '못 적는 항목';
        $('#backlog-add-form').requestSubmit();
        await wait(() => $('#backlog-add-title').value === '못 적는 항목', 'failed add keeps the text');
        $('#gallery-tab').click();
        assert($('#error-banner').hidden && $$('.work-card').length === 2, 'Gallery must keep working');
      `);
      if (fs.readFileSync(backlogPath, 'utf8') !== '{ broken') throw new Error('Broken backlog.json was overwritten');
      if (readJson('works.json').works.length !== 2) throw new Error('Unexpected works.json content');

      console.log('gallery backlog dom test passed');
      app.exit(0);
    } catch (error) {
      console.error(error?.stack || String(error));
      app.exit(1);
    }
  });
}
