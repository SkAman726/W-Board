const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('noteflowDesktop', {
  getRuntime: () => ipcRenderer.invoke('noteflow:get-runtime'),
  setSoftwareFallback: (enabled) => ipcRenderer.invoke('noteflow:set-software-fallback', Boolean(enabled)),
  getAppVersion: () => ipcRenderer.invoke('wboard:get-app-version'),
  checkForUpdates: (manifestUrl) => ipcRenderer.invoke('wboard:check-for-updates', manifestUrl),
  installUpdate: (manifest) => ipcRenderer.invoke('wboard:install-update', manifest),
  onUpdateProgress: (cb) => {
    const handler = (_evt, progress) => cb(progress);
    ipcRenderer.on('wboard:update-progress', handler);
    return () => ipcRenderer.removeListener('wboard:update-progress', handler);
  },
});
