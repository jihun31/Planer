const { app, BrowserWindow, shell, ipcMain, screen, Notification, powerMonitor, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { readDesktopConfig, startGoogleLogin } = require('./google-auth.cjs');

const isDev = !app.isPackaged;
const mainUrl = isDev ? 'http://localhost:5173/' : pathToFileURL(path.join(__dirname, '../dist/index.html')).href;
const timerUrl = pathToFileURL(path.join(__dirname, 'timer-popup.html')).href;
const galleryUrl = pathToFileURL(path.join(__dirname, 'gallery.html')).href;
let mainWindow = null, timerWindow = null, galleryWindow = null, loginSession = null;
let stopGalleryWatch = () => {};
let timerStopPending = false;
let timerMode = 'elapsed';
let timerState = null;
// 타이머 팝업 펫: { arts: 그림 번호별 { src, ratio, width } | null, schedule: [{ at, art }] }. 펫이 없으면 null.
let timerPet = null;
let timerPetTimeout = null;
let clearRestReminder = () => {};
let stopAutoUpdate = () => {};

// Planner는 한 번만 실행한다. 두 번째 실행은 이미 떠 있는 창을 앞으로 가져오고 끝난다.
// 둘이 함께 돌면 휴식 알림과 타이머 팝업이 두 개씩 생긴다.
const hasInstanceLock = app.requestSingleInstanceLock();
if (!hasInstanceLock) {
  if (isDev) console.warn('[planer] 이미 실행 중인 Planner가 있어 그 창을 앞으로 가져오고 종료합니다.');
  app.quit();
}

function revealMain() {
  if (!mainWindow || mainWindow.isDestroyed()) { createMainWindow(); return; }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

function sendRestCommand(type, key) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('rest:command', { type, key });
}

function fromWindow(event, win, expectedUrl) {
  let samePage = false;
  try {
    const actual = new URL(event.senderFrame.url);
    const expected = new URL(expectedUrl);
    samePage = actual.protocol === expected.protocol && actual.host === expected.host
      && actual.pathname === expected.pathname;
  } catch { /* Reject malformed sender URLs. */ }
  return !!win && !win.isDestroyed() && event.sender === win.webContents
    && event.senderFrame === win.webContents.mainFrame
    && samePage;
}
const fromMain = event => fromWindow(event, mainWindow, mainUrl);
const fromTimer = event => fromWindow(event, timerWindow, timerUrl);
const fromGallery = event => fromWindow(event, galleryWindow, galleryUrl);

if (hasInstanceLock) {
require('./note-image-store.cjs').registerNoteImages(ipcMain, fromMain, () => path.join(app.getPath('userData'), 'note-images'));

const { createGalleryStore, registerGalleryIpc } = require('./gallery-store.cjs');
const galleryStore = createGalleryStore(() => process.env.PLANER_GALLERY_DIR || path.join(app.getPath('userData'), 'gallery'));
registerGalleryIpc({ ipcMain, shell, fromGallery, store: galleryStore });

const musicDir = () => path.join(app.getPath('userData'), 'music');
ipcMain.handle('music:read', async event => {
  if (!fromMain(event)) return { error: '음악 폴더를 열 권한이 없어요.' };
  try { return { files: await require('./music-files.cjs').readMusicFiles(musicDir()) }; }
  catch (error) { return { error: error.code ? '음악 폴더의 파일을 읽을 수 없어요.' : error.message }; }
});
ipcMain.handle('music:open-folder', async event => {
  if (!fromMain(event)) return false;
  await fs.promises.mkdir(musicDir(), { recursive: true });
  return !(await shell.openPath(musicDir()));
});

function openGalleryWindow() {
  if (galleryWindow && !galleryWindow.isDestroyed()) {
    if (galleryWindow.isMinimized()) galleryWindow.restore();
    if (!galleryWindow.isVisible()) galleryWindow.show();
    galleryWindow.focus();
    return;
  }
  const win = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 640,
    minHeight: 500,
    show: false,
    backgroundColor: '#14181c',
    title: '작품 갤러리',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.ico'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'gallery-preload.cjs'),
    },
  });
  galleryWindow = win;
  // 숨긴 창을 최대화하면 바로 최대화된 모습으로 나타난다.
  win.maximize();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== galleryUrl) event.preventDefault();
  });
  win.webContents.on('before-input-event', (event, input) => {
    const zoomModifier = process.platform === 'darwin' ? input.meta : input.control;
    if (input.type !== 'keyDown' || !zoomModifier || input.alt) return;
    if (input.key !== '=' && input.key !== '+' && input.code !== 'NumpadAdd') return;
    event.preventDefault();
    win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5);
  });
  stopGalleryWatch();
  stopGalleryWatch = galleryStore.watch(() => {
    if (galleryWindow && !galleryWindow.isDestroyed()) {
      galleryWindow.webContents.send('gallery:external-change');
    }
  });
  win.on('closed', () => {
    if (galleryWindow === win) {
      galleryWindow = null;
      stopGalleryWatch();
      stopGalleryWatch = () => {};
    }
  });
  win.loadURL(galleryUrl);
}

