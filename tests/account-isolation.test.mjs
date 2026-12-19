import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { importService } from './helpers/fake-modules.mjs';

test('all cascading deletion queries include authenticated owner', async () => {
  for (const [file, method, id] of [
    ['habits/habitService.js', 'deleteHabit', 'habit'],
  ]) {
    const queries = [];
    const service = await importService('src/features/' + file, {
      db: {}, collection: (_db, name) => name, doc: (_db, name, key) => ({ name, key }),
      where: (field, op, value) => ({ field, op, value }),
      query: (name, ...filters) => ({ name, filters }),
      getDocs: async q => { queries.push(q); return { forEach() {} }; },
      writeBatch: () => ({ delete() {}, commit: async () => {} }),
    });
    await service[method]('alice', id);
    assert.equal(queries.length, 1);
    assert.ok(queries[0].filters.some(f => f.field === 'uid' && f.op === '==' && f.value === 'alice'));
  }
});
test('collection hook clears previous account immediately and ignores late callbacks', async () => {
  let state, dependencies, cleanup, cursor = false;
  const same = (a,b) => a && a.every((v,i) => v === b[i]);
  const { useCollection } = await importService('src/lib/useCollection.js', {
    useState: () => [state, value => { state = value; }],
    useEffect: (fn, deps) => {
      if (!cursor || !same(dependencies, deps)) { cleanup?.(); cleanup = fn(); dependencies = deps; cursor = true; }
    },
  });
  const context = { hook: useCollection };
  const watchers = [];
  const subscribe = (uid, cb, error) => {
    const w = { uid, cb, error, stopped: false }; watchers.push(w);
    return () => { w.stopped = true; };
  };
  const flush = () => new Promise(resolve => queueMicrotask(resolve));
  context.hook('alice', subscribe); await flush();
  watchers[0].cb([{ id: 'alice-private' }]);
  assert.equal(context.hook('alice', subscribe)[0][0].id, 'alice-private');
  assert.equal(context.hook('bob', subscribe)[0].length, 0);
  assert.ok(watchers[0].stopped);
  watchers[0].cb([{ id: 'late-private' }]);
  await flush();
  assert.equal(context.hook('bob', subscribe)[0].length, 0);
  watchers[1].cb([{ id: 'bob-own' }]);
  assert.equal(context.hook('bob', subscribe)[0][0].id, 'bob-own');
  assert.equal(context.hook(null, subscribe)[0].length, 0);
  assert.ok(watchers[1].stopped);
});
test('preload subscriptions return cleanup and never pass raw Electron events', () => {
  const listeners = new Map();
  let api;
  let started;
  vm.runInNewContext(fs.readFileSync('electron/preload.cjs','utf8'), {
    require: () => ({
      contextBridge: { exposeInMainWorld: (_key, value) => { api = value; } },
      ipcRenderer: {
        invoke: (name, data, ...rest) => { started = { name, data, ...(rest.length ? { rest } : {}) }; return Promise.resolve({ ok: true }); },
        on: (name, callback) => listeners.set(name, callback),
        removeListener: (name, callback) => { if (listeners.get(name) === callback) listeners.delete(name); },
      },
    }),
  });
  let received;
  const remove = api.onTimerStopped(data => { received = data; });
  listeners.get('timer:stopped')({ sender: 'privileged' }, 'safe');
  assert.equal(received, 'safe');
  remove(); assert.equal(listeners.size, 0);
  return api.startTimerPopup({ actName: 'Study' }).then(result => {
    assert.deepEqual(started, { name: 'timer:start', data: { actName: 'Study' } });
    assert.equal(result.ok, true);
    return api.openTimerPopup({ actName: 'Study' });
  }).then(() => {
    assert.deepEqual(JSON.parse(JSON.stringify(started)), { name: 'timer:start', data: { actName: 'Study' }, rest: [{ minimize: false }] });
  });
});

