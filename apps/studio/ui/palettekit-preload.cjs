'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const call = (name) => (...a) => ipcRenderer.invoke('pk:' + name, ...a);
contextBridge.exposeInMainWorld('palettekit', {
  open: call('open'), loadPalette: call('loadPalette'), savePalette: call('savePalette'), preview: call('preview'), apply: call('apply'),
});