ipcMain.handle('gallery:open', event => {
  if (!fromMain(event)) return { ok: false, code: 'desktop/forbidden' };
  openGalleryWindow();
  return { ok: true };
});

let uiTextStore;
const uiTextPath = () => isDev ? path.join(__dirname,'../local-data/ui-text-edits.json')
  : path.join(app.getPath('userData'),'ui-text-edits.json');
function getUiTextStore() {
  return uiTextStore ||= require('./ui-text-store.cjs').createUiTextStore(uiTextPath());
}
ipcMain.handle('ui-text:read',async event => {
  if (!fromMain(event)) return {ok:false,code:'desktop/forbidden'};
  try {return {ok:true,data:await getUiTextStore().read(),path:uiTextPath()};}
  catch {return {ok:false,code:'text/read-failed'};}
});
ipcMain.handle('ui-text:save',async (event,section,items) => {
  if (!fromMain(event)) return {ok:false,code:'desktop/forbidden'};
  try {return {ok:true,data:await getUiTextStore().save(section,items),path:uiTextPath()};}
  catch {return {ok:false,code:'text/save-failed'};}
});
ipcMain.handle('ui-text:show-file',async event => {
  if (!fromMain(event)) return {ok:false,code:'desktop/forbidden'};
  try {await fs.promises.access(uiTextPath());shell.showItemInFolder(uiTextPath());return {ok:true};}
  catch {return {ok:false,code:'text/file-not-found'};}
});

const windowStatePath = () => isDev ? path.join(__dirname, '../local-data/window-state.json')
  : path.join(app.getPath('userData'), 'window-state.json');

function createMainWindow() {
  const { loadWindowState, trackWindowState } = require('./window-state.cjs');
  const minWidth = 800, minHeight = 600;
  const workAreas = screen.getAllDisplays().map(display => display.workArea);
  const { bounds, maximized } = loadWindowState(windowStatePath(), { workAreas, minWidth, minHeight });
  mainWindow = new BrowserWindow({
    ...bounds, minWidth, minHeight, show: false,
    title: 'Planner', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.ico'),
    webPreferences: {
      nodeIntegration: false, contextIsolation: true, sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  if (maximized) mainWindow.maximize();
  mainWindow.show();
  trackWindowState(mainWindow, windowStatePath());
  mainWindow.loadURL(mainUrl);
  mainWindow.webContents.on('before-input-event', (event, input) => {
    const zoomModifier = process.platform === 'darwin' ? input.meta : input.control;
    if (input.type !== 'keyDown' || !zoomModifier || input.alt) return;
    if (input.key !== '=' && input.key !== '+' && input.code !== 'NumpadAdd') return;

    event.preventDefault();
    // Match Electron's built-in zoom menu step.
    mainWindow.webContents.setZoomLevel(mainWindow.webContents.getZoomLevel() + 0.5);
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainUrl) event.preventDefault();
  });
  const openExternalLink = ({ url }) => {
    try {
      const target = new URL(url);
      if (target.protocol === 'https:' || target.protocol === 'http:') {
        shell.openExternal(target.href).catch(() => {});
      }
    } catch { /* Ignore malformed external links. */ }
    return { action: 'deny' };
  };
  mainWindow.webContents.setWindowOpenHandler(details => {
    if (details.url === 'about:blank' && details.frameName === 'planner-music-detail') {
      return { action: 'allow', overrideBrowserWindowOptions: {
        autoHideMenuBar: true, webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
      } };
    }
    return openExternalLink(details);
  });
  mainWindow.webContents.on('did-create-window', win => {
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.setWindowOpenHandler(openExternalLink);
  });
  mainWindow.on('closed', () => {
    loginSession?.cancel();
    mainWindow = null;
    timerStopPending = false;
    clearRestReminder();
    closeCheckInNotification();
    closeNudgeNotifications();
    if (timerWindow && !timerWindow.isDestroyed()) timerWindow.close();
  });
}

// 펫 그림 팝업의 폭 = 테두리 4 + 좌우 안쪽 여백 20 + 그림 폭 + 간격 8 + 시간 칸 86 (높이는 일반 팝업과 같은 128).
const TIMER_PET_CHROME_WIDTH = 4 + 20 + 8 + 86;
const TIMER_PET_IMAGE = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;

function readTimerPet(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.arts) || raw.arts.length !== 6
    || !Array.isArray(raw.schedule) || raw.schedule.length < 1 || raw.schedule.length > 6) return null;
  const arts = raw.arts.map(art => (art && typeof art.src === 'string' && art.src.length <= 2_000_000
    && TIMER_PET_IMAGE.test(art.src) && Number.isFinite(art.ratio) && art.ratio > 0 && art.ratio <= 10
    && Number.isInteger(art.width) && art.width >= 1 && art.width <= 116 ? { src: art.src, ratio: art.ratio, width: art.width } : null));
  const schedule = raw.schedule.map(entry => ({ at: entry?.at, art: entry?.art }));
  if (schedule.some(({ at, art }) => !Number.isSafeInteger(at) || !Number.isInteger(art) || art < 0 || art > 5 || !arts[art])) return null;
  schedule.sort((a, b) => a.at - b.at);
  return { arts, schedule };
}

