const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('next', {
  documents: {
    listByCpf: input => ipcRenderer.invoke('documents:list-by-cpf', input),
    download: input => ipcRenderer.invoke('nav:download-document', input),
  },
  clipboard: {
    writeText: text => ipcRenderer.invoke('clipboard:write-text', text),
  },
  catalogs: {
    list: input => ipcRenderer.invoke('catalogs:list',input),
    options: input => ipcRenderer.invoke('catalogs:options',input),
    permissions: input => ipcRenderer.invoke('catalogs:permissions',input),
    save: input => ipcRenderer.invoke('catalogs:save',input),
    setStatus: input => ipcRenderer.invoke('catalogs:setStatus',input),
    remove: input => ipcRenderer.invoke('catalogs:remove',input),
  },
  users: {
    lookupPostalCode: input => ipcRenderer.invoke('users:lookup-postal-code',input),
    list: input => ipcRenderer.invoke('users:list',input),
    get: input => ipcRenderer.invoke('users:get',input),
    options: input => ipcRenderer.invoke('users:options',input),
    save: input => ipcRenderer.invoke('users:save',input),
    setStatus: input => ipcRenderer.invoke('users:setStatus',input),
    remove: input => ipcRenderer.invoke('users:remove',input),
  },
  nav: {
    uploadDocument: input => ipcRenderer.invoke('nav:upload-document',input),
    downloadDocument: input => ipcRenderer.invoke('nav:download-document',input),
    folders: input => ipcRenderer.invoke('nav:folders',input),
    saveFolder: input => ipcRenderer.invoke('nav:saveFolder',input),
    deleteFolder: input => ipcRenderer.invoke('nav:deleteFolder',input),
    saveWorkspace: input => ipcRenderer.invoke('nav:saveWorkspace',input),
    memories: input => ipcRenderer.invoke('nav:memories',input),
    getMemory: input => ipcRenderer.invoke('nav:getMemory',input),
    saveMemory: input => ipcRenderer.invoke('nav:saveMemory',input),
    setMemory: input => ipcRenderer.invoke('nav:setMemory',input),
    trainings: input => ipcRenderer.invoke('nav:trainings',input),
    getTraining: input => ipcRenderer.invoke('nav:getTraining',input),
    saveTraining: input => ipcRenderer.invoke('nav:saveTraining',input),
    skills: input => ipcRenderer.invoke('nav:skills',input),
    getSkill: input => ipcRenderer.invoke('nav:getSkill',input),
    saveSkill: input => ipcRenderer.invoke('nav:saveSkill',input),
    createTraining: input => ipcRenderer.invoke('nav:createTraining',input),
    createSkill: input => ipcRenderer.invoke('nav:createSkill',input),
    deleteTraining: input => ipcRenderer.invoke('nav:deleteTraining',input),
    deleteSkill: input => ipcRenderer.invoke('nav:deleteSkill',input),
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