test('Electron IPC rejects other windows and child frames; stop is delivered once from timer window', async () => {
  const handlers = new Map(), invokes = new Map(), windows = [], appEvents = new Map();
  let instanceLockRequests = 0;
  const displays = [
    { workArea: { x: 0, y: 0, width: 1000, height: 800 } },
    { workArea: { x: 1000, y: 0, width: 1200, height: 900 } },
  ];
  const titleRequests = [];
  let noteImagesAllowed = null;
  let galleryAllowed = null;
  let permissionRequestHandler = null, permissionCheckHandler = null;
  class FakeWindow {
    constructor({ width, height }) {
      this.events = new Map(); this.loadEvents = new Map(); this.dead = false; this.sent = [];
      this.size = [width, height];
      this.contentEvents = new Map();
      this.webContents = {
        mainFrame: { url: '' },
        on: (name, cb) => this.contentEvents.set(name, [...(this.contentEvents.get(name) || []), cb]), once: (name, cb) => this.loadEvents.set(name, cb), setWindowOpenHandler() {}, isLoading: () => false,
        send: (name, data) => this.sent.push({ name, data }),
      };
      windows.push(this);
    }
    on(name, cb) { this.events.set(name, cb); }
    once(name, cb) { this.events.set(name, cb); }
    loadURL(url) { this.webContents.mainFrame.url = url; }
    getSize() { return this.size; }
    setSize(w, h) { this.size = [w, h]; }
    setResizable() {}
    isDestroyed() { return this.dead; }
    setAlwaysOnTop() {}
    isMinimized() { return !!this.minimized; }
    isVisible() { return true; }
    close() { this.events.get('close')?.(); this.dead = true; this.events.get('closed')?.(); }
    destroy() { this.dead = true; this.events.get('closed')?.(); }
    focus() {} restore() { this.minimized = false; } show() {} maximize() {} minimize() { this.minimized = true; } setPosition(x,y) { this.position = [x,y]; }
    getNormalBounds() { return this.bounds || { x: 0, y: 0, width: 1280, height: 800 }; }
  }
  const notifications = [];
  class FakeNotification {
    static isSupported() { return true; }
    static handleActivation() { throw Error('handleActivation lets a leftover toast relaunch a closed app'); }
    constructor(options) { this.options = options; this.events = new Map(); notifications.push(this); }
    on(name, cb) { this.events.set(name, cb); }
    show() { this.shown = true; }
    close() { this.closed = true; }
  }
  const pathModule = await import('node:path');
  const urlModule = await import('node:url');
  const { default: restReminder } = await import('../electron/rest-reminder.cjs');
  const context = {
    __dirname: pathModule.resolve('electron'),
    require(name) {
      if (name === 'electron') return {
        app: { isPackaged: false, whenReady: () => ({ then: fn => fn() }), on: (key, cb) => appEvents.set(key, cb), setAppUserModelId() {},
          requestSingleInstanceLock: () => { instanceLockRequests++; return true; }, quit() { throw Error('Should keep the instance'); } },
        BrowserWindow: FakeWindow,
        shell: { openExternal: () => Promise.resolve() },
        ipcMain: { on: (key, cb) => handlers.set(key, cb), handle: (key, cb) => invokes.set(key, cb) },
        powerMonitor: { on() {} },
        Notification: FakeNotification,
        session: {
          defaultSession: {
            setPermissionRequestHandler: fn => { permissionRequestHandler = fn; },
            setPermissionCheckHandler: fn => { permissionCheckHandler = fn; },
          },
        },
        screen: {
          getPrimaryDisplay: () => displays[0],
          getAllDisplays: () => displays,
          getDisplayMatching: rect => displays.find(({ workArea: a }) => rect.x >= a.x && rect.x < a.x + a.width) || displays[0],
        },
      };
      if (name === 'node:path') return pathModule;
      if (name === 'node:url') return urlModule;
      if (name === 'node:fs') return { readFileSync() { throw Error('No OAuth config'); } };
      if (name === './google-auth.cjs') return {};
      if (name === './timer-menu.cjs') return { openTimerMenu() {}, closeTimerMenu() {}, POSITIONS: ['top-left', 'top-right', 'left', 'right'] };
      if (name === './window-state.cjs') return { loadWindowState: () => ({ bounds: { width: 1280, height: 800 }, maximized: false }), trackWindowState() {} };
      if (name === './rest-reminder.cjs') return restReminder;
      if (name === './checkin-toast.cjs') return createRequire(import.meta.url)('../electron/checkin-toast.cjs');
      if (name === './nudge-toast.cjs') return createRequire(import.meta.url)('../electron/nudge-toast.cjs');
      if (name === './note-image-store.cjs') return { registerNoteImages: (_ipcMain, allowed) => { noteImagesAllowed = allowed; } };
      if (name === './gallery-store.cjs') return {
        createGalleryStore: () => ({ watch: () => () => {} }),
        registerGalleryIpc: ({ fromGallery }) => { galleryAllowed = fromGallery; },
      };
      if (name === './gallery-view.cjs') return createRequire(import.meta.url)('../electron/gallery-view.cjs');
      throw Error('Unexpected require ' + name);
    },
    URL, AbortSignal, encodeURIComponent, setTimeout, clearTimeout, process: { platform: 'win32' },
    fetch:async (url,options) => {titleRequests.push({url,options});return {ok:true,json:async () => ({title:'공개 영상 제목',author_name:'영상 채널'})};},
  };
  vm.runInNewContext(fs.readFileSync('electron/main.js','utf8'), context);
  const main = windows[0];
  const eventFor = win => ({ sender: win.webContents, senderFrame: win.webContents.mainFrame });
  const maliciousFrame = { sender: main.webContents, senderFrame: { url: main.webContents.mainFrame.url } };
  assert.equal((await invokes.get('auth:google')(maliciousFrame)).code, 'desktop/forbidden');
  assert.equal((await invokes.get('notes:youtube-title')(maliciousFrame,'jNQXAC9IVRw')).code,'desktop/forbidden');
  assert.equal((await invokes.get('notes:link-preview')(maliciousFrame,'https://example.com')).code,'desktop/forbidden');
  assert.equal((await invokes.get('notes:youtube-title')(eventFor(main),'https://evil.example')).ok,false);
  assert.equal(titleRequests.length,0);
  assert.equal((await invokes.get('notes:youtube-title')(eventFor(main),'jNQXAC9IVRw')).title,'공개 영상 제목');
  assert.equal((await invokes.get('notes:youtube-title')(eventFor(main),'jNQXAC9IVRw')).author,'영상 채널');
  assert.equal(new URL(titleRequests[0].url).origin,'https://www.youtube.com');
  assert.equal(titleRequests[0].options.redirect,'error');
  assert.equal((await invokes.get('auth:google')(eventFor(main))).code, 'desktop/config-missing');
  assert.equal((await invokes.get('update:get-state')(eventFor(main))).status, 'idle');
  assert.equal(await invokes.get('update:get-state')(maliciousFrame), null);
  let requested = null;
  permissionRequestHandler(null, 'geolocation', granted => { requested = granted; });
  assert.equal(requested, false);
  permissionRequestHandler(null, 'clipboard-sanitized-write', granted => { requested = granted; });
  assert.equal(requested, true);
  assert.equal(permissionCheckHandler(null, 'media'), false);
  assert.equal(permissionCheckHandler(null, 'clipboard-sanitized-write'), true);
  const data = { actName: 'Study', color: '#6366f1', startTs: 100, startLabel: '08:00' };
  assert.equal(instanceLockRequests, 1);
  assert.equal(handlers.has('timer:open'), false, 'timer:start is the only way to open the timer popup');
  assert.equal((await invokes.get('timer:start')(maliciousFrame, data)).code, 'desktop/forbidden');
  assert.equal(windows.length, 1);
  main.webContents.mainFrame.url += '?vite=refresh';
  assert.equal((await invokes.get('timer:start')(eventFor(main), data)).ok, true);
  assert.equal(windows.length, 2);
  assert.equal(main.minimized, true);
  main.webContents.mainFrame.url = 'http://localhost:5173/other';
  assert.equal((await invokes.get('timer:start')(eventFor(main), data)).code, 'desktop/forbidden');
  main.webContents.mainFrame.url = 'http://localhost:5173/';
  const timer = windows[1];
  assert.deepEqual(timer.getSize(), [176, 128]);
  assert.deepEqual(timer.position, [796, 656]);
  assert.equal((await invokes.get('notes:youtube-title')(eventFor(timer),'jNQXAC9IVRw')).code,'desktop/forbidden');
  assert.equal((await invokes.get('auth:google')(eventFor(timer))).code, 'desktop/forbidden');
  assert.equal((await invokes.get('notes:link-preview')(eventFor(timer),'https://example.com')).code,'desktop/forbidden');
  // Note photos use the same main-window check as the other note IPC.
  assert.equal(noteImagesAllowed(eventFor(main)),true);
  assert.equal(noteImagesAllowed(eventFor(timer)),false);
  assert.equal(noteImagesAllowed(maliciousFrame),false);
  // 인증 PC 알림은 메인 창만 띄울 수 있고, 누르면 메인 창에 인증 탭을 열라고 알린다.
  handlers.get('checkin:show-alert')(eventFor(timer), { title: 't', body: 'b' });
  handlers.get('checkin:show-alert')(maliciousFrame, { title: 't', body: 'b' });
  handlers.get('checkin:show-alert')(eventFor(main), { title: 't', body: 'x'.repeat(1001) });
  handlers.get('checkin:show-alert')(eventFor(main), { title: 1, body: 'b' });
  assert.equal(notifications.length, 0);
  handlers.get('checkin:show-alert')(eventFor(main), { title: '돈까스 인증 1개가 남았어요', body: '[일일] 물 마시기' });
  assert.equal(notifications.length, 1);
  assert.ok(notifications[0].shown);
  const { toastXml, ...shownText } = notifications[0].options;
  // 같은 id·groupId라 다시 띄우면 Windows가 이전 알림을 바꿔 끼운다 (앱을 껐다 켜도 쌓이지 않음)
  assert.deepEqual(shownText, { id: 'checkin-alert', groupId: 'checkin', title: '돈까스 인증 1개가 남았어요', body: '[일일] 물 마시기' });
  assert.match(toastXml, /scenario="reminder"/); // Windows에서는 닫을 때까지 화면에 남는다
  // Windows에서 알림을 누르면 planer://checkin으로 앱이 다시 실행되고, 켜져 있던 앱이 second-instance로 받아 인증 탭을 연다
  assert.match(toastXml, /activationType="protocol"/);
  assert.equal(notifications[0].events.size, 0, 'Windows delivers clicks through second-instance only');
  main.minimized = true;
  appEvents.get('second-instance')({}, ['Planer.exe', 'planer://checkin/']); // Windows가 끝에 '/'를 붙여 넘긴다
  assert.equal(main.sent.filter(x => x.name === 'checkin:open').length, 1);
  assert.equal(main.minimized, false);
  appEvents.get('second-instance')({}, ['Planer.exe']); // 그냥 다시 실행하면 창만 앞으로
  assert.equal(main.sent.filter(x => x.name === 'checkin:open').length, 1);
  // 깨우기 알림도 메인 창만 띄울 수 있다. 한 줄이고, 누르면 second-instance로 친구 그룹 탭을 연다.
  handlers.get('groups:nudge-alert')(eventFor(timer), { id: 'g-u', text: '⏰ 밥님이 깨웠어요' });
  handlers.get('groups:nudge-alert')(maliciousFrame, { id: 'g-u', text: '⏰ 밥님이 깨웠어요' });
  handlers.get('groups:nudge-alert')(eventFor(main), { id: '../g', text: '⏰ 밥님이 깨웠어요' });
  assert.equal(notifications.length, 1);
  handlers.get('groups:nudge-alert')(eventFor(main), { id: 'g-u', text: '⏰ 밥님이 깨웠어요' });
  assert.equal(notifications.length, 2);
  assert.ok(notifications[1].shown);
  assert.equal(notifications[1].options.id, 'nudge-g-u');
  assert.match(notifications[1].options.toastXml, /<toast launch="planer:\/\/friends" activationType="protocol">/);
  assert.equal(notifications[1].options.toastXml.match(/<text>/g).length, 1);
  handlers.get('groups:nudge-alert')(eventFor(main), { id: 'g-u', text: '⏰ 밥: 다시' }); // 같은 사람은 바꿔 끼운다
  assert.ok(notifications[1].closed);
  appEvents.get('second-instance')({}, ['Planer.exe', 'planer://friends/']);
  assert.equal(main.sent.filter(x => x.name === 'groups:open').length, 1);
  assert.equal(main.sent.filter(x => x.name === 'checkin:open').length, 1);
  handlers.get('timer:stop-from-popup')(eventFor(main));
  assert.ok(!timer.dead);
  const timerEvent = eventFor(timer);
  handlers.get('timer:stop-from-popup')(timerEvent);
  handlers.get('timer:stop-from-popup')(timerEvent);
  assert.equal(main.sent.filter(x => x.name === 'timer:stopped').length, 1);
  assert.equal((await invokes.get('timer:start')(eventFor(main),{...data,position:'left'})).ok,true);
  assert.deepEqual(windows[2].position, [28, 656]);
  handlers.get('timer:close')(eventFor(main));
  // 왼쪽 위: 왼쪽 아래와 같은 가로 자리, 세로는 작업 영역 위에서 16px
  assert.equal((await invokes.get('timer:start')(eventFor(main),{...data,position:'top-left'})).ok,true);
  assert.deepEqual(windows.at(-1).position, [28, 16]);
  handlers.get('timer:close')(eventFor(main));
  // Compact mode uses 136x66 with a 16px margin from the screen corner.
  assert.equal((await invokes.get('timer:start')(eventFor(main),{...data,compact:true})).ok,true);
  assert.deepEqual(windows.at(-1).getSize(), [136, 66]);
  assert.deepEqual(windows.at(-1).position, [1000 - 136 - 16, 800 - 66 - 16]);
  handlers.get('timer:close')(eventFor(main));
  // 펫 그림 팝업: 창 폭 = 118 + 그림 폭, 화면 가장자리 쪽 끝은 일반 팝업과 같은 자리. 단계가 바뀌는 시각에 폭과 그림을 바꾼다.
  const petArt = width => ({ src: 'data:image/png;base64,iVBORw0KGgo=', ratio: width / 84, width });
  const petNow = Date.now();
  const pet = { arts: [petArt(70), petArt(90), null, null, null, null], schedule: [{ at: petNow + 40, art: 1 }, { at: petNow - 1000, art: 0 }] };
  assert.equal((await invokes.get('timer:start')(eventFor(main), { ...data, pet })).ok, true);
  const petWindow = windows.at(-1);
  assert.deepEqual(petWindow.getSize(), [188, 128]);
  assert.deepEqual(petWindow.position, [1000 - 188 - 28, 656]);
  petWindow.loadEvents.get('did-finish-load')();
  assert.equal(petWindow.sent.at(-1).data.pet.width, 70);
  assert.equal(petWindow.sent.at(-1).data.position, undefined);
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.deepEqual(petWindow.getSize(), [208, 128]);
  assert.deepEqual(petWindow.position, [1000 - 208 - 28, 656]);
  assert.equal(petWindow.sent.at(-1).name, 'timer:data');
  assert.equal(petWindow.sent.at(-1).data.pet.width, 90);
  // 펫 정보는 메인 창만 바꿀 수 있고, 형식이 틀리면 펫 없는 팝업으로 돌아간다.
  handlers.get('timer:pet')(eventFor(petWindow), null);
  assert.deepEqual(petWindow.getSize(), [208, 128]);
  handlers.get('timer:pet')(eventFor(main), { ...pet, arts: [{ src: 'https://example.com/a.png', ratio: 1, width: 84 }, null, null, null, null, null] });
  assert.deepEqual(petWindow.getSize(), [176, 128]);
  assert.equal(petWindow.sent.at(-1).data.pet, null);
  handlers.get('timer:close')(eventFor(main));
  // 최소화 팝업에는 펫이 없다.
  assert.equal((await invokes.get('timer:start')(eventFor(main), { ...data, compact: true, pet })).ok, true);
  assert.deepEqual(windows.at(-1).getSize(), [136, 66]);
  handlers.get('timer:close')(eventFor(main));
  // Moving a running timer to the popup keeps the main window up.
  main.minimized = false;
  assert.equal((await invokes.get('timer:start')(eventFor(main), data, { minimize: false })).ok, true);
  assert.equal(main.minimized, false);
  windows.at(-1).destroy();
  // The popup follows the monitor the main window is on.
  main.bounds = { x: 1100, y: 50, width: 1280, height: 800 };
  assert.equal((await invokes.get('timer:start')(eventFor(main), data)).ok, true);
  assert.deepEqual(windows.at(-1).position, [1000 + 1200 - 176 - 28, 900 - 128 - 16]);
  handlers.get('timer:close')(eventFor(main));
  delete main.bounds;
  // 작품 갤러리는 메인 창 안의 webview로만 붙는다. 갤러리 IPC는 그 webview만 허용한다.
  assert.equal(await invokes.get('gallery:page-url')(maliciousFrame), null);
  assert.equal(await invokes.get('gallery:page-url')(eventFor(timer)), null);
  const galleryPage = await invokes.get('gallery:page-url')(eventFor(main));
  assert.match(galleryPage, /electron\/gallery\.html$/);
  const [willAttach] = main.contentEvents.get('will-attach-webview');
  let blocked = 0;
  const attach = src => {
    const preferences = { nodeIntegration: true, sandbox: false };
    willAttach({ preventDefault: () => { blocked++; } }, preferences, { src });
    return preferences;
  };
  attach('https://evil.example/');
  assert.equal(blocked, 1);
  const preferences = attach(galleryPage);
  assert.equal(blocked, 1);
  assert.equal(preferences.nodeIntegration, false);
  assert.equal(preferences.sandbox, true);
  assert.match(preferences.preload, /gallery-preload\.cjs$/);
  assert.equal(galleryAllowed(eventFor(main)), false);
  const gallery = { mainFrame: { url: galleryPage }, setWindowOpenHandler() {}, on() {}, once() {}, send() {}, isDestroyed: () => false };
  for (const listener of main.contentEvents.get('did-attach-webview')) listener({}, gallery);
  const fromGuest = { sender: gallery, senderFrame: gallery.mainFrame };
  assert.equal(galleryAllowed(fromGuest), true);
  assert.equal(galleryAllowed({ sender: gallery, senderFrame: { url: galleryPage } }), false);
  assert.equal(galleryAllowed(eventFor(main)), false);
  assert.equal(galleryAllowed(eventFor(timer)), false);
  // A second launch brings the existing window forward instead of opening another app.
  assert.equal(typeof appEvents.get('second-instance'), 'function');
  const rest = { ...data, endTs: 60100 };
  assert.equal((await invokes.get('rest:open-popup')(maliciousFrame, rest)).ok, false);
  assert.equal((await invokes.get('rest:open-popup')(eventFor(main), rest)).ok, true);
  const restWindow = windows.at(-1);
  assert.deepEqual(restWindow.getSize(), [176, 112]);
  assert.deepEqual(restWindow.position, [804, 672]);
  handlers.get('timer:stop-from-popup')(eventFor(restWindow));
  assert.equal(restWindow.dead, false);
  handlers.get('rest:close-popup')(eventFor(main));
  assert.equal(restWindow.dead, true);

  const openRest = invokes.get('rest:open-popup');
  assert.equal((await openRest(eventFor(main), { ...data })).ok, false);
  assert.equal((await openRest(eventFor(main), { ...data, endTs: null })).ok, true);
  const unlimitedEvent = eventFor(windows.at(-1));
  const command = handlers.get('rest:popup-command');
  const key = data.startTs + ':null';
  const restCommands = () => main.sent.filter(message => message.name === 'rest:command');
  command(unlimitedEvent, { type: 'expire', key });
  assert.equal(restCommands().length, 0);
  command(unlimitedEvent, { type: 'end', key });
  assert.equal(restCommands().length, 1);
  assert.equal(restCommands()[0].data.type, 'end');

  // 앱을 끌 때 인증 알림을 지운다. 남겨 두면 누르거나 닫을 때 Windows가 꺼진 앱을 다시 켠다 (못 본 알림은 다시 켤 때 다시 뜬다)
  assert.equal(notifications[0].closed, undefined);
  appEvents.get('before-quit')();
  assert.equal(notifications[0].closed, true, 'a leftover toast relaunches the closed app');
});