// 지금 보여 줄 그림: 일정에서 시각이 지난 마지막 항목(아직 시작 전이면 첫 항목).
function currentTimerPetArt(now = Date.now()) {
  if (!timerPet) return null;
  let entry = timerPet.schedule[0];
  for (const next of timerPet.schedule) if (next.at <= now) entry = next;
  return timerPet.arts[entry.art];
}

function placeTimerWindow(win, isRest, isCompact, position, petWidth = 0) {
  // 메인 창이 있는 모니터에 띄운다. 최소화된 창은 getBounds가 화면 밖 좌표라 복원 시 크기를 쓴다.
  const mainAlive = mainWindow && !mainWindow.isDestroyed();
  const display = mainAlive ? screen.getDisplayMatching(mainWindow.getNormalBounds()) : screen.getPrimaryDisplay();
  const { x, y, width, height } = display.workArea;
  const popupWidth = isCompact ? 136 : petWidth ? TIMER_PET_CHROME_WIDTH + petWidth : 176;
  // 휴식 팝업도 펫 그림이 있으면 기록 타이머와 같은 높이(그림 84px)를 쓴다.
  const popupHeight = isCompact ? 66 : (isRest && !petWidth ? 112 : 128);
  // Keep the center fixed by trimming both sides of each popup equally.
  // 펫 그림 팝업은 그림 폭에 따라 창 폭이 바뀌므로 화면 가장자리 쪽 끝을 일반 팝업과 같은 자리에 고정한다.
  const previousWidth = isRest ? 184 : 200;
  const sideMargin = isCompact ? 16 : 16 + (previousWidth - 176) / 2;
  win.setResizable(true);
  win.setSize(popupWidth, popupHeight);
  win.setResizable(false);
  win.setPosition(position === 'left' ? x + sideMargin : x + width - popupWidth - sideMargin, y + height - popupHeight - 16);
}

// 펫 그림이 있으면 창 크기를 그림에 맞추고, 다음 단계로 바뀌는 시각에 다시 맞추도록 예약한다.
function showTimerState(win, focus) {
  clearTimeout(timerPetTimeout);
  timerPetTimeout = null;
  const { mode, compact, position } = timerState;
  const isRest = mode === 'rest';
  // 펫 그림은 최소화가 아닐 때만(휴식 팝업도 같다).
  const art = compact ? null : currentTimerPetArt();
  placeTimerWindow(win, isRest, compact, position, art?.width ?? 0);
  if (focus) win.focus();
  const { position: _position, ...data } = timerState;
  win.webContents.send('timer:data', { ...data, pet: art ? { src: art.src, width: art.width } : null });
  if (!art) return;
  const next = timerPet.schedule.find(entry => entry.at > Date.now());
  if (!next) return;
  timerPetTimeout = setTimeout(() => {
    if (timerWindow === win && !win.isDestroyed() && timerMode !== 'rest') showTimerState(win, false);
  }, Math.min(next.at - Date.now() + 50, 2 ** 31 - 1));
}

