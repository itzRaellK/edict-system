// Bridge of the isolated activation window: it receives start/stop with the model and reports only what it heard.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('edictWake', {
  ready: () => ipcRenderer.send('wake:ready'),
  heard: audio => ipcRenderer.send('wake:heard', audio),
  failed: code => ipcRenderer.send('wake:failed', String(code).slice(0, 40)),
  debug: words => ipcRenderer.send('wake:debug', words),
  onStart: callback => ipcRenderer.on('wake:start', (_event, input) => callback(input)),
  onStop: callback => ipcRenderer.on('wake:stop', () => callback()),
});
