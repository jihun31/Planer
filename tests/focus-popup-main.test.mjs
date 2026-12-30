// 같이 집중 세션 팝업의 Electron 메인 프로세스 동작: electron/main.js를 가짜 electron 모듈로 실행해 창 하나가
// 세션 팝업 ↔ 기록 타이머 ↔ 휴식 팝업으로 바뀌는지, 정지·숨기기·닫기·종료 알림이 의도대로인지 확인한다.
// (docs/intent/2026-12-11_같이-집중-세션-팝업.md)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import * as url from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function launchMain({ packaged = false } = {}) {
  const dialogs = [], updater = Object.assign(new EventEmitter(), { installs: 0, checkForUpdates: async () => {}, quitAndInstall() { this.installs++; } });
  const dialogAnswer = { button: 1 };
  const handlers = new Map(), invokes = new Map(), windows = [], notifications = [], appEvents = new Map(), quits = [];
  class FakeWindow {
    constructor({ width, height, show = true }) {
      this.events = new Map(); this.loadEvents = new Map(); this.dead = false; this.sent = []; this.visible = show;
      this.size = [width, height];
      this.webContents = {
        mainFrame: { url: '' },
        on: (name, cb) => this.loadEvents.set(name, cb), once: (name, cb) => this.loadEvents.set(name, cb), setWindowOpenHandler() {}, isLoading: () => false,
        send: (name, data) => this.sent.push({ name, data }),
      };
      windows.push(this);
    }
    on(name, cb) { this.events.set(name, cb); }
    once(name, cb) { this.events.set(name, cb); }
    loadURL(address) { this.webContents.mainFrame.url = address; }
    setSize(w, h) { this.size = [w, h]; }
    setResizable() {} setAlwaysOnTop(...args) { this.onTop = args; } setBounds(bounds) { this.bounds = bounds; }
    isDestroyed() { return this.dead; }
    isMinimized() { return !!this.minimized; }
    isVisible() { return this.visible; }
    close() {
      let prevented = false;
      this.events.get('close')?.({ preventDefault() { prevented = true; } });
      if (prevented) return;
      this.dead = true; this.events.get('closed')?.();
    }
    destroy() { this.dead = true; this.events.get('closed')?.(); }
    hide() { this.visible = false; }
    show() { this.visible = true; }
    showInactive() { this.visible = true; }
    focus() {} restore() { this.minimized = false; } maximize() {} minimize() { this.minimized = true; } setPosition(x, y) { this.position = [x, y]; }
    getNormalBounds() { return { x: 0, y: 0, width: 1280, height: 800 }; }
    // 창이 준비됐다고 알린다(did-finish-load·ready-to-show)
    ready() { this.events.get('ready-to-show')?.(); this.loadEvents.get('did-finish-load')?.(); }
    last() { return this.sent.filter(x => x.name === 'timer:data').at(-1)?.data; }
  }
  class FakeNotification {
    static isSupported() { return true; }
    constructor(options) { this.options = options; notifications.push(this); }
    on() {}
    show() { this.shown = true; }
    close() { this.closed = true; }
  }
  const display = { workArea: { x: 0, y: 0, width: 1000, height: 800 } };
  const context = {
    __dirname: path.resolve('electron'),
    require(name) {
      if (name === 'electron') return {
        app: { isPackaged: packaged, getPath: () => path.resolve('.tmp'), setAsDefaultProtocolClient() {}, whenReady: () => ({ then: fn => fn() }), on: (name, cb) => appEvents.set(name, cb), setAppUserModelId() {}, requestSingleInstanceLock: () => true, quit: () => quits.push(1) },
        BrowserWindow: FakeWindow, shell: { openExternal: () => Promise.resolve() },
        ipcMain: { on: (key, cb) => handlers.set(key, cb), handle: (key, cb) => invokes.set(key, cb) },
        dialog: {
          showMessageBoxSync: (_win, options) => { dialogs.push(options); return dialogAnswer.button; },
          showMessageBox: async (_win, options) => { dialogs.push(options); return { response: 0 }; },
        },
        powerMonitor: { on() {} }, Notification: FakeNotification,
        session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
        screen: { getPrimaryDisplay: () => display, getAllDisplays: () => [display], getDisplayMatching: () => display, getDisplayNearestPoint: () => display },
      };
      if (name === 'node:path') return path;
      if (name === 'node:url') return url;
      if (name === 'node:fs') return { readFileSync() { throw Error('No OAuth config'); } };
      if (name === './google-auth.cjs') return {};
      if (name === 'electron-updater') return { autoUpdater: updater };
      // 우클릭 메뉴 창은 같은 가짜 electron으로 실행한다.
      if (name === './timer-menu.cjs') {
        const module = { exports: {} };
        vm.runInNewContext(fs.readFileSync('electron/timer-menu.cjs', 'utf8'), { ...context, module, exports: module.exports });
        return module.exports;
      }
      if (name === './window-state.cjs') return { loadWindowState: () => ({ bounds: { width: 1280, height: 800 }, maximized: false }), trackWindowState() {} };
      if (name === './note-image-store.cjs') return { registerNoteImages() {} };
      if (name === './gallery-store.cjs') return { createGalleryStore: () => ({ watch: () => () => {} }), registerGalleryIpc() {} };
      if (['./rest-reminder.cjs', './checkin-toast.cjs', './nudge-toast.cjs', './gallery-view.cjs', './auto-update.cjs'].includes(name)) return require(`../electron/${name.slice(2)}`);
      throw Error('Unexpected require ' + name);
    },
    URL, AbortSignal, encodeURIComponent, setTimeout, clearTimeout, process: { platform: 'win32' }, fetch: async () => ({ ok: false }),
  };
  vm.runInNewContext(fs.readFileSync('electron/main.js', 'utf8'), context);
  const main = windows[0];
  const eventFor = win => ({ sender: win.webContents, senderFrame: win.webContents.mainFrame });
  return { handlers, invokes, windows, notifications, main, eventFor, appEvents, quits, dialogs, dialogAnswer, updater };
}

