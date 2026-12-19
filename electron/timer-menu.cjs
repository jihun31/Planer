const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// 타이머 팝업 우클릭 메뉴: 자리(네 모서리, 2x2), 최소화, 팝업 숨기기.
// Windows 기본 메뉴는 한 줄씩만 놓을 수 있어 작은 창으로 띄운다. 다른 곳을 누르거나 Esc를 누르면 닫힌다.
const menuUrl = pathToFileURL(path.join(__dirname, 'timer-menu.html')).href;
const POSITIONS = ['top-left', 'top-right', 'left', 'right'];
let menu = null;

function fromMenu(event) {
  if (!menu || menu.win.isDestroyed()) return false;
  const contents = menu.win.webContents;
  return event.sender === contents && event.senderFrame === contents.mainFrame && event.senderFrame.url === menuUrl;
}

function closeTimerMenu() {
  if (menu && !menu.win.isDestroyed()) menu.win.close();
  menu = null;
}

// point: 우클릭한 화면 좌표, look: { position, compact }, onChoose: 고른 항목({ type: 'position', position } | { type: 'compact' } | { type: 'hide' })
function openTimerMenu(point, look, onChoose) {
  closeTimerMenu();
  const win = new BrowserWindow({
    width: 176, height: 200, x: Math.round(point.x), y: Math.round(point.y), show: false, frame: false, resizable: false,
    alwaysOnTop: true, skipTaskbar: true, minimizable: false, maximizable: false, backgroundColor: '#2b2b2b',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'timer-menu-preload.cjs') },
  });
  // 타이머 팝업과 같은 레벨이라 나중에 뜨는 메뉴가 위에 온다.
  win.setAlwaysOnTop(true, 'pop-up-menu');
  menu = { win, point, onChoose };
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.once('did-finish-load', () => { if (!win.isDestroyed()) win.webContents.send('timer-menu:data', look); });
  win.on('blur', () => { if (!win.isDestroyed()) win.close(); });
  win.on('closed', () => { if (menu?.win === win) menu = null; });
  win.loadURL(menuUrl);
}

// 메뉴가 그린 크기에 맞춰 화면 안쪽에 놓고 보인다.
ipcMain.on('timer-menu:size', (event, size) => {
  if (!fromMenu(event) || !Number.isInteger(size?.width) || !Number.isInteger(size?.height)) return;
  const width = Math.min(Math.max(size.width, 120), 320);
  const height = Math.min(Math.max(size.height, 60), 400);
  const { x, y, width: areaWidth, height: areaHeight } = screen.getDisplayNearestPoint(menu.point).workArea;
  const left = Math.min(Math.max(Math.round(menu.point.x), x), x + areaWidth - width);
  const top = Math.min(Math.max(Math.round(menu.point.y), y), y + areaHeight - height);
  menu.win.setBounds({ x: left, y: top, width, height });
  menu.win.show();
  menu.win.focus();
});

ipcMain.on('timer-menu:choose', (event, choice) => {
  if (!fromMenu(event)) return;
  const { onChoose } = menu;
  closeTimerMenu();
  if (choice?.type === 'position' && POSITIONS.includes(choice.position)) onChoose({ type: 'position', position: choice.position });
  else if (choice?.type === 'compact' || choice?.type === 'hide') onChoose({ type: choice.type });
});

module.exports = { openTimerMenu, closeTimerMenu, POSITIONS };
