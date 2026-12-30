const { contextBridge, ipcRenderer } = require('electron');

function listen(channel, cb) {
  const listener = (_event, data) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}
contextBridge.exposeInMainWorld('electronAPI', {
  loginWithGoogle: () => ipcRenderer.invoke('auth:google'),
  cancelGoogleLogin: () => ipcRenderer.send('auth:cancel'),
  getYouTubeTitle: id => ipcRenderer.invoke('notes:youtube-title',id),
  getLinkPreview: url => ipcRenderer.invoke('notes:link-preview',url),
  saveNoteImage: bytes => ipcRenderer.invoke('notes:image-save', bytes),
  readNoteImage: id => ipcRenderer.invoke('notes:image-read', id),
  readUiText: () => ipcRenderer.invoke('ui-text:read'),
  saveUiText: (section,items) => ipcRenderer.invoke('ui-text:save',section,items),
  showUiTextFile: () => ipcRenderer.invoke('ui-text:show-file'),
  galleryPageUrl: () => ipcRenderer.invoke('gallery:page-url'),
  readMusicFiles: () => ipcRenderer.invoke('music:read'),
  openMusicFolder: () => ipcRenderer.invoke('music:open-folder'),
  // 이미 도는 타이머를 팝업으로 옮긴다. 시작과 같은 통로를 쓰되 메인 창은 내리지 않는다.
  openTimerPopup: (data) => ipcRenderer.invoke('timer:start', data, { minimize: false }),
  startTimerPopup: (data) => ipcRenderer.invoke('timer:start', data),
  closeTimerPopup: () => ipcRenderer.send('timer:close'),
  // 열려 있는 타이머 팝업에 펫 그림·단계 일정만 다시 보낸다(펫 설정이 바뀌었을 때).
  updateTimerPet: (pet) => ipcRenderer.send('timer:pet', pet),
  stopTimerFromPopup: options => ipcRenderer.send('timer:stop-from-popup', options),
  openRestPopup: data => ipcRenderer.invoke('rest:open-popup', data),
  closeRestPopup: restore => ipcRenderer.send('rest:close-popup', restore),
  sendRestPopupCommand: command => ipcRenderer.send('rest:popup-command', command),
  onRestPopupCommand: cb => listen('rest:command', cb),
  scheduleRestReminder: data => ipcRenderer.send('rest:schedule-reminder', data),
  clearRestReminder: key => ipcRenderer.send('rest:clear-reminder', key),
  showCheckInAlert: data => ipcRenderer.send('checkin:show-alert', data),
  onCheckInAlertClick: cb => listen('checkin:open', cb),
  showNudgeAlert: data => ipcRenderer.send('groups:nudge-alert', data),
  onNudgeAlertClick: cb => listen('groups:open', cb),
  // 같이 집중 세션 팝업: 세션 정보(없으면 null)를 타이머 창에 보내고, 팝업 버튼(start·pick·hide·close)을 받는다.
  setFocusPopup: data => ipcRenderer.send('focus:popup', data),
  onFocusPopupCommand: cb => listen('focus:command', cb),
  showFocusEndAlert: data => ipcRenderer.send('focus:end-alert', data),
  onTimerStopped: (cb) => listen('timer:stopped', cb),
  onStopTimersForQuit: (cb) => listen('timer:stop-for-quit', cb),
  // 팝업 '항상': 배지·최근 활동·정지 후 요청(끄면 null)을 보내고, 멈춤 팝업의 버튼(pick·flowrest·rest·end)을 받는다.
  setAlwaysPopup: data => ipcRenderer.send('timer:always', data),
  onAlwaysPopupCommand: cb => listen('timer:always-command', cb),
  sendAlwaysCommand: command => ipcRenderer.send('timer:always-command', command),
  revealMain: () => ipcRenderer.send('window:reveal-main'),
  setTimerRunning: (running, unsynced) => ipcRenderer.send('timer:running', running, unsynced),
  // 팝업 우클릭 메뉴: 고른 자리·최소화({ position } | { compact })를 설정에 저장하게 받고, 숨긴 팝업을 다시 띄운다.
  onTimerPopupLook: cb => listen('timer:popup-look', cb),
  onTimerPopupHidden: cb => listen('timer:popup-hidden', cb),
  getTimerPopupHidden: () => ipcRenderer.invoke('timer:popup-hidden'),
  showTimerPopup: () => ipcRenderer.send('timer:show-popup'),
  onTimerData: (cb) => listen('timer:data', cb),
  minimizeMain: () => ipcRenderer.send('window:minimize-main'),
  getUpdateState: () => ipcRenderer.invoke('update:get-state'),
  onUpdateStatus: (cb) => listen('update:status', cb),
  installUpdate: () => ipcRenderer.send('update:install'),
});