const SESSION = { key: 'g1/s1', title: '벼락치기', durationMin: 25, choices: [{ id: 'lecture', name: '강의' }, { id: 'math', name: '수학' }], choice: 'math',
  again: false, hidden: false, compact: false, position: 'right' };

test('세션 팝업 하나가 타이머 꺼짐 → 기록 타이머 → 정지(창 유지) → 휴식 → 끝난 뒤 정지(메인 창)로 이어진다', async () => {
  const { handlers, invokes, windows, notifications, main, eventFor } = launchMain();
  const live = { ...SESSION, endTs: Date.now() + 10 * 60000 };

  // 메인 창만 보낼 수 있다. 받으면 포커스를 뺏지 않는 세션 팝업 창을 연다.
  handlers.get('focus:popup')({ sender: main.webContents, senderFrame: { url: main.webContents.mainFrame.url } }, live);
  assert.equal(windows.length, 1, 'A child frame opened the session popup');
  handlers.get('focus:popup')(eventFor(main), live);
  assert.equal(windows.length, 2);
  const popup = windows[1];
  assert.equal(popup.visible, false, 'Session popup stole focus');
  popup.ready();
  assert.equal(popup.visible, true);
  assert.deepEqual([...popup.size], [176, 128]);
  assert.equal(popup.last().mode, 'session');
  assert.deepEqual(JSON.parse(JSON.stringify(popup.last().session)), { key: 'g1/s1', title: '벼락치기', durationMin: 25, endTs: live.endTs, choices: SESSION.choices, choice: 'math', again: false });

  // 팝업 버튼: 고른 활동만 메인 창으로 넘긴다. 숨기기는 창만 숨긴다.
  handlers.get('focus:popup-command')(eventFor(popup), { type: 'start', key: 'g1/s1', activityId: 'nope' });
  handlers.get('focus:popup-command')(eventFor(popup), { type: 'start', key: 'other', activityId: 'math' });
  handlers.get('focus:popup-command')(eventFor(main), { type: 'start', key: 'g1/s1', activityId: 'math' });
  assert.equal(main.sent.filter(x => x.name === 'focus:command').length, 0);
  handlers.get('focus:popup-command')(eventFor(popup), { type: 'start', key: 'g1/s1', activityId: 'math' });
  assert.deepEqual({ ...main.sent.filter(x => x.name === 'focus:command').at(-1).data }, { type: 'start', key: 'g1/s1', activityId: 'math' });

  // 기록 타이머를 켜면 같은 창이 세션 모양 + 타이머 정보
  assert.equal((await invokes.get('timer:start')(eventFor(main), { actName: '수학', color: '#8b5cf6', startTs: Date.now(), startLabel: '13:00' })).ok, true);
  assert.equal(windows.length, 2, 'Starting the timer opened a second popup');
  assert.equal(popup.last().actName, '수학');
  assert.equal(popup.last().session.key, 'g1/s1');
  // ✕: 숨기기만
  handlers.get('focus:popup-command')(eventFor(popup), { type: 'hide', key: 'g1/s1' });
  assert.equal(popup.visible, false);
  assert.equal(popup.dead, false);
  handlers.get('focus:popup')(eventFor(main), { ...live, hidden: false });
  assert.equal(popup.visible, true);

  // 세션 중 정지: 창은 남아 타이머 꺼짐 모양, 메인 창은 띄우지 않는다.
  main.minimized = true;
  handlers.get('timer:stop-from-popup')(eventFor(popup));
  assert.equal(popup.dead, false);
  assert.equal(main.minimized, true, 'Stopping during the session revealed the main window');
  assert.equal(main.sent.filter(x => x.name === 'timer:stopped').length, 1);
  assert.equal(popup.last().mode, 'session');
  handlers.get('timer:close')(eventFor(main));
  assert.equal(popup.dead, false, 'Closing the timer popup closed the session popup');

  // 휴식: 같은 창이 휴식 팝업(세션 줄 때문에 128 높이), 휴식이 끝나면 세션 팝업으로
  const restStart = Date.now();
  assert.equal((await invokes.get('rest:open-popup')(eventFor(main), { actName: '휴식', color: '#6366f1', startTs: restStart, endTs: restStart + 300000 })).ok, true);
  assert.equal(popup.last().mode, 'rest');
  assert.equal(popup.last().session.key, 'g1/s1');
  assert.deepEqual([...popup.size], [176, 128]);
  handlers.get('rest:close-popup')(eventFor(main), true);
  assert.equal(popup.dead, false);
  assert.equal(popup.last().mode, 'session');

  // 끝난 뒤 정지: 메인 창을 띄운다(같이 집중 화면).
  handlers.get('focus:popup')(eventFor(main), { ...live, endTs: Date.now() - 1000, again: true });
  await invokes.get('timer:start')(eventFor(main), { actName: '수학', color: '#8b5cf6', startTs: Date.now(), startLabel: '13:00' });
  main.minimized = true;
  handlers.get('timer:stop-from-popup')(eventFor(popup));
  assert.equal(main.minimized, false, 'Stopping after the end did not reveal the main window');
  assert.equal(main.sent.filter(x => x.name === 'timer:stopped').length, 2);
  // 끝난 뒤 닫기: 팝업을 숨기고 메인 창을 띄운다(같이 집중 화면).
  main.minimized = true;
  handlers.get('focus:popup-command')(eventFor(popup), { type: 'close', key: 'g1/s1' });
  assert.equal(popup.visible, false);
  assert.equal(main.minimized, false, 'Closing after the end did not reveal the main window');
  assert.equal(main.sent.filter(x => x.name === 'focus:command').at(-1).data.type, 'close');
  // 렌더러가 세션을 닫으면 창도 닫는다.
  handlers.get('focus:popup')(eventFor(main), null);
  assert.equal(popup.dead, true);

  // 종료 알림: 소리 없이
  handlers.get('focus:end-alert')(eventFor(popup), { title: '🔥 25분 세션 끝!', body: '수고했어요. 잠시 쉬어요.' });
  assert.equal(notifications.length, 0);
  handlers.get('focus:end-alert')(eventFor(main), { title: '🔥 25분 세션 끝!', body: '수고했어요. 잠시 쉬어요.' });
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].options.silent, true);
  assert.match(notifications[0].options.toastXml, /<audio silent="true"\/>/);
});

