const { app, BrowserWindow, dialog, shell, ipcMain, screen, Notification, powerMonitor, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { readDesktopConfig, startGoogleLogin } = require('./google-auth.cjs');
const { openTimerMenu, closeTimerMenu, POSITIONS: TIMER_POSITIONS } = require('./timer-menu.cjs');

const isDev = !app.isPackaged;
const mainUrl = isDev ? 'http://localhost:5173/' : pathToFileURL(path.join(__dirname, '../dist/index.html')).href;
const timerUrl = pathToFileURL(path.join(__dirname, 'timer-popup.html')).href;
let mainWindow = null, timerWindow = null, galleryView = null, loginSession = null;
let timerStopPending = false;
// 'elapsed' 기록·통제 타이머 | 'rest' 휴식 | 'session' 타이머 없이 같이 집중 세션 팝업만 | 'idle' 팝업 '항상'의 멈춤(타이머 없음)
let timerMode = 'elapsed';
let timerState = null;
// 같이 집중 세션 팝업(readFocusPopup 결과). 있으면 타이머 창이 세션 모양으로 뜬다. focusPet은 타이머가 꺼져 있을 때의 펫 그림.
let focusPopup = null;
let focusPet = null;
// 팝업 '항상'(readAlwaysPopup 결과). 있으면 타이머·휴식·세션이 없을 때 창을 닫지 않고 멈춤 팝업으로 남긴다.
// alwaysPet: 멈춤 팝업의 펫(0단계), idleSince: 멈춘 시각, idlePanelSize: 팝업이 다음 활동·휴식 계획 칸을 펼쳤을 때 요청한 창 크기.
let alwaysPopup = null;
let alwaysPet = null;
let idleSince = 0;
let idlePanelSize = null;
// 타이머 팝업 펫: { arts: 그림 번호별 { src, ratio, width } | null, schedule: [{ at, art }] }. 펫이 없으면 null.
let timerPet = null;
let timerPetTimeout = null;
// 우클릭 메뉴의 '팝업 숨기기': 지금 타이머·휴식·멈춤 동안만 창을 숨긴다.
// 앱의 '팝업 다시 띄우기'를 누르거나, 다른 활동을 시작·정지·휴식하면 다시 보인다.
let popupHidden = false;
let timerRunning = false;
// 정지한 기록을 기기에는 저장했지만 서버가 아직 받지 않았는지. 설치 종료 요청만 이것을 기다린다.
let timerUnsynced = false;
let quitAfterTimerSave = false;
// npm run install:local이 `Planer.exe --quit-for-install`로 켜 둔 앱을 끈다(second-instance로 받는다).
const QUIT_FOR_INSTALL = '--quit-for-install';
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

function fromContents(event, contents, expectedUrl) {
  let samePage = false;
  try {
    const actual = new URL(event.senderFrame.url);
    const expected = new URL(expectedUrl);
    samePage = actual.protocol === expected.protocol && actual.host === expected.host
      && actual.pathname === expected.pathname;
  } catch { /* Reject malformed sender URLs. */ }
  return !!contents && event.sender === contents
    && event.senderFrame === contents.mainFrame
    && samePage;
}
const fromWindow = (event, win, expectedUrl) => !!win && !win.isDestroyed()
  && fromContents(event, win.webContents, expectedUrl);
const fromMain = event => fromWindow(event, mainWindow, mainUrl);
const fromTimer = event => fromWindow(event, timerWindow, timerUrl);
const fromGallery = event => fromContents(event, galleryView?.contents(), galleryView?.url);

function zoomOnCtrlPlus(contents, target) {
  contents.on('before-input-event', (event, input) => {
    const zoomModifier = process.platform === 'darwin' ? input.meta : input.control;
    if (input.type !== 'keyDown' || !zoomModifier || input.alt) return;
    if (input.key !== '=' && input.key !== '+' && input.code !== 'NumpadAdd') return;

    event.preventDefault();
    // Match Electron's built-in zoom menu step.
    target.setZoomLevel(target.getZoomLevel() + 0.5);
  });
}

if (hasInstanceLock) {
require('./note-image-store.cjs').registerNoteImages(ipcMain, fromMain, () => path.join(app.getPath('userData'), 'note-images'));

const { createGalleryStore, registerGalleryIpc } = require('./gallery-store.cjs');
const galleryStore = createGalleryStore(() => process.env.PLANER_GALLERY_DIR || path.join(app.getPath('userData'), 'gallery'));
registerGalleryIpc({ ipcMain, shell, fromGallery, store: galleryStore });
galleryView = require('./gallery-view.cjs').createGalleryView(galleryStore);
ipcMain.handle('gallery:page-url', event => (fromMain(event) ? galleryView.url : null));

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
      webviewTag: true, // 여가 › 작품 화면(gallery-view.cjs가 갤러리 페이지만 붙인다)
    },
  });
  if (maximized) mainWindow.maximize();
  mainWindow.show();
  trackWindowState(mainWindow, windowStatePath());
  mainWindow.loadURL(mainUrl);
  const contents = mainWindow.webContents;
  zoomOnCtrlPlus(contents, contents);
  galleryView.attach(mainWindow);
  contents.on('did-attach-webview', (_event, guest) => zoomOnCtrlPlus(guest, contents));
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
  // 화면을 새로 불러오면 메모리에만 있던 타이머도 사라진다.
  contents.on('did-navigate', () => { timerRunning = false; timerUnsynced = false; });
  mainWindow.on('close', event => {
    if (!timerRunning) return;
    revealMain(); // 타이머를 켜면 창이 내려가 있어, 그대로 물으면 질문이 보이지 않는다.
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning', title: 'Planner', buttons: ['기록하지 않고 종료', '취소'], defaultId: 1, cancelId: 1, noLink: true,
      message: '타이머가 켜져 있어요. 그래도 종료할까요?',
      detail: '지금 종료하면 켜 둔 타이머의 시간이 기록되지 않아요. 기록하려면 취소하고 타이머를 먼저 정지해 주세요.',
    });
    if (choice !== 0) event.preventDefault();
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
  const pet = timerMode === 'session' ? focusPet : timerMode === 'idle' ? alwaysPet : timerPet;
  if (!pet) return null;
  let entry = pet.schedule[0];
  for (const next of pet.schedule) if (next.at <= now) entry = next;
  return pet.arts[entry.art];
}

