const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('next', {
  nav: {
    list: input => ipcRenderer.invoke('nav:list',input),
    get: input => ipcRenderer.invoke('nav:get',input),
    submit: input => ipcRenderer.invoke('nav:submit',input),
    status: input => ipcRenderer.invoke('nav:status',input),
    inactivate: input => ipcRenderer.invoke('nav:inactivate',input),
  },
  integrations: {
    createBatch: input => ipcRenderer.invoke('integrations:create-batch',input),
    list: input => ipcRenderer.invoke('integrations:list', input),
    options: input => ipcRenderer.invoke('integrations:options', input),
    create: input => ipcRenderer.invoke('integrations:create', input),
    update: input => ipcRenderer.invoke('integrations:update', input),
    setStatus: input => ipcRenderer.invoke('integrations:set-status', input),
    remove: input => ipcRenderer.invoke('integrations:remove', input),
  },
  workspace: {
    getDraft: () => ipcRenderer.invoke('workspace:get-draft'),
    saveDraft: (content) => ipcRenderer.invoke('workspace:save-draft', content),
  },
  window: {
    getState: () => ipcRenderer.invoke('window:get-state'),
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    setTheme: (theme) => ipcRenderer.invoke('window:set-theme', theme),
    onStateChanged: (callback) => {
      const listener = (_event, state) => callback(state);
      ipcRenderer.on('window:state-changed', listener);
      return () => ipcRenderer.removeListener('window:state-changed', listener);
    },
  },
  auth: {
    getRemembered: () => ipcRenderer.invoke('auth:remembered'),
    forget: () => ipcRenderer.invoke('auth:forget'),
    getAccount: () => ipcRenderer.invoke('auth:get-account'),
    signIn: (credentials) => ipcRenderer.invoke('auth:sign-in', credentials),
    signOut: () => ipcRenderer.invoke('auth:sign-out'),
    onAccountChanged: (callback) => {
      const listener = (_event, account) => callback(account);
      ipcRenderer.on('auth:account-changed', listener);
      return () => ipcRenderer.removeListener('auth:account-changed', listener);
    },
  },
});
