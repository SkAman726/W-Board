const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('noteflowDesktop', {
  getRuntime: () => ipcRenderer.invoke('noteflow:get-runtime'),
  setSoftwareFallback: (enabled) => ipcRenderer.invoke('noteflow:set-software-fallback', Boolean(enabled)),
});