test('세션이 사라져도 켜 둔 타이머 팝업은 남고, 숨긴 세션은 창을 새로 열지 않는다', async () => {
  const { handlers, invokes, windows, main, eventFor } = launchMain();
  handlers.get('focus:popup')(eventFor(main), { ...SESSION, endTs: Date.now() + 60000, hidden: true });
  assert.equal(windows.length, 1, 'A hidden session opened a window');
  await invokes.get('timer:start')(eventFor(main), { actName: '강의', color: '#ef4444', startTs: Date.now(), startLabel: '13:00', compact: true });
  const popup = windows[1];
  popup.ready();
  handlers.get('focus:popup')(eventFor(main), { ...SESSION, endTs: Date.now() + 60000, compact: true });
  assert.equal(popup.last().session.key, 'g1/s1');
  assert.deepEqual([...popup.size], [136, 66]);
  handlers.get('focus:popup')(eventFor(main), null);
  assert.equal(popup.dead, false);
  assert.equal(popup.last().session, null);
  // 세션이 없으면 기존대로: 팝업의 정지는 창을 닫고 메인 창에 알린다.
  handlers.get('timer:stop-from-popup')(eventFor(popup));
  assert.equal(popup.dead, true);
  assert.equal(main.sent.filter(x => x.name === 'timer:stopped').length, 1);
});

