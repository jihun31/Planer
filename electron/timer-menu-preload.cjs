const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('timerMenu', {
  onData: cb => ipcRenderer.on('timer-menu:data', (_event, data) => cb(data)),
  setSize: size => ipcRenderer.send('timer-menu:size', size),
  choose: choice => ipcRenderer.send('timer-menu:choose', choice),
});