// 같이 집중 세션 팝업 요청 검사. 시각(endTs)은 렌더러가 서버 시각을 이 기기 시각으로 바꿔 보낸다.
function readFocusPopup(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.key !== 'string' || !raw.key || raw.key.length > 300
    || typeof raw.title !== 'string' || raw.title.length > 100 || !Number.isSafeInteger(raw.durationMin)
    || raw.durationMin < 1 || raw.durationMin > 9999 || !Number.isSafeInteger(raw.endTs)) return null;
  const choices = (Array.isArray(raw.choices) ? raw.choices.slice(0, 200) : [])
    .filter(item => item && typeof item.id === 'string' && item.id && item.id.length <= 200
      && typeof item.name === 'string' && item.name.length <= 200)
    .map(item => ({ id: item.id, name: item.name }));
  return {
    key: raw.key, title: raw.title, durationMin: raw.durationMin, endTs: raw.endTs, choices,
    choice: choices.some(item => item.id === raw.choice) ? raw.choice : choices[0]?.id ?? null,
    again: raw.again === true, hidden: raw.hidden === true, compact: raw.compact === true,
    position: timerPositionOf(raw.position),
  };
}

// 팝업 자리: 왼쪽 위(top-left)·오른쪽 위(top-right)·왼쪽 아래(left)·오른쪽 아래(right, 기본). src/features/planner/timerPreferences.js와 같은 값.
const timerPositionOf = (value) => (TIMER_POSITIONS.includes(value) ? value : 'right');