// 팝업 '항상': 타이머가 없으면 멈춤 팝업이 남고, 팝업의 ■ 정지는 앱을 띄우지 않으며 ✕는 앱을 띄운다.
// 멈춤 팝업의 버튼은 배지 목록에 있는 활동·휴식 계획만 메인 창에 넘긴다.
test('팝업 항상: 멈춤 팝업이 타이머·휴식과 한 창으로 이어지고 팝업 명령을 검사한다', async () => {
  const { handlers, invokes, windows, main, eventFor } = launchMain();
  const groups = [{ view: 'planner', label: '기록', activities: [{ id: 'lecture', name: '강의', color: '#6b7280' }, { id: 'dev', name: '개발', color: '#8b5cf6' }] },
    { view: 'control', label: '통제', activities: [{ id: 'rest', name: '휴식', color: '#3461e0', rest: true }, { id: 'yt', name: '유튜브', color: '#c8393a' }] }];
  const always = (extra = {}) => ({ groups, recent: [{ view: 'planner', id: 'dev', name: '개발', color: '#8b5cf6' }, { view: 'control', id: 'rest', name: '휴식' }],
    prompt: null, compact: false, position: 'right', pet: null, ...extra });
  handlers.get('timer:always')(eventFor(main), always());
  assert.equal(windows.length, 2, 'Always mode did not open the idle popup');
  const popup = windows[1];
  assert.equal(popup.visible, false, 'Idle popup stole focus');
  popup.ready();
  assert.equal(popup.visible, true);
  assert.equal(popup.last().mode, 'idle');
  assert.deepEqual(JSON.parse(JSON.stringify(popup.last().idleView.recent)), [{ view: 'planner', id: 'dev', name: '개발', color: '#8b5cf6' }], 'Rest or unknown recent activity kept');

  // 팝업 명령: 목록에 있는 활동만, 휴식 배지는 시작하지 않는다. 창 크기 요청은 멈춤일 때만.
  const command = c => handlers.get('timer:always-command')(eventFor(popup), c);
  const forwarded = () => main.sent.filter(x => x.name === 'timer:always-command').map(x => ({ ...x.data }));
  command({ type: 'pick', view: 'planner', activityId: 'nope' });
  command({ type: 'pick', view: 'control', activityId: 'rest' });
  handlers.get('timer:always-command')(eventFor(main), { type: 'pick', view: 'planner', activityId: 'dev' });
  command({ type: 'flowrest' });
  command({ type: 'rest', minutes: 0, returnActivityId: 'dev', action: '' });
  assert.deepEqual(forwarded(), []);
  command({ type: 'pick', view: 'planner', activityId: 'dev' });
  command({ type: 'rest', minutes: null, returnActivityId: 'nope', action: '책상 정리' });
  command({ type: 'end' });
  assert.deepEqual(forwarded(), [{ type: 'pick', view: 'planner', activityId: 'dev' }, { type: 'rest', minutes: null, returnActivityId: null, action: '책상 정리' }, { type: 'end' }]);
  command({ type: 'size', width: 300, height: 420 });
  assert.deepEqual([...popup.size], [300, 420]);
  command({ type: 'size', width: null, height: null });
  assert.deepEqual([...popup.size], [176, 128]);
  // 남은 계획: 목록에 있고 잠기지 않은 것만 넘기고, 멈춤 칸은 높이만 늘린다.
  const planItem = (key, extra = {}) => ({ key, title: key, slot: '오후', earlier: false, checked: false, locked: false, ...extra });
  handlers.get('timer:always')(eventFor(main), always({ plans: { slot: '오후', failed: false, items: [planItem('a'), planItem('b', { locked: true }), { key: 3 }] } }));
  assert.deepEqual(JSON.parse(JSON.stringify(popup.last().idleView.plans.items)), [planItem('a'), planItem('b', { locked: true })]);
  const beforePlans = forwarded().length;
  command({ type: 'plan', key: 'nope', checked: true });
  command({ type: 'plan', key: 'b', checked: true });
  command({ type: 'plan', key: 'a' });
  command({ type: 'plan', key: 'a', checked: true });
  assert.deepEqual(forwarded().slice(beforePlans), [{ type: 'plan', key: 'a', checked: true }]);
  command({ type: 'size', width: null, height: 170 });
  assert.deepEqual([...popup.size], [176, 170]);
  command({ type: 'size', width: null, height: null });
  main.minimized = true;
  command({ type: 'app' });
  assert.equal(main.minimized, false, '✕ on the idle popup did not reveal the app');
  assert.equal(popup.visible, false, '✕ on the idle popup left the popup open');
  assert.equal(main.sent.filter(x => x.name === 'timer:popup-hidden').at(-1).data, true);

  // 정지 요청(휴식 버튼 포함)이 오면 팝업에 넘기고, 그때만 일한 만큼 휴식을 넘긴다.
  handlers.get('timer:always')(eventFor(main), always({ prompt: { key: 'k1', finished: { name: '개발', color: '#8b5cf6', seconds: 490, activityId: 'dev' }, rest: { minutes: 5 } } }));
  assert.equal(popup.last().idleView.prompt.rest.minutes, 5);
  command({ type: 'flowrest' });
  assert.deepEqual(forwarded().at(-1), { type: 'flowrest' });

  // 타이머를 켜면 같은 창이 타이머 팝업, 팝업의 ■ 정지는 창을 남겨 멈춤으로 바꾸고 앱은 그대로 둔다.
  await invokes.get('timer:start')(eventFor(main), { actName: '개발', color: '#8b5cf6', startTs: Date.now(), startLabel: '13:00' });
  assert.equal(windows.length, 2, 'Starting a timer opened a second popup');
  assert.equal(popup.last().mode, undefined);
  assert.equal(popup.visible, true, 'Starting a timer did not bring back the popup closed with ✕');
  main.minimized = true;
  handlers.get('timer:stop-from-popup')(eventFor(popup), { reveal: false });
  assert.equal(popup.dead, false);
  assert.equal(popup.last().mode, 'idle');
  assert.equal(main.minimized, true, 'Stop in the popup revealed the app');
  assert.deepEqual({ ...main.sent.filter(x => x.name === 'timer:stopped').at(-1).data }, { reveal: false });
  // ✕는 앱을 띄운다.
  await invokes.get('timer:start')(eventFor(main), { actName: '개발', color: '#8b5cf6', startTs: Date.now(), startLabel: '13:00' });
  handlers.get('timer:stop-from-popup')(eventFor(popup), { reveal: true });
  assert.equal(main.minimized, false, '✕ did not reveal the app');
  assert.equal(popup.last().mode, 'idle');
  assert.equal(popup.visible, false, '✕ left the idle popup open');
  // 앱에서 정지해도 창을 닫지 않고 멈춤으로 바꾼다.
  await invokes.get('timer:start')(eventFor(main), { actName: '개발', color: '#8b5cf6', startTs: Date.now(), startLabel: '13:00' });
  assert.equal(popup.visible, true);
  handlers.get('timer:close')(eventFor(main));
  assert.equal(popup.dead, false);
  assert.equal(popup.last().mode, 'idle');

  // 휴식도 같은 창이고, 휴식이 끝나 팝업을 닫으면 멈춤으로 돌아간다. 휴식 팝업에는 돌아갈 활동·복귀 후 첫 행동이 간다.
  const restStart = Date.now();
  assert.equal((await invokes.get('rest:open-popup')(eventFor(main), { actName: '휴식', color: '#6366f1', startTs: restStart, endTs: restStart + 300000,
    returnName: '개발', action: '보고서 열기', always: true })).ok, true);
  assert.equal(popup.last().mode, 'rest');
  assert.deepEqual([popup.last().returnName, popup.last().action, popup.last().always], ['개발', '보고서 열기', true]);
  // 휴식 팝업의 돌아가기·다른 활동은 끝나기 전에도 메인 창에 넘긴다.
  const key = restStart + ':' + (restStart + 300000);
  handlers.get('rest:popup-command')(eventFor(popup), { type: 'back', key });
  handlers.get('rest:popup-command')(eventFor(popup), { type: 'other', key });
  assert.deepEqual(main.sent.filter(x => x.name === 'rest:command').map(x => x.data.type), ['back', 'other']);
  handlers.get('rest:close-popup')(eventFor(main));
  assert.equal(popup.dead, false);
  assert.equal(popup.last().mode, 'idle');

  // 끄면 멈춤 창을 닫는다.
  handlers.get('timer:always')(eventFor(main), null);
  assert.equal(popup.dead, true);
});

