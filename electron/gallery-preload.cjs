'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function listen(channel, cb) {
  const listener = (_event, data) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('galleryAPI', {
  load: () => ipcRenderer.invoke('gallery:load'),
  upsertWork: (work, options) => ipcRenderer.invoke('gallery:upsert', work, options),
  deleteWork: (id, options) => ipcRenderer.invoke('gallery:delete', id, options),
  saveCover: (bytes, hint) => ipcRenderer.invoke('gallery:save-cover', bytes, hint),
  readCover: cover => ipcRenderer.invoke('gallery:read-cover', cover),
  openDataFolder: () => ipcRenderer.invoke('gallery:open-folder'),
  onExternalChange: cb => listen('gallery:external-change', cb),
});
