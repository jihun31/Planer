// 확인용 앱 창: Electron 팝업을 연 것처럼 받은 데이터를 run.cjs로 넘긴다.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('electronAPI', {
  startTimerPopup: data => ipcRenderer.invoke('check:popup', data),
  openTimerPopup: data => ipcRenderer.invoke('check:popup', data),
  updateTimerPet: pet => ipcRenderer.send('check:pet', pet),
  closeTimerPopup: () => ipcRenderer.send('check:close'),
  onTimerStopped: () => () => {},
  openRestPopup: data => ipcRenderer.invoke('check:rest', data),
  closeRestPopup: () => {},
});
