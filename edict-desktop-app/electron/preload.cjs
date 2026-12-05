const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('edict', {
  documents: {
    listByCpf: input => ipcRenderer.invoke('documents:list-by-cpf', input),
    download: input => ipcRenderer.invoke('sophia:download-document', input),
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
  sophia: {
    uploadDocument: input => ipcRenderer.invoke('sophia:upload-document',input),
    downloadDocument: input => ipcRenderer.invoke('sophia:download-document',input),
    folders: input => ipcRenderer.invoke('sophia:folders',input),
    saveFolder: input => ipcRenderer.invoke('sophia:saveFolder',input),
    deleteFolder: input => ipcRenderer.invoke('sophia:deleteFolder',input),
    saveWorkspace: input => ipcRenderer.invoke('sophia:saveWorkspace',input),
    memories: input => ipcRenderer.invoke('sophia:memories',input),
    getMemory: input => ipcRenderer.invoke('sophia:getMemory',input),
    saveMemory: input => ipcRenderer.invoke('sophia:saveMemory',input),
    setMemory: input => ipcRenderer.invoke('sophia:setMemory',input),
    trainings: input => ipcRenderer.invoke('sophia:trainings',input),
    getTraining: input => ipcRenderer.invoke('sophia:getTraining',input),
    saveTraining: input => ipcRenderer.invoke('sophia:saveTraining',input),
    skills: input => ipcRenderer.invoke('sophia:skills',input),
    getSkill: input => ipcRenderer.invoke('sophia:getSkill',input),
    saveSkill: input => ipcRenderer.invoke('sophia:saveSkill',input),
    createTraining: input => ipcRenderer.invoke('sophia:createTraining',input),
    createSkill: input => ipcRenderer.invoke('sophia:createSkill',input),
    deleteTraining: input => ipcRenderer.invoke('sophia:deleteTraining',input),
    deleteSkill: input => ipcRenderer.invoke('sophia:deleteSkill',input),
    list: input => ipcRenderer.invoke('sophia:list',input),
    get: input => ipcRenderer.invoke('sophia:get',input),
    submit: input => ipcRenderer.invoke('sophia:submit',input),
    status: input => ipcRenderer.invoke('sophia:status',input),
    inactivate: input => ipcRenderer.invoke('sophia:inactivate',input),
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
