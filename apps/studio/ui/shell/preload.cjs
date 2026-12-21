'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('studio', {
  tabs: () => ipcRenderer.invoke('studio:tabs'),
  select: (id) => ipcRenderer.invoke('studio:select', id),
  setTheme: (id) => ipcRenderer.invoke('studio:theme', id),
  onSelected: (cb) => ipcRenderer.on('studio:selected', (_e, id) => cb(id)),
});