test('팝업 우클릭 메뉴: 자리·최소화를 바로 바꿔 앱에 저장하게 알리고, 숨긴 팝업은 앱이나 다음 타이머에 다시 뜬다', async () => {
  const { handlers, invokes, windows, main, eventFor } = launchMain();
  const timer = startTs => invokes.get('timer:start')(eventFor(main), { actName: '개발', color: '#8b5cf6', startTs, startLabel: '13:00', position: 'right' });
  await timer(1000);
  const popup = windows[1];
  popup.ready();
  const looks = () => main.sent.filter(x => x.name === 'timer:popup-look').map(x => ({ ...x.data }));
  const hidden = () => main.sent.filter(x => x.name === 'timer:popup-hidden').map(x => x.data);
  const openMenu = point => {
    handlers.get('timer:menu')(eventFor(popup), point);
    const menu = windows.at(-1);
    menu.ready();
    return menu;
  };

  // 끌어서 옮기는 칸 우클릭: Windows 기본 메뉴 대신 메뉴 창을 지금 자리·최소화와 함께 띄운다.
  let prevented = false;
  popup.events.get('system-context-menu')({ preventDefault: () => { prevented = true; } }, { x: 900, y: 700 });
  assert.equal(prevented, true, 'Windows system menu still opens');
  const menu = windows[2];
  assert.equal(menu.visible, false);
  menu.ready();
  assert.deepEqual({ ...menu.sent.at(-1).data }, { position: 'right', compact: false });
  handlers.get('timer-menu:size')(eventFor(menu), { width: 176, height: 200 });
  assert.equal(menu.visible, true);
  assert.deepEqual({ ...menu.bounds }, { x: 824, y: 600, width: 176, height: 200 }, 'Menu was not kept on screen');
  // 메뉴 창이 아닌 곳에서 온 선택은 무시한다.
  handlers.get('timer-menu:choose')(eventFor(popup), { type: 'position', position: 'top-left' });
  assert.equal(menu.dead, false);
  handlers.get('timer-menu:choose')(eventFor(menu), { type: 'position', position: 'top-right' });
  assert.equal(menu.dead, true);
  assert.deepEqual([...popup.position], [1000 - 176 - 28, 16], 'Popup did not move to the top right');
  assert.deepEqual(looks(), [{ position: 'top-right' }]);

  // 최소화는 켜고 끈다. 메뉴 창을 다시 열면 앞의 메뉴는 닫는다.
  const first = openMenu({ x: 10, y: 10 });
  const second = openMenu({ x: 10, y: 10 });
  assert.equal(first.dead, true);
  assert.deepEqual({ ...second.sent.at(-1).data }, { position: 'top-right', compact: false });
  handlers.get('timer-menu:choose')(eventFor(second), { type: 'compact' });
  assert.equal(popup.last().compact, true);
  assert.deepEqual([...popup.size], [136, 66]);
  assert.deepEqual(looks().at(-1), { compact: true });
  handlers.get('timer-menu:choose')(eventFor(openMenu({ x: 10, y: 10 })), { type: 'position', position: 'nowhere' });
  assert.equal(looks().length, 2, 'Unknown position was accepted');

  // 숨기기: 같은 타이머를 다시 보내도 숨긴 채, 앱의 '팝업 다시 띄우기'로 다시 뜬다.
  handlers.get('timer-menu:choose')(eventFor(openMenu({ x: 10, y: 10 })), { type: 'hide' });
  assert.equal(popup.visible, false);
  assert.deepEqual(hidden(), [true]);
  assert.equal(await invokes.get('timer:popup-hidden')(eventFor(main)), true);
  assert.equal(await invokes.get('timer:popup-hidden')(eventFor(popup)), false, 'Hidden state leaked to the popup');
  await timer(1000);
  assert.equal(popup.visible, false, 'Resending the same timer showed the hidden popup');
  handlers.get('timer:show-popup')(eventFor(popup));
  assert.equal(popup.visible, false, 'Popup could show itself');
  handlers.get('timer:show-popup')(eventFor(main));
  assert.equal(popup.visible, true);
  assert.deepEqual(hidden(), [true, false]);

  // 다시 숨겨도 다음 타이머를 시작하면 다시 뜬다.
  handlers.get('timer-menu:choose')(eventFor(openMenu({ x: 10, y: 10 })), { type: 'hide' });
  await timer(5000);
  assert.equal(popup.visible, true, 'Next timer did not bring back the hidden popup');
  assert.deepEqual(hidden(), [true, false, true, false]);
});