function createTimerWindow(data) {
  if (!data || typeof data.actName !== 'string' || data.actName.length > 500 ||
      !Number.isFinite(data.startTs) || typeof data.color !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(data.color)) return false;
  const isRest = data.mode === 'rest';
  const isCompact = data.compact === true;
  const position = data.position === 'left' ? 'left' : 'right';
  if (isRest && (!Number.isSafeInteger(data.startTs) || (data.endTs !== null &&
      (!Number.isSafeInteger(data.endTs) || data.endTs < data.startTs)))) return false;
  if (timerWindow && !timerWindow.isDestroyed() && isRest !== (timerMode === 'rest')) return false;
  timerMode = isRest ? 'rest' : 'elapsed';
  const safeData = {
    ...(isRest ? { mode: 'rest', endTs: data.endTs, key: data.startTs + ':' + data.endTs } : {}),
    actName: data.actName, startTs: data.startTs, color: data.color,
    startLabel: typeof data.startLabel === 'string' ? data.startLabel.slice(0, 30) : '',
    compact: isCompact, position,
  };
  timerState = safeData;
  timerPet = readTimerPet(data.pet);
  if (timerWindow && !timerWindow.isDestroyed()) {
    if (isRest && data.reveal && !timerWindow.webContents.isLoading()) timerWindow.show();
    showTimerState(timerWindow, !isRest);
    return true;
  }
  const win = new BrowserWindow({
    width: isCompact ? 136 : 176, height: isCompact ? 66 : (isRest ? 112 : 128), resizable: false, show: !isRest,
    alwaysOnTop: true, frame: false, backgroundColor: '#ffffff', skipTaskbar: true,
    webPreferences: {
      nodeIntegration: false, contextIsolation: true, sandbox: true,
      preload: path.join(__dirname, 'timer-popup-preload.cjs'),
    },
  });
  timerWindow = win;
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.once('did-finish-load', () => {
    if (!win.isDestroyed()) showTimerState(win, false);
  });
  if (isRest) win.once('ready-to-show', () => { if (!win.isDestroyed()) win.showInactive(); });
  win.loadURL(timerUrl);
  win.on('close', () => {
    if (timerStopPending && mainWindow && !mainWindow.isDestroyed()) {
      revealMain();
      mainWindow.webContents.send('timer:stopped');
    }
    timerStopPending = false;
  });
  win.on('closed', () => {
    if (timerWindow !== win) return;
    timerWindow = null;
    timerPet = null;
    clearTimeout(timerPetTimeout);
  });
  placeTimerWindow(win, isRest, isCompact, position, isCompact ? 0 : currentTimerPetArt()?.width ?? 0);
  return true;
}

