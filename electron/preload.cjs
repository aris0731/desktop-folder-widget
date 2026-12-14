const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('widget', {
  getState: () => ipcRenderer.invoke('state:get'),
  saveState: (state) => ipcRenderer.invoke('state:save', state),
  pickFolders: () => ipcRenderer.invoke('folder:pick'),
  openFolder: (p) => ipcRenderer.invoke('folder:open', p),
  showInExplorer: (p) => ipcRenderer.invoke('folder:show', p),
  setAutoStart: (enabled) => ipcRenderer.invoke('autostart:set', enabled),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  pathForFile: (file) => {
    try { return webUtils.getPathForFile(file); } catch { return file.path || ''; }
  },
  onStateChanged: (cb) => ipcRenderer.on('state-changed', (_e, state) => cb(state)),
});