// 팝업 '항상' 요청 검사: 다음 활동 배지 묶음(기록·통제), 멈춤 팝업의 최근 활동(2개), 정지 후 요청(prompt).
const isHexColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
function readPopupActivity(item) {
  if (!item || typeof item.id !== 'string' || !item.id || item.id.length > 200 || typeof item.name !== 'string' || item.name.length > 200) return null;
  return { id: item.id, name: item.name, color: isHexColor(item.color) ? item.color : '#6366f1', ...(item.rest === true ? { rest: true } : {}) };
}
function readAlwaysPopup(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const groups = (Array.isArray(raw.groups) ? raw.groups : []).filter(group => group?.view === 'planner' || group?.view === 'control')
    .slice(0, 2).map(group => ({
      view: group.view, label: typeof group.label === 'string' ? group.label.slice(0, 20) : '',
      activities: (Array.isArray(group.activities) ? group.activities.slice(0, 300) : []).map(readPopupActivity).filter(Boolean),
    }));
  const recent = (Array.isArray(raw.recent) ? raw.recent.slice(0, 2) : [])
    .map(item => groups.find(group => group.view === item?.view)?.activities.find(activity => activity.id === item.id && !activity.rest)
      && { view: item.view, ...readPopupActivity(item) }).filter(item => item?.id);
  const asked = raw.prompt;
  const finished = asked?.finished;
  const prompt = asked && typeof asked === 'object' && typeof asked.key === 'string' && asked.key.length <= 100 ? {
    key: asked.key,
    finished: finished && typeof finished.name === 'string' && Number.isSafeInteger(finished.seconds) ? {
      name: finished.name.slice(0, 200), color: isHexColor(finished.color) ? finished.color : '#6366f1', seconds: Math.max(0, finished.seconds),
      activityId: typeof finished.activityId === 'string' ? finished.activityId.slice(0, 200) : null,
    } : null,
    rest: Number.isInteger(asked.rest?.minutes) && asked.rest.minutes >= 1 && asked.rest.minutes <= 1440 ? { minutes: asked.rest.minutes } : null,
  } : null;
  // restMinutes: 휴식 계획 칸이 처음 고르고 있을 시간(마지막으로 고른 시간, null이면 제한 없음)
  const restMinutes = Number.isInteger(raw.restMinutes) && raw.restMinutes >= 1 && raw.restMinutes <= 1440 ? raw.restMinutes : null;
  // plans: 지금 시간대까지의 하루 계획(src/features/tasks/useTodayPlans.js의 due)
  const isPlanKey = value => typeof value === 'string' && value && value.length <= 400;
  const plans = raw.plans && Array.isArray(raw.plans.items) && ['오전', '오후', '저녁'].includes(raw.plans.slot) ? {
    slot: raw.plans.slot, failed: raw.plans.failed === true,
    items: raw.plans.items.slice(0, 200).filter(item => isPlanKey(item?.key) && typeof item.title === 'string').map(item => ({
      key: item.key, title: item.title.slice(0, 300), slot: typeof item.slot === 'string' ? item.slot.slice(0, 10) : null,
      earlier: item.earlier === true, checked: item.checked === true, locked: item.locked === true,
    })),
  } : null;
  return { groups, recent, prompt, plans, restMinutes, compact: raw.compact === true, position: timerPositionOf(raw.position) };
}

// size: 멈춤 팝업이 요청한 { width, height }. 다음 활동·휴식 계획 칸은 둘 다, 남은 계획이 있는 멈춤 칸은 높이만(width는 null) 정한다.
function placeTimerWindow(win, isRest, isCompact, position, petWidth = 0, size = null) {
  // 메인 창이 있는 모니터에 띄운다. 최소화된 창은 getBounds가 화면 밖 좌표라 복원 시 크기를 쓴다.
  const mainAlive = mainWindow && !mainWindow.isDestroyed();
  const display = mainAlive ? screen.getDisplayMatching(mainWindow.getNormalBounds()) : screen.getPrimaryDisplay();
  const { x, y, width, height } = display.workArea;
  const popupWidth = size?.width ?? (isCompact ? 136 : petWidth ? TIMER_PET_CHROME_WIDTH + petWidth : 176);
  // 휴식 팝업도 펫 그림이 있으면 기록 타이머와 같은 높이(그림 84px)를 쓴다.
  // 세션 중 휴식 팝업은 세션 남은 시간 줄이 붙어 기록 타이머와 같은 높이를 쓴다.
  const popupHeight = size?.height ?? (isCompact ? 66 : (isRest && !petWidth && !focusPopup ? 112 : 128));
  // Keep the center fixed by trimming both sides of each popup equally.
  // 펫 그림 팝업은 그림 폭에 따라 창 폭이 바뀌므로 화면 가장자리 쪽 끝을 일반 팝업과 같은 자리에 고정한다.
  const previousWidth = isRest ? 184 : 200;
  const sideMargin = isCompact && !size ? 16 : 16 + (previousWidth - 176) / 2;
  win.setResizable(true);
  win.setSize(popupWidth, popupHeight);
  win.setResizable(false);
  const right = position === 'right' || position === 'top-right';
  const top = position === 'top-left' || position === 'top-right';
  win.setPosition(right ? x + width - popupWidth - sideMargin : x + sideMargin, top ? y + 16 : y + height - popupHeight - 16);
}

