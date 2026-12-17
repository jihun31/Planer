const { contextBridge, ipcRenderer } = require('electron');

function listen(channel, cb) {
  const listener = (_event, data) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('electronAPI', {
  onTimerData: (cb) => listen('timer:data', cb),
  stopTimerFromPopup: options => ipcRenderer.send('timer:stop-from-popup', options),
  sendAlwaysCommand: command => ipcRenderer.send('timer:always-command', command),
  sendRestPopupCommand: (command) => ipcRenderer.send('rest:popup-command', command),
  sendFocusPopupCommand: (command) => ipcRenderer.send('focus:popup-command', command),
  // 우클릭 메뉴(자리·최소화·팝업 숨기기)를 화면 좌표에 띄운다.
  openPopupMenu: (point) => ipcRenderer.send('timer:menu', point),
});
