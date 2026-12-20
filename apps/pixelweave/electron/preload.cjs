'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pixelweave', {
  isElectron: true,
  platform: process.platform,
  projects: {
    list: () => ipcRenderer.invoke('projects:list'),
    read: (f) => ipcRenderer.invoke('projects:read', f),
    write: (f, t) => ipcRenderer.invoke('projects:write', f, t),
    remove: (f) => ipcRenderer.invoke('projects:remove', f),
  },
  fetchLospec: (slug) => ipcRenderer.invoke('lospec', slug),
  info: () => ipcRenderer.invoke('info'),
});