// 펫 그림이 있으면 창 크기를 그림에 맞추고, 다음 단계로 바뀌는 시각에 다시 맞추도록 예약한다.
function showTimerState(win, focus) {
  clearTimeout(timerPetTimeout);
  timerPetTimeout = null;
  // 타이머가 없으면(세션 팝업만) 세션 설정의 모양·자리를, 그것도 없으면(팝업 '항상'의 멈춤) 그 설정을 쓴다.
  const state = timerState ?? (focusPopup ? { mode: 'session', compact: focusPopup.compact, position: focusPopup.position }
    : timerMode === 'idle' && alwaysPopup ? { mode: 'idle', compact: alwaysPopup.compact, position: alwaysPopup.position } : null);
  if (!state) return;
  const { mode, compact, position } = state;
  const isRest = mode === 'rest';
  const idle = mode === 'idle';
  // 펫 그림은 최소화가 아닐 때만(휴식 팝업도 같다).
  const art = compact ? null : currentTimerPetArt();
  placeTimerWindow(win, isRest, compact, position, art?.width ?? 0, idle ? idlePanelSize : null);
  // 세션 팝업의 ✕는 창만 숨긴다(휴식 팝업은 휴식 쪽 숨기기를 따른다).
  if (focusPopup && !isRest) {
    if (focusPopup.hidden || popupHidden) win.hide();
    else if (!win.isVisible() && !win.webContents.isLoading()) win.showInactive();
  }
  if (focus) win.focus();
  const { position: _position, ...data } = state;
  const session = focusPopup ? {
    key: focusPopup.key, title: focusPopup.title, durationMin: focusPopup.durationMin, endTs: focusPopup.endTs,
    choices: focusPopup.choices, choice: focusPopup.choice, again: focusPopup.again,
  } : null;
  const idleView = idle ? { groups: alwaysPopup.groups, recent: alwaysPopup.recent, prompt: alwaysPopup.prompt, plans: alwaysPopup.plans, restMinutes: alwaysPopup.restMinutes, since: idleSince } : null;
  win.webContents.send('timer:data', { ...data, session, idleView, pet: art ? { src: art.src, width: art.width } : null });
  if (!art || idle) return;
  const next = (timerMode === 'session' ? focusPet : timerPet).schedule.find(entry => entry.at > Date.now());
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
  const position = timerPositionOf(data.position);
  if (isRest && (!Number.isSafeInteger(data.startTs) || (data.endTs !== null &&
      (!Number.isSafeInteger(data.endTs) || data.endTs < data.startTs)))) return false;
  if (timerWindow && !timerWindow.isDestroyed() && timerMode !== 'session' && timerMode !== 'idle' && isRest !== (timerMode === 'rest')) return false;
  const wasSession = timerMode === 'session';
  // 새 타이머·휴식이면 숨겨 둔 팝업을 다시 보인다(같은 타이머를 다시 보낸 것은 그대로).
  const fresh = timerMode !== (isRest ? 'rest' : 'elapsed') || timerState?.startTs !== data.startTs;
  const unhide = fresh && popupHidden;
  if (fresh) setPopupHidden(false);
  timerMode = isRest ? 'rest' : 'elapsed';
  idlePanelSize = null;
  const safeData = {
    // 휴식이 끝난 뒤 팝업의 버튼: 돌아갈 활동 이름(returnName), 작은 줄의 복귀 후 첫 행동(action), 팝업 '항상'(always)
    ...(isRest ? { mode: 'rest', endTs: data.endTs, key: data.startTs + ':' + data.endTs,
      returnName: typeof data.returnName === 'string' ? data.returnName.slice(0, 200) : '',
      action: typeof data.action === 'string' ? data.action.slice(0, 150) : '', always: data.always === true } : {}),
    actName: data.actName, startTs: data.startTs, color: data.color,
    startLabel: typeof data.startLabel === 'string' ? data.startLabel.slice(0, 30) : '',
    compact: isCompact, position,
  };
  timerState = safeData;
  timerPet = readTimerPet(data.pet);
  if (timerWindow && !timerWindow.isDestroyed()) {
    if (isRest && data.reveal && !timerWindow.webContents.isLoading()) timerWindow.show();
    // 세션 팝업 창에서 휴식을 시작하면 숨겨 둔 창도 휴식 팝업으로 다시 보인다.
    else if (isRest && wasSession && !timerWindow.webContents.isLoading()) timerWindow.showInactive();
    else if (unhide && !timerWindow.webContents.isLoading() && !(focusPopup?.hidden && !isRest)) timerWindow.showInactive();
    showTimerState(timerWindow, !isRest);
    return true;
  }
  buildTimerWindow(isRest, isCompact, position, isCompact ? 0 : currentTimerPetArt()?.width ?? 0, isRest);
  return true;
}

