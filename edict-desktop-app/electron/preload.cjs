const { contextBridge, ipcRenderer, webUtils } = require('electron');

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
    get: input => ipcRenderer.invoke('catalogs:get',input),
    options: input => ipcRenderer.invoke('catalogs:options',input),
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
  voice: {
    start: () => ipcRenderer.invoke('voice:start'),
    stop: () => ipcRenderer.invoke('voice:stop'),
    speak: input => ipcRenderer.invoke('voice:speak',input),
    wakeStart: () => ipcRenderer.invoke('voice:wake-start'),
    wakeStop: release => ipcRenderer.invoke('voice:wake-stop', release === true),
    audio: chunk => ipcRenderer.send('voice:audio',chunk),
    onEvent: callback => { const listener=(_event,value)=>callback(value); ipcRenderer.on('voice:event',listener); return () => ipcRenderer.removeListener('voice:event',listener); },
  },
  sophia: {
    // A file on disk is sent by its path and streamed by the main process; pasted content has no path and goes as bytes.
    uploadDocument: async input => {
      const file=input?.file,path=file?webUtils.getPathForFile(file):'';
      const payload={documentId:input?.documentId,name:file?.name,mode:input?.mode,conversationId:input?.conversationId};
      if(path)payload.path=path;else payload.bytes=new Uint8Array(await file.arrayBuffer());
      return ipcRenderer.invoke('sophia:upload-document',payload);
    },
    downloadDocument: input => ipcRenderer.invoke('sophia:download-document',input),
    providers: () => ipcRenderer.invoke('sophia:providers'),
    documentTasks: () => ipcRenderer.invoke('sophia:documentTasks'),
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
    createTraining: input => ipcRenderer.invoke('sophia:createTraining',input),
    deleteTraining: input => ipcRenderer.invoke('sophia:deleteTraining',input),
    list: input => ipcRenderer.invoke('sophia:list',input),
    get: input => ipcRenderer.invoke('sophia:get',input),
    submit: input => ipcRenderer.invoke('sophia:submit',input),
    status: input => ipcRenderer.invoke('sophia:status',input),
    decideRecordChange: input => ipcRenderer.invoke('sophia:decideRecordChange',input),
    inactivate: input => ipcRenderer.invoke('sophia:inactivate',input),
  },
  clientDocuments: {
    list: input => ipcRenderer.invoke('client-documents:list',input),
    references: input => ipcRenderer.invoke('client-documents:references',input),
    cases: input => ipcRenderer.invoke('client-documents:cases',input),
    setReference: input => ipcRenderer.invoke('client-documents:setReference',input),
    folders: input => ipcRenderer.invoke('client-documents:folders',input),
    saveFolder: input => ipcRenderer.invoke('client-documents:saveFolder',input),
    removeFolder: input => ipcRenderer.invoke('client-documents:removeFolder',input),
    choose: () => ipcRenderer.invoke('client-documents:choose'),
    // Only real dropped files resolve to a path; the page never sees or sends paths itself.
    dropped: files => ipcRenderer.invoke('client-documents:dropped', Array.from(files ?? [], file => webUtils.getPathForFile(file)).filter(Boolean)),
    onProgress: (callback) => {
      const listener = (_event, progress) => callback(progress);
      ipcRenderer.on('client-documents:progress', listener);
      return () => ipcRenderer.removeListener('client-documents:progress', listener);
    },
    upload: input => ipcRenderer.invoke('client-documents:upload',input),
    attach: input => ipcRenderer.invoke('client-documents:attach',input),
    preview: input => ipcRenderer.invoke('client-documents:preview',input),
    thumbnail: input => ipcRenderer.invoke('client-documents:thumbnail',input),
    save: input => ipcRenderer.invoke('client-documents:save',input),
    remove: input => ipcRenderer.invoke('client-documents:remove',input),
    change: input => ipcRenderer.invoke('client-documents:change',input),
  },
  failureIssues: {
    list: input => ipcRenderer.invoke('failure-issues:list',input),
    occurrences: input => ipcRenderer.invoke('failure-issues:occurrences',input),
    related: input => ipcRenderer.invoke('failure-issues:related',input),
    summary: input => ipcRenderer.invoke('failure-issues:summary',input),
    setState: input => ipcRenderer.invoke('failure-issues:setState',input),
  },
  failures: {
    report: input => ipcRenderer.invoke('failures:report',input),
  },
  messaging: {
    views: () => ipcRenderer.invoke('messaging:views'),
    list: input => ipcRenderer.invoke('messaging:list',input),
    history: input => ipcRenderer.invoke('messaging:history',input),
    context: input => ipcRenderer.invoke('messaging:context',input),
    briefing: input => ipcRenderer.invoke('messaging:briefing',input),
    send: input => ipcRenderer.invoke('messaging:send',input),
    identity: input => ipcRenderer.invoke('messaging:identity',input),
    link: input => ipcRenderer.invoke('messaging:link',input),
    people: input => ipcRenderer.invoke('messaging:people',input),
    start: input => ipcRenderer.invoke('messaging:start',input),
  },
  // Reference files of trainings and instructions: the File becomes its path on disk, read by the main process.
  knowledgeFiles: {
    list: input => ipcRenderer.invoke('knowledge-files:list',input),
    upload: input => {
      const file=input?.file,path=file?webUtils.getPathForFile(file):'';
      const ref=input?.instructionId!==undefined?{instructionId:input.instructionId}:{trainingId:input?.trainingId};
      return ipcRenderer.invoke('knowledge-files:upload',{...ref,documentId:input?.documentId,...(input?.replaces?{replaces:input.replaces}:{}),name:file?.name,path});
    },
    remove: input => ipcRenderer.invoke('knowledge-files:remove',input),
  },
  instructions: {
    list: input => ipcRenderer.invoke('instructions:list',input),
    get: input => ipcRenderer.invoke('instructions:get',input),
    create: input => ipcRenderer.invoke('instructions:create',input),
    save: input => ipcRenderer.invoke('instructions:save',input),
    remove: input => ipcRenderer.invoke('instructions:remove',input),
  },
  pleadings: {
    options: input => ipcRenderer.invoke('pleadings:options',input),
    list: input => ipcRenderer.invoke('pleadings:list',input),
    cases: input => ipcRenderer.invoke('pleadings:cases',input),
    get: input => ipcRenderer.invoke('pleadings:get',input),
    create: input => ipcRenderer.invoke('pleadings:create',input),
    fromTask: input => ipcRenderer.invoke('pleadings:fromTask',input),
    generate: input => ipcRenderer.invoke('pleadings:generate',input),
    conclude: input => ipcRenderer.invoke('pleadings:conclude',input),
    remove: input => ipcRenderer.invoke('pleadings:remove',input),
    resolve: input => ipcRenderer.invoke('pleadings:resolve',input),
    open: input => ipcRenderer.invoke('pleadings:open',input),
    keep: input => ipcRenderer.invoke('pleadings:keep',input),
    save: input => ipcRenderer.invoke('pleadings:save',input),
    upload: input => ipcRenderer.invoke('pleadings:upload',input),
  },
  presence: {
    enter: input => ipcRenderer.invoke('presence:enter',input),
    update: input => ipcRenderer.invoke('presence:update',input),
    leave: input => ipcRenderer.invoke('presence:leave',input),
    onChanged: (callback) => {
      const listener = (_event, state) => callback(state);
      ipcRenderer.on('presence:changed', listener);
      return () => ipcRenderer.removeListener('presence:changed', listener);
    },
  },
  runpod: {
    list: () => ipcRenderer.invoke('runpod:list'),
    inventory: input => ipcRenderer.invoke('runpod:inventory',input),
    catalog: () => ipcRenderer.invoke('runpod:catalog'),
    create: input => ipcRenderer.invoke('runpod:create',input),
    save: input => ipcRenderer.invoke('runpod:save',input),
    state: input => ipcRenderer.invoke('runpod:state',input),
    start: input => ipcRenderer.invoke('runpod:start',input),
    stop: input => ipcRenderer.invoke('runpod:stop',input),
    billing: () => ipcRenderer.invoke('runpod:billing'),
  },
  notifications: {
    list: () => ipcRenderer.invoke('notifications:list'),
    unread: () => ipcRenderer.invoke('notifications:unread'),
    read: input => ipcRenderer.invoke('notifications:read',input),
  },
  ai: {
    list: input => ipcRenderer.invoke('ai:list',input),
    options: input => ipcRenderer.invoke('ai:options',input),
    totals: input => ipcRenderer.invoke('ai:totals',input),
  },
  audit: {
    list: input => ipcRenderer.invoke('audit:list',input),
    options: input => ipcRenderer.invoke('audit:options',input),
    counts: input => ipcRenderer.invoke('audit:counts',input),
    snapshot: input => ipcRenderer.invoke('audit:snapshot',input),
  },
  tasks: {
    list: input => ipcRenderer.invoke('tasks:list',input),
    types: input => ipcRenderer.invoke('tasks:types',input),
    save: input => ipcRenderer.invoke('tasks:save',input),
    complete: input => ipcRenderer.invoke('tasks:complete',input),
    remove: input => ipcRenderer.invoke('tasks:remove',input),
  },
  cases: {
    list: input => ipcRenderer.invoke('cases:list',input),
    options: input => ipcRenderer.invoke('cases:options',input),
    save: input => ipcRenderer.invoke('cases:save',input),
    setStatus: input => ipcRenderer.invoke('cases:setStatus',input),
    remove: input => ipcRenderer.invoke('cases:remove',input),
  },
  clients: {
    list: input => ipcRenderer.invoke('clients:list',input),
    get: input => ipcRenderer.invoke('clients:get',input),
    options: input => ipcRenderer.invoke('clients:options',input),
    save: input => ipcRenderer.invoke('clients:save',input),
    setStatus: input => ipcRenderer.invoke('clients:setStatus',input),
    remove: input => ipcRenderer.invoke('clients:remove',input),
    removal: input => ipcRenderer.invoke('clients:removal',input),
    lookupPostalCode: input => ipcRenderer.invoke('clients:lookup-postal-code',input),
  },
  origins: {
    list: input => ipcRenderer.invoke('origins:list',input),
    options: input => ipcRenderer.invoke('origins:options',input),
    save: input => ipcRenderer.invoke('origins:save',input),
    setStatus: input => ipcRenderer.invoke('origins:setStatus',input),
    remove: input => ipcRenderer.invoke('origins:remove',input),
  },
  documentTypes: {
    list: input => ipcRenderer.invoke('documentTypes:list',input),
    save: input => ipcRenderer.invoke('documentTypes:save',input),
    setStatus: input => ipcRenderer.invoke('documentTypes:setStatus',input),
    remove: input => ipcRenderer.invoke('documentTypes:remove',input),
    addAlias: input => ipcRenderer.invoke('documentTypes:addAlias',input),
    removeAlias: input => ipcRenderer.invoke('documentTypes:removeAlias',input),
    addMarker: input => ipcRenderer.invoke('documentTypes:addMarker',input),
    removeMarker: input => ipcRenderer.invoke('documentTypes:removeMarker',input),
    history: input => ipcRenderer.invoke('documentTypes:history',input),
  },
  context: {
    timeline: input => ipcRenderer.invoke('context:timeline',input),
  },
  leads: {
    list: input => ipcRenderer.invoke('leads:list',input),
    get: input => ipcRenderer.invoke('leads:get',input),
    options: input => ipcRenderer.invoke('leads:options',input),
    save: input => ipcRenderer.invoke('leads:save',input),
    setStatus: input => ipcRenderer.invoke('leads:setStatus',input),
    remove: input => ipcRenderer.invoke('leads:remove',input),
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
    getPersonalProfile: () => ipcRenderer.invoke('auth:get-personal-profile'),
    savePersonalProfile: fields => ipcRenderer.invoke('auth:save-personal-profile', fields),
    signIn: (credentials) => ipcRenderer.invoke('auth:sign-in', credentials),
    signOut: () => ipcRenderer.invoke('auth:sign-out'),
    onAccountChanged: (callback) => {
      const listener = (_event, account) => callback(account);
      ipcRenderer.on('auth:account-changed', listener);
      return () => ipcRenderer.removeListener('auth:account-changed', listener);
    },
  },
});