ipcMain.handle('auth:google', async event => {
  if (!fromMain(event)) return { ok: false, code: 'desktop/forbidden' };
  if (loginSession) return { ok: false, code: 'desktop/busy' };
  let config;
  try {
    config = readDesktopConfig(JSON.parse(fs.readFileSync(path.join(__dirname, 'google-oauth.json'), 'utf8')));
  } catch { return { ok: false, code: 'desktop/config-missing' }; }
  const session = startGoogleLogin({ config, openExternal: url => shell.openExternal(url) });
  loginSession = session;
  try {
    const credential = await session.result;
    if (!fromMain(event)) return { ok: false, code: 'desktop/cancelled' };
    revealMain();
    return { ok: true, ...credential };
  } catch (error) {
    return { ok: false, code: error.code || 'desktop/login-failed' };
  } finally { if (loginSession === session) loginSession = null; }
});
ipcMain.on('auth:cancel', event => { if (fromMain(event)) loginSession?.cancel(); });
ipcMain.handle('notes:link-preview',async (event,url) => {
  if (!fromMain(event)) return {ok:false,code:'desktop/forbidden'};
  if (typeof url !== 'string' || url.length > 4096) return {ok:false};
  try {
    const data = await require('./link-preview.cjs').loadLinkPreview(url);
    return fromMain(event) ? {ok:true,...data} : {ok:false};
  } catch {return {ok:false};}
});
ipcMain.handle('notes:youtube-title', async (event,id) => {
  if (!fromMain(event)) return {ok:false,code:'desktop/forbidden'};
  if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) return {ok:false};
  try {
    const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`,
      {credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000)});
    if (!response.ok || !fromMain(event)) return {ok:false};
    const {title,author_name:author} = await response.json();
    return typeof title === 'string' && title.trim() && title.length <= 500
      ? {ok:true,title:title.trim(),author:typeof author === 'string' ? author.slice(0,200) : ''} : {ok:false};
  } catch { return {ok:false}; }
});
ipcMain.on('window:minimize-main', event => { if (fromMain(event)) mainWindow.minimize(); });
// 타이머 팝업을 여는 유일한 통로. 타이머를 시작할 때는 메인 창을 내리고,
// 이미 도는 타이머를 팝업으로 옮길 때는 { minimize: false }로 창을 그대로 둔다.
ipcMain.handle('timer:start', (event, data, options) => {
  if (!fromMain(event)) return { ok: false, code: 'desktop/forbidden' };
  if (!createTimerWindow(data)) return { ok: false, code: 'desktop/invalid-timer' };
  if (options?.minimize !== false) mainWindow.minimize();
  return { ok: true };
});
ipcMain.on('timer:close', event => {
  if (!fromMain(event)) return;
  timerStopPending = false;
  if (timerWindow && !timerWindow.isDestroyed()) timerWindow.close();
});
ipcMain.on('timer:pet', (event, pet) => {
  if (!fromMain(event) || timerMode === 'rest' || !timerState || !timerWindow || timerWindow.isDestroyed()) return;
  timerPet = readTimerPet(pet);
  if (!timerWindow.webContents.isLoading()) showTimerState(timerWindow, false);
});
ipcMain.handle('rest:open-popup', (event, data) => {
  if (!fromMain(event)) return { ok: false };
  return { ok: createTimerWindow({ ...data, mode: 'rest' }) };
});
ipcMain.on('rest:close-popup', (event, restore) => {
  if (!fromMain(event)) return;
  if (restore === true) revealMain();
  if (timerMode === 'rest' && timerWindow && !timerWindow.isDestroyed()) {
    timerWindow.destroy();
    timerWindow = null;
  }
});
ipcMain.on('rest:popup-command', (event, command) => {
  if (!fromTimer(event) || timerMode !== 'rest' || !timerState || command?.key !== timerState.key) return;
  const { type, key } = command;
  if (type === 'hide') { timerWindow.hide(); return; }
  if (type === 'end' || (type === 'expire' && timerState.endTs !== null && timerState.endTs <= Date.now())) {
    sendRestCommand(type, key);
  }
});
ipcMain.on('timer:stop-from-popup', event => {
  if (!fromTimer(event) || timerMode === 'rest') return;
  timerStopPending = true;
  timerWindow.close();
});
// 돈까스 인증을 안 했을 때 렌더러가 요청하는 Windows 알림. 닫을 때까지 화면에 남고, 누르면 인증 탭을 연다.
// 앱을 끌 때 지운다: 남겨 두면 누르거나 닫을 때 Windows가 꺼진 앱을 다시 켠다. 못 본 알림은 앱을 다시 켤 때 렌더러가 다시 띄운다.
// 같은 id로 다시 띄우면 Windows가 이전 알림을 바꿔 끼운다.
let checkInNotification = null;
function closeCheckInNotification() {
  checkInNotification?.close();
  checkInNotification = null;
}
const openCheckIn = () => {
  revealMain();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('checkin:open');
};
ipcMain.on('checkin:show-alert', (event, data) => {
  if (!fromMain(event) || typeof data?.title !== 'string' || typeof data?.body !== 'string'
    || data.title.length > 200 || data.body.length > 1000 || !Notification.isSupported()) return;
  const target = data.target === 'groups' ? 'groups' : 'checkin';
  checkInNotification?.close();
  const options = { id: 'checkin-alert', groupId: 'checkin', title: data.title, body: data.body };
  if (process.platform === 'win32') options.toastXml = require('./checkin-toast.cjs').checkInToastXml(data.title, data.body, target);
  checkInNotification = new Notification(options);
  // Windows는 누르면 planer://checkin 또는 planer://friends로 앱을 다시 실행하고, 그 요청을 second-instance가 받는다
  if (process.platform !== 'win32') checkInNotification.on('click', target === 'groups' ? openFriends : openCheckIn);
  checkInNotification.show();
});
// 친구 그룹 깨우기 알림. 보낸 사람마다 하나씩(같은 사람이 다시 깨우면 바꿔 끼움) 띄우고, 누르면 친구 그룹 탭을 연다.
// 왼쪽 그림은 렌더러가 그린 보낸 사람의 펫 PNG를 임시 폴더에 저장해 쓴다(내용이 같으면 같은 파일).
// 앱을 끌 때 지운다: 남겨 두면 누를 때 Windows가 꺼진 앱을 다시 켠다.
const nudgeNotifications = new Map();
function closeNudgeNotifications() {
  for (const notification of nudgeNotifications.values()) notification.close();
  nudgeNotifications.clear();
}
const openFriends = () => {
  revealMain();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('groups:open');
};
function saveNudgeIcon(png) {
  try {
    const dir = path.join(app.getPath('temp'), 'planer-nudge-icons');
    const file = path.join(dir, `${require('node:crypto').createHash('sha1').update(png).digest('hex')}.png`);
    if (!fs.existsSync(file)) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, png);
    }
    return file;
  } catch { return null; }
}
ipcMain.on('groups:nudge-alert', (event, data) => {
  if (!fromMain(event) || !Notification.isSupported()) return;
  const { readNudgeAlert, nudgeToastXml } = require('./nudge-toast.cjs');
  const alert = readNudgeAlert(data);
  if (!alert) return;
  const iconPath = alert.icon ? saveNudgeIcon(alert.icon) : null;
  nudgeNotifications.get(alert.id)?.close();
  const options = { id: `nudge-${alert.id}`, groupId: 'nudge', title: alert.text, body: '' };
  if (process.platform === 'win32') options.toastXml = nudgeToastXml(alert.text, iconPath);
  else if (iconPath) options.icon = iconPath;
  const notification = new Notification(options);
  nudgeNotifications.set(alert.id, notification);
  if (process.platform !== 'win32') notification.on('click', openFriends);
  notification.on('close', () => { if (nudgeNotifications.get(alert.id) === notification) nudgeNotifications.delete(alert.id); });
  notification.show();
});
app.on('second-instance', (_event, argv) => {
  if (argv.some(require('./checkin-toast.cjs').isCheckInUrl)) openCheckIn();
  else if (argv.some(require('./nudge-toast.cjs').isFriendsUrl)) openFriends();
  else revealMain();
});
app.whenReady().then(() => {
  const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write']);
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(ALLOWED_PERMISSIONS.has(permission));
  });
  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => ALLOWED_PERMISSIONS.has(permission));
  const { registerRestReminder } = require('./rest-reminder.cjs');
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.planer.app');
    // 인증 알림 버튼이 여는 planer:// 주소를 설치된 앱에 연결한다 (개발 중에는 electron.exe가 등록되므로 하지 않음)
    if (!isDev) app.setAsDefaultProtocolClient('planer');
  }
  clearRestReminder = registerRestReminder({
    ipcMain, powerMonitor, Notification, fromMain, revealMain,
    onElapsed: key => sendRestCommand('expire', key),
  });
  // 설치본에서만 자동 업데이트 (개발 중에는 끔). 개발 모드나 시작 실패 시에도 기본 상태를 반환한다.
  let autoUpdateRegistered = false;
  if (!isDev) {
    try {
      const { autoUpdater } = require('electron-updater');
      stopAutoUpdate = require('./auto-update.cjs').setupAutoUpdate({ autoUpdater, ipcMain, isAllowed: fromMain, getWindow: () => mainWindow }).stop;
      autoUpdateRegistered = true;
    } catch (error) { console.warn('[auto-update] 시작 실패', error?.message || error); }
  }
  if (!autoUpdateRegistered) {
    ipcMain.handle('update:get-state', event => (fromMain(event) ? { status: 'idle' } : null));
  }
  createMainWindow();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => {
  loginSession?.cancel();
  stopAutoUpdate();
  stopGalleryWatch();
  clearRestReminder();
  closeCheckInNotification();
  closeNudgeNotifications();
});
app.on('activate', () => { if (!mainWindow) createMainWindow(); });
}
