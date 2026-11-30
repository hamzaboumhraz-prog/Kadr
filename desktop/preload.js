const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('KadrDesktop', {
  version: process.versions.electron,
  save: (name, data) => ipcRenderer.invoke('kadr-save', { name, data }),
  reveal: p => ipcRenderer.invoke('kadr-reveal', p),
  onOpen: fn => ipcRenderer.on('kadr-open', (e, f) => fn(f)),
  onOpenGlb: fn => ipcRenderer.on('kadr-open-glb', (e, f) => fn(f))
});