test('설치 종료 요청: 켜 둔 타이머가 없으면 앱을 끄고, 있으면 기록·정지를 요청한 뒤 저장이 끝나면 끈다', () => {
  const { handlers, notifications, main, eventFor, appEvents, quits } = launchMain();
  const secondInstance = appEvents.get('second-instance');

  // 메인 창만 타이머 상태를 알릴 수 있다.
  handlers.get('timer:running')({ sender: {}, senderFrame: {} }, true);
  secondInstance({}, ['Planer.exe', '--quit-for-install']);
  assert.equal(quits.length, 1);

  handlers.get('timer:running')(eventFor(main), true);
  secondInstance({}, ['Planer.exe', '--quit-for-install']);
  secondInstance({}, ['Planer.exe', '--quit-for-install']);
  assert.equal(quits.length, 1, 'Quit before the running timer was saved');
  assert.equal(main.sent.filter(x => x.name === 'timer:stop-for-quit').length, 1, 'Stop request should be sent once');
  assert.equal(notifications.length, 0);

  // 렌더러가 기록을 저장하고 타이머가 없다고 알리면 그때 끈다.
  handlers.get('timer:running')(eventFor(main), false);
  assert.equal(quits.length, 2);
});

test('기기에만 저장한 기록: 창 닫기·업데이트는 묻지 않고, 설치 종료 요청은 서버가 받을 때까지 끄지 않는다', () => {
  const { handlers, main, eventFor, appEvents, quits, dialogs } = launchMain();
  handlers.get('timer:running')(eventFor(main), false, true);
  appEvents.get('second-instance')({}, ['Planer.exe', '--quit-for-install']);
  assert.equal(quits.length, 0, 'Quit before the offline record was sent');
  handlers.get('timer:running')(eventFor(main), false, false);
  assert.equal(quits.length, 1);

  handlers.get('timer:running')(eventFor(main), false, true);
  main.close();
  assert.equal(main.dead, true);
  assert.equal(dialogs.length, 0, 'Said the stored record would be lost');
});

