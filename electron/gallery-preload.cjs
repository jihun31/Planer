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
  loadBacklog: () => ipcRenderer.invoke('gallery:backlog-load'),
  addBacklogItem: item => ipcRenderer.invoke('gallery:backlog-add', item),
  updateBacklogItem: (id, patch, options) => ipcRenderer.invoke('gallery:backlog-update', id, patch, options),
  deleteBacklogItem: (id, options) => ipcRenderer.invoke('gallery:backlog-delete', id, options),
  moveBacklogItem: (id, status) => ipcRenderer.invoke('gallery:backlog-move', id, status),
  saveCover: (bytes, hint) => ipcRenderer.invoke('gallery:save-cover', bytes, hint),
  readCover: cover => ipcRenderer.invoke('gallery:read-cover', cover),
  openDataFolder: () => ipcRenderer.invoke('gallery:open-folder'),
  onExternalChange: cb => listen('gallery:external-change', cb),
});
