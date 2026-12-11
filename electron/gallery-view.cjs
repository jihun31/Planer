'use strict';

// 앱의 여가 › 작품 화면. 메인 창 안의 webview에 작품 갤러리 페이지(gallery.html)만 갤러리 preload로 붙인다.
// 갤러리 IPC(gallery-store.cjs)는 contents()가 돌려주는 이 webview만 받는다.
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const url = pathToFileURL(path.join(__dirname, 'gallery.html')).href;

function createGalleryView(store) {
  let contents = null;
  let stopWatch = () => {};
  const stop = () => {
    stopWatch();
    stopWatch = () => {};
  };

  function attach(win) {
    win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
      if (params.src !== url) {
        event.preventDefault();
        return;
      }
      Object.assign(webPreferences, {
        preload: path.join(__dirname, 'gallery-preload.cjs'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      });
    });
    win.webContents.on('did-attach-webview', (_event, guest) => {
      contents = guest;
      guest.setWindowOpenHandler(() => ({ action: 'deny' }));
      guest.on('will-navigate', (event, target) => {
        if (target !== url) event.preventDefault();
      });
      stop();
      stopWatch = store.watch(() => {
        if (!guest.isDestroyed()) guest.send('gallery:external-change');
      });
      guest.once('destroyed', () => {
        if (contents !== guest) return;
        contents = null;
        stop();
      });
    });
  }

  return { url, attach, stop, contents: () => contents };
}

module.exports = { createGalleryView };