test('창 닫기: 켜 둔 타이머가 없으면 바로 닫고, 있으면 한 번 물어 취소하면 남기고 확인하면 닫는다', () => {
  const idle = launchMain();
  idle.main.close();
  assert.equal(idle.main.dead, true);
  assert.equal(idle.dialogs.length, 0, 'Asked without a running timer');

  const { handlers, main, eventFor, dialogs, dialogAnswer } = launchMain();
  handlers.get('timer:running')(eventFor(main), true);
  main.minimized = true; // 타이머를 시작하면 메인 창은 내려가 있다
  main.close();
  assert.equal(main.dead, false, 'Closed and lost the running timer');
  assert.equal(main.minimized, false, 'Asked behind a minimized window');
  assert.equal(dialogs.length, 1);
  assert.equal(dialogs[0].cancelId, 1);
  dialogAnswer.button = 0;
  main.close();
  assert.equal(main.dead, true);
  assert.equal(dialogs.length, 2, 'Asked twice after confirming');
});

test('창 닫기: 화면을 새로 불러오면 타이머가 사라졌으므로 묻지 않는다', () => {
  const { handlers, main, eventFor, dialogs } = launchMain();
  handlers.get('timer:running')(eventFor(main), true);
  main.loadEvents.get('did-navigate')?.();
  main.close();
  assert.equal(main.dead, true);
  assert.equal(dialogs.length, 0);
});

test('업데이트 지금 다시 시작: 켜 둔 타이머가 있으면 설치하지 않고 알린다', () => {
  const { handlers, main, eventFor, dialogs, updater, appEvents } = launchMain({ packaged: true });
  try {
    updater.emit('update-downloaded', { version: '9.9.9' });
    handlers.get('timer:running')(eventFor(main), true);
    handlers.get('update:install')(eventFor(main));
    assert.equal(updater.installs, 0, 'Installed while a timer was running');
    assert.equal(dialogs.length, 1);
    handlers.get('timer:running')(eventFor(main), false);
    handlers.get('update:install')(eventFor(main));
    assert.equal(updater.installs, 1);
    assert.equal(dialogs.length, 1);
  } finally { appEvents.get('before-quit')(); }
});
