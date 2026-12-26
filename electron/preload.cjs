/** The few things the page may ask the window for. Nothing else is reachable from it. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('inkdShell', {
  screens: () => ipcRenderer.invoke('screens'),
  swapScreens: () => ipcRenderer.invoke('screens:swap'),
  presenting: (on) => ipcRenderer.send('presenting', !!on),
  pdf: (options) => ipcRenderer.invoke('pdf', { landscape: options?.landscape === true }),
  onScreens: (cb) => {
    const listen = (_e, info) => cb(info);
    ipcRenderer.on('screens:changed', listen);
    return () => ipcRenderer.removeListener('screens:changed', listen);
  },
});
