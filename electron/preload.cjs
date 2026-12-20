'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sparkwright', {
  isElectron: true,
  platform: process.platform,
  bridge: {
    onRequest: (cb) => ipcRenderer.on('bridge:request', (_e, req) => cb(req)),
    reply: (id, ok, payload) => ipcRenderer.send('bridge:reply', { id, ok, payload }),
    onStatus: (cb) => ipcRenderer.on('bridge:status', (_e, s) => cb(s)),
    setEnabled: (on) => ipcRenderer.invoke('bridge:setEnabled', !!on),
    status: () => ipcRenderer.invoke('bridge:status'),
    info: () => ipcRenderer.invoke('bridge:info'),
  },
});
