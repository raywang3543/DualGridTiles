const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  saveFolder: (entries) => ipcRenderer.invoke('save-folder', entries),
  saveProject: (json) => ipcRenderer.invoke('save-project', json),
});