// 타이머 창을 만든다. inactive면 포커스를 뺏지 않고 준비되면 보인다(휴식·세션 팝업).
function buildTimerWindow(isRest, isCompact, position, petWidth, inactive) {
  const win = new BrowserWindow({
    width: isCompact ? 136 : 176, height: isCompact ? 66 : (isRest ? 112 : 128), resizable: false, show: !inactive,
    alwaysOnTop: true, frame: false, backgroundColor: '#ffffff', skipTaskbar: true,
    webPreferences: {
      nodeIntegration: false, contextIsolation: true, sandbox: true,
      preload: path.join(__dirname, 'timer-popup-preload.cjs'),
    },
  });
  // 기본 레벨(floating)은 Windows에서 작업 표시줄 바로 뒤에 놓여, 전체화면 영상 위에서 누르면 영상 뒤로 숨는다.
  win.setAlwaysOnTop(true, 'pop-up-menu');
  timerWindow = win;
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.once('did-finish-load', () => {
    if (!win.isDestroyed()) showTimerState(win, false);
  });
  // 끌어서 옮기는 칸을 우클릭하면 Windows 기본 메뉴 대신 팝업 메뉴를 띄운다.
  win.on('system-context-menu', (event, point) => {
    event.preventDefault();
    openPopupMenu(point);
  });
  if (inactive) win.once('ready-to-show', () => { if (!win.isDestroyed() && !(timerMode !== 'rest' && focusPopup?.hidden)) win.showInactive(); });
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
    closeTimerMenu();
    setPopupHidden(false);
  });
  placeTimerWindow(win, isRest, isCompact, position, petWidth);
  return win;
}

// 팝업 '항상': 타이머·휴식·세션이 없으면 창을 닫지 않고 멈춤 팝업으로 바꾼다(창이 없으면 포커스를 뺏지 않고 연다).
function showIdle() {
  if (timerMode !== 'idle') { idleSince = Date.now(); idlePanelSize = null; }
  setPopupHidden(false);
  timerMode = 'idle';
  timerState = null;
  timerPet = null;
  if (!timerWindow || timerWindow.isDestroyed()) {
    buildTimerWindow(false, alwaysPopup.compact, alwaysPopup.position, alwaysPopup.compact ? 0 : currentTimerPetArt()?.width ?? 0, true);
    return;
  }
  if (!timerWindow.webContents.isLoading()) showTimerState(timerWindow, false);
  if (!timerWindow.isVisible() && !timerWindow.webContents.isLoading()) timerWindow.showInactive();
}

// 타이머를 끄거나 휴식이 끝났는데 세션 팝업이 있으면 창을 닫지 않고 세션 팝업(타이머 꺼짐)으로 바꾼다.
function showSessionOnly() {
  setPopupHidden(false);
  timerMode = 'session';
  timerState = null;
  timerPet = null;
  if (timerWindow && !timerWindow.isDestroyed() && !timerWindow.webContents.isLoading()) showTimerState(timerWindow, false);
}

function setPopupHidden(hidden) {
  if (popupHidden === hidden) return;
  popupHidden = hidden;
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('timer:popup-hidden', hidden);
}

function hidePopup() {
  if (!timerWindow || timerWindow.isDestroyed()) return;
  setPopupHidden(true);
  timerWindow.hide();
}

// 지금 팝업의 자리·최소화(showTimerState와 같은 순서로 고른다).
function currentPopupLook() {
  const state = timerState ?? focusPopup ?? (timerMode === 'idle' ? alwaysPopup : null);
  return { position: state?.position ?? 'right', compact: state?.compact === true };
}

