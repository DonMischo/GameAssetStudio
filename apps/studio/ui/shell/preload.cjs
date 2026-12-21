'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('studio', {
  tabs: () => ipcRenderer.invoke('studio:tabs'),
  select: (id) => ipcRenderer.invoke('studio:select', id),
  onSelected: (cb) => ipcRenderer.on('studio:selected', (_e, id) => cb(id)),
});
