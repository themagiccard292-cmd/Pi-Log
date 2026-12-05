const { contextBridge, ipcRenderer } = require('electron');

const subscribe = (channel) => (callback) => {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('pilog', {
  connect: (opts) => ipcRenderer.invoke('pilog:connect', opts),
  connectSaved: () => ipcRenderer.invoke('pilog:connect-saved'),
  loadSaved: () => ipcRenderer.invoke('pilog:load-saved'),
  disconnect: () => ipcRenderer.invoke('pilog:disconnect'),
  onSnapshot: subscribe('pilog:snapshot'),
  onStatus: subscribe('pilog:status'),
});