// 우클릭 메뉴: 자리·최소화는 지금 팝업에 바로 반영하고 앱의 설정(이 기기·계정)에도 저장하게 알린다. 숨기기는 창만 숨긴다.
function openPopupMenu(point) {
  if (!timerWindow || timerWindow.isDestroyed() || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return;
  openTimerMenu(point, currentPopupLook(), choice => {
    if (!timerWindow || timerWindow.isDestroyed()) return;
    if (choice.type === 'hide') { hidePopup(); return; }
    const look = choice.type === 'position' ? { position: choice.position } : { compact: !currentPopupLook().compact };
    for (const state of [timerState, focusPopup, alwaysPopup]) if (state) Object.assign(state, look);
    if (!timerWindow.webContents.isLoading()) showTimerState(timerWindow, false);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('timer:popup-look', look);
  });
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
// 내려가 있는 앱에 확인 창(학습 사이 빈 시간 기록 등)이 뜨면 앞으로 가져온다.
ipcMain.on('window:reveal-main', event => { if (fromMain(event)) revealMain(); });
// 켜 둔 기록·통제 타이머가 있는지(메모리에만 있어 앱을 끄면 사라진다). 창 닫기·업데이트·설치 종료 요청 때 본다.
ipcMain.on('timer:running', (event, running, unsynced) => {
  if (!fromMain(event)) return;
  timerRunning = running === true;
  timerUnsynced = unsynced === true;
  if (!timerRunning && !timerUnsynced && quitAfterTimerSave) app.quit();
});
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
  if (!timerWindow || timerWindow.isDestroyed()) return;
  if (focusPopup && timerMode !== 'rest') {
    if (timerMode === 'elapsed') showSessionOnly();
    return;
  }
  if (alwaysPopup) {
    if (timerMode === 'elapsed') showIdle();
    return;
  }
  timerWindow.close();
});
// 팝업 버튼 위를 우클릭했을 때(끌어서 옮기는 칸은 system-context-menu가 받는다).
ipcMain.on('timer:menu', (event, point) => { if (fromTimer(event)) openPopupMenu(point); });
// 앱의 '팝업 다시 띄우기'와 그 버튼을 보일지 정하는 숨김 상태.
ipcMain.handle('timer:popup-hidden', event => fromMain(event) && popupHidden);
ipcMain.on('timer:show-popup', event => {
  if (!fromMain(event) || !popupHidden) return;
  setPopupHidden(false);
  if (!timerWindow || timerWindow.isDestroyed() || timerWindow.webContents.isLoading()) return;
  showTimerState(timerWindow, false);
  // 세션 팝업을 ✕로 따로 숨긴 것은 그대로 둔다.
  if (!timerWindow.isVisible() && !(focusPopup?.hidden && timerMode !== 'rest')) timerWindow.showInactive();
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
    if (focusPopup) { showSessionOnly(); return; }
    if (alwaysPopup) { showIdle(); return; }
    timerWindow.destroy();
    timerWindow = null;
  }
});
ipcMain.on('rest:popup-command', (event, command) => {
  if (!fromTimer(event) || timerMode !== 'rest' || !timerState || command?.key !== timerState.key) return;
  const { type, key } = command;
  if (type === 'hide') { timerWindow.hide(); return; }
  // end: 끝나기 전 휴식 마치기, back·finish·other: 휴식을 마치고 돌아가기·그냥 마치기·다음 활동 고르기
  if (['end', 'back', 'finish', 'other'].includes(type) || (type === 'expire' && timerState.endTs !== null && timerState.endTs <= Date.now())) {
    sendRestCommand(type, key);
  }
});
// 팝업의 ■ 정지는 { reveal: false }, ✕는 { reveal: true }. 팝업 '항상'에서는 ■ 정지가 앱을 띄우지 않고 팝업 안에서 다음 활동을 고른다.
ipcMain.on('timer:stop-from-popup', (event, options) => {
  if (!fromTimer(event) || timerMode !== 'elapsed') return;
  const reveal = options?.reveal !== false;
  // 세션 팝업은 닫지 않고 타이머 꺼짐 모양으로 남는다. 세션이 끝난 뒤의 정지만 메인 창(같이 집중 화면)을 띄운다.
  if (focusPopup) {
    const ended = focusPopup.endTs <= Date.now();
    showSessionOnly();
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (ended) revealMain();
      mainWindow.webContents.send('timer:stopped');
    }
    return;
  }
  if (alwaysPopup) {
    showIdle();
    // ✕는 팝업도 숨기고 앱으로 간다(다음에 타이머를 시작하면 다시 뜬다).
    if (reveal) hidePopup();
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (reveal) revealMain();
      mainWindow.webContents.send('timer:stopped', { reveal });
    }
    return;
  }
  timerStopPending = true;
  timerWindow.close();
});
// 팝업 '항상': 렌더러가 켜 두면 배지·최근 활동·정지 후 요청을 보내고, 끄면 null.
ipcMain.on('timer:always', (event, raw) => {
  if (!fromMain(event)) return;
  alwaysPopup = readAlwaysPopup(raw);
  alwaysPet = alwaysPopup ? readTimerPet(raw.pet) : null;
  const alive = timerWindow && !timerWindow.isDestroyed();
  if (!alwaysPopup) {
    if (alive && timerMode === 'idle') timerWindow.close();
    return;
  }
  if (alive) {
    if (timerMode === 'idle' && !timerWindow.webContents.isLoading()) showTimerState(timerWindow, false);
    return;
  }
  if (!focusPopup) showIdle();
});
// 멈춤 팝업의 버튼: pick(활동 시작), plan(남은 계획 체크), flowrest(일한 만큼 휴식), rest(휴식 계획), end(정지 후 칸 닫기)는 메인 창이 처리한다.
// size는 다음 활동·휴식 계획 칸을 펼치거나 접을 때의 창 크기, app은 ✕(앱 열기).
ipcMain.on('timer:always-command', (event, command) => {
  if (!fromTimer(event) || timerMode !== 'idle' || !alwaysPopup || !command || typeof command !== 'object') return;
  const { type } = command;
  if (type === 'size') {
    const { width, height } = command;
    idlePanelSize = (width === null || (Number.isInteger(width) && width >= 120 && width <= 420)) && Number.isInteger(height) && height >= 60 && height <= 760
      ? { width, height } : null;
    placeTimerWindow(timerWindow, false, alwaysPopup.compact, alwaysPopup.position,
      alwaysPopup.compact ? 0 : currentTimerPetArt()?.width ?? 0, idlePanelSize);
    return;
  }
  // ✕: 멈춤 팝업을 숨기고 앱을 연다. 다음에 타이머를 시작하면(또는 앱의 '팝업 다시 띄우기') 다시 뜬다.
  if (type === 'app') { hidePopup(); revealMain(); return; }
  let forward = null;
  if (type === 'pick') {
    const group = alwaysPopup.groups.find(item => item.view === command.view);
    if (group?.activities.some(item => item.id === command.activityId && !item.rest)) forward = { type, view: group.view, activityId: command.activityId };
  } else if (type === 'plan') {
    const item = alwaysPopup.plans?.items.find(entry => entry.key === command.key);
    if (item && !item.locked && typeof command.checked === 'boolean') forward = { type, key: item.key, checked: command.checked };
  } else if (type === 'flowrest') {
    if (alwaysPopup.prompt?.rest) forward = { type };
  } else if (type === 'rest') {
    const { minutes } = command;
    const planner = alwaysPopup.groups.find(item => item.view === 'planner');
    const returnActivityId = planner?.activities.some(item => item.id === command.returnActivityId) ? command.returnActivityId : null;
    if (minutes === null || (Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440)) {
      forward = { type, minutes, returnActivityId, action: typeof command.action === 'string' ? command.action.slice(0, 150) : '' };
    }
  } else if (type === 'end') forward = { type };
  if (forward && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('timer:always-command', forward);
});
// 같이 집중 세션 팝업: 렌더러가 참가한 세션이 진행 중(또는 끝난 뒤 아직 닫지 않음)이면 보내고, 없으면 null.
ipcMain.on('focus:popup', (event, raw) => {
  if (!fromMain(event)) return;
  focusPopup = readFocusPopup(raw);
  focusPet = focusPopup ? readTimerPet(raw.pet) : null;
  const alive = timerWindow && !timerWindow.isDestroyed();
  if (!focusPopup) {
    if (alive && timerMode === 'session') { if (alwaysPopup) showIdle(); else timerWindow.close(); }
    else if (alive && !timerWindow.webContents.isLoading()) showTimerState(timerWindow, false);
    return;
  }
  if (alive) {
    // 멈춤 팝업은 세션 팝업(타이머 꺼짐)으로 바뀐다.
    if (timerMode === 'idle') { timerMode = 'session'; idlePanelSize = null; setPopupHidden(false); }
    if (!timerWindow.webContents.isLoading()) showTimerState(timerWindow, false);
    return;
  }
  if (focusPopup.hidden) return;
  timerMode = 'session';
  timerState = null;
  timerPet = null;
  buildTimerWindow(false, focusPopup.compact, focusPopup.position, focusPopup.compact ? 0 : currentTimerPetArt()?.width ?? 0, true);
});
// 세션 팝업의 버튼: start·pick(고른 활동), hide(✕, 창만 숨김), close(끝난 뒤 닫기, 메인 창을 띄움). 메인 창이 처리한다.
ipcMain.on('focus:popup-command', (event, command) => {
  if (!fromTimer(event) || !focusPopup || command?.key !== focusPopup.key) return;
  const { type } = command;
  if (!['start', 'pick', 'hide', 'close'].includes(type)) return;
  const activityId = focusPopup.choices.some(item => item.id === command.activityId) ? command.activityId : null;
  if ((type === 'start' || type === 'pick') && !activityId) return;
  if (type === 'hide' || type === 'close') timerWindow.hide();
  // 끝난 세션의 닫기는 메인 창(같이 집중 화면)을 띄운다.
  if (type === 'close') revealMain();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('focus:command', { type, key: focusPopup.key, ...(activityId ? { activityId } : {}) });
  }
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
// 같이 집중 세션이 끝났을 때의 작은 알림. 소리 없이 띄우고 창을 바꾸지 않는다(누르면 친구 그룹 탭).
ipcMain.on('focus:end-alert', (event, data) => {
  if (!fromMain(event) || !Notification.isSupported()) return;
  const { readFocusEndAlert, focusEndToastXml } = require('./nudge-toast.cjs');
  const alert = readFocusEndAlert(data);
  if (!alert) return;
  nudgeNotifications.get('focus-end')?.close();
  const options = { id: 'focus-end', groupId: 'focus', title: alert.title, body: alert.body, silent: true };
  if (process.platform === 'win32') options.toastXml = focusEndToastXml(alert.title, alert.body);
  const notification = new Notification(options);
  nudgeNotifications.set('focus-end', notification);
  if (process.platform !== 'win32') notification.on('click', openFriends);
  notification.on('close', () => { if (nudgeNotifications.get('focus-end') === notification) nudgeNotifications.delete('focus-end'); });
  notification.show();
});
// '지금 다시 시작'을 눌렀을 때 켜 둔 타이머가 있으면 알리고 설치를 막는다.
function updateBlockedByTimer() {
  if (!timerRunning) return false;
  dialog.showMessageBox(mainWindow, {
    type: 'info', title: 'Planner', buttons: ['확인'],
    message: '타이머가 켜져 있어 업데이트를 설치하지 않았어요.',
    detail: '타이머를 정지한 뒤 「지금 다시 시작」을 다시 눌러 주세요.',
  });
  return true;
}
// 켜 둔 타이머가 있으면 지금까지 기록하고 정지하게 한 뒤, 저장이 끝나면(timer:running false) 끈다.
// 저장이 끝나지 않으면(오프라인 등) 끄지 않고 알린다. 설치 스크립트는 앱이 15초 안에 꺼지지 않으면 설치를 멈춘다.
function quitForInstall() {
  if (!timerRunning && !timerUnsynced) { app.quit(); return; }
  if (quitAfterTimerSave || !mainWindow || mainWindow.isDestroyed()) return;
  quitAfterTimerSave = true;
  mainWindow.webContents.send('timer:stop-for-quit');
  setTimeout(() => {
    if (!quitAfterTimerSave) return;
    quitAfterTimerSave = false;
    if (!Notification.isSupported()) return;
    new Notification({
      title: '업데이트 설치를 미뤘어요',
      body: '켜 둔 타이머의 기록을 저장하지 못해 Planner를 끄지 않았어요. 연결을 확인하고 기록을 저장한 뒤 다시 설치해 주세요.',
      silent: true,
    }).show();
  }, 10000);
}
app.on('second-instance', (_event, argv) => {
  if (argv.includes(QUIT_FOR_INSTALL)) quitForInstall();
  else if (argv.some(require('./checkin-toast.cjs').isCheckInUrl)) openCheckIn();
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
      stopAutoUpdate = require('./auto-update.cjs').setupAutoUpdate({ autoUpdater, ipcMain, isAllowed: fromMain, getWindow: () => mainWindow, isBlocked: updateBlockedByTimer }).stop;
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
  galleryView.stop();
  clearRestReminder();
  closeCheckInNotification();
  closeNudgeNotifications();
});
app.on('activate', () => { if (!mainWindow) createMainWindow(); });
}
