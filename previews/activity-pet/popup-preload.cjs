// 확인용 팝업 창: electron/timer-popup-preload.cjs와 같은 API, 데이터는 run.cjs가 보낸다.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('electronAPI', {
  onTimerData: cb => { ipcRenderer.on('timer:data', (_e, data) => cb(data)); },
  stopTimerFromPopup: () => {},
  sendRestPopupCommand: () => {},
});
