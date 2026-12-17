const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  saveProject: (json) => ipcRenderer.invoke('save-project', json),
});
