import {BackendConnection} from './backend-connection.cjs';
import { app, BrowserWindow, clipboard, ipcMain, Menu, nativeTheme, screen, session, type IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';
import { LoginMemory } from './login-memory.cjs';
import { DesktopAuth } from './auth.cjs';
import { ClientFiles } from './client-files.cjs';
import { WorkspaceStore } from './database/workspace-store.cjs';
import { VoiceBridge } from './voice.cjs';
import { WakeHost } from './wake.cjs';
import { WakeModel } from './wake-model.cjs';
import { appendFile } from 'node:fs/promises';
import { WAKE_PHRASES } from '../shared/voice.js';
import { messagingOperations } from '../shared/messaging.js';
import { pleadingOperations } from '../shared/pleadings.js';
import { PleadingFiles } from './pleading-files.cjs';
import { InstructionsBridge, KnowledgeFilesBridge } from './knowledge-files.cjs';
import { RecordPresence } from './presence.cjs';
import { errorReport, failedBridgeResult, failureReport, FailureReporter, newTraceId } from '../shared/failures.js';
import { callTrace } from './correlation.cjs';

const appDirectory = app.getAppPath();
if (!app.isPackaged) {
  const dataDirectory = process.env.EDICT_USER_DATA_DIR || join(appDirectory, '.cache/user-data');
  mkdirSync(dataDirectory, { recursive: true });
  app.setPath('userData', dataDirectory);
}
app.setName('Edict');
const applicationId = 'br.com.edict.desktop';
const applicationIcon = join(appDirectory, 'assets', process.platform === 'win32' ? 'app-icon.ico' : 'app-icon.png');
if (process.platform === 'win32') app.setAppUserModelId(applicationId);
let window: BrowserWindow | null = null;
let auth: DesktopAuth;
let workspace: WorkspaceStore;
let presence: RecordPresence;
const backendSession=process.argv.find(value=>value.startsWith('--edict-backend-session='))?.slice('--edict-backend-session='.length);
if(backendSession&&!/^[0-9a-f-]{36}$/.test(backendSession))throw new Error('Invalid backend session.');
const backendConnection=new BackendConnection(backendSession?join(appDirectory,'.cache/backend-connections',backendSession+'.json'):undefined);
const entryFile = join(appDirectory, 'dist/index.html');
const developmentUrl = !app.isPackaged && process.env.EDICT_DEV_SERVER_URL === 'http://127.0.0.1:1420'
  ? process.env.EDICT_DEV_SERVER_URL : null;

/**
 * Global failure record of the desktop: every IPC channel registered below goes through this wrapper, so a call of the
 * bridge that throws, or answers unavailable/failed, reaches the audit with its channel; no channel reports by itself.
 */
const failures=new FailureReporter(report=>auth?auth.reportFailure(report,app.getVersion()):Promise.resolve());
const registerHandler=ipcMain.handle.bind(ipcMain);
ipcMain.handle=((channel:string,listener:(event:IpcMainInvokeEvent,...args:any[])=>unknown)=>registerHandler(channel,(event,...args)=>{
  // One request id per call (a Sophia request keeps its own id): it goes to the backend as traceparent and with the failure.
  const traceId=newTraceId((args[0] as {requestId?:unknown}|undefined)?.requestId);
  return callTrace.run({traceId},async()=>{
    try{
      const result=await listener(event,...args);
      const code=failedBridgeResult(result);
      if(code)failures.report({where:'bridge',place:channel,code,correlationId:traceId});
      return result;
    }catch(error){
      if(!(error instanceof Error&&error.message==='Acesso não permitido.'))failures.report(errorReport('bridge',channel,error,traceId));
      throw error;
    }
  });
})) as typeof ipcMain.handle;
process.on('unhandledRejection',error=>failures.report(errorReport('main','unhandledRejection',error)));
process.on('uncaughtExceptionMonitor',error=>failures.report(errorReport('main','uncaughtException',error)));

/** Windows gives the same disk as c: or C:, depending on how the program was opened; nothing else in the address may differ. */
const sameDrive = (url: string) => url.replace(/^file:\/\/\/[a-z]:/i, drive => drive.toUpperCase());
function assertTrusted(event: IpcMainInvokeEvent) {
  const frame = event.senderFrame;
  if (!window || !frame || event.sender !== window.webContents || frame !== window.webContents.mainFrame) throw new Error('Acesso não permitido.');
  const frameUrl = new URL(frame.url);
  frameUrl.hash = '';
  const trusted = developmentUrl
    ? frameUrl.origin === developmentUrl
    : sameDrive(frameUrl.href) === sameDrive(pathToFileURL(entryFile).href);
  if (!trusted) throw new Error('Acesso não permitido.');
}

function createWindow() {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  window = new BrowserWindow({
    width: Math.min(1120, Math.floor(area.width * 0.92)),
    height: Math.min(740, Math.floor(area.height * 0.9)),
    minWidth: Math.min(560, area.width), minHeight: Math.min(420, area.height),
    title: 'Edict', icon: applicationIcon, backgroundColor: '#121315',
    frame: false, roundedCorners: true,
    autoHideMenuBar: true, show: false,
    webPreferences: {
      preload: join(appDirectory, 'electron/preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      webSecurity: true, spellcheck: false,
    },
  });
  window.setMenu(null);
  if (process.platform === 'win32') window.setAppDetails({ appId: applicationId, appIconPath: applicationIcon, appIconIndex: 0 });
  window.once('ready-to-show', () => {
    if (process.env.EDICT_START_HIDDEN !== '1') window?.show();
  });
  const publishState = () => {
    if (window && !window.isDestroyed()) window.webContents.send('window:state-changed', { maximized: window.isMaximized() });
  };
  window.on('maximize', publishState);
  window.on('unmaximize', publishState);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  // The Word editor asks to confirm leaving; what was typed is already with its server, so closing never waits for it.
  window.webContents.on('will-prevent-unload', event => event.preventDefault());
  // A page loaded again starts without open records.
  window.webContents.on('did-navigate', () => presence.clear());
  window.on('closed', () => { window = null; presence.clear(); });
  if (developmentUrl) void window.loadURL(developmentUrl);
  else void window.loadFile(entryFile);
}

void app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  workspace = new WorkspaceStore(app.getPath('userData'), join(appDirectory, '.generated/sqlite-schema.sql'));
  const wake=new WakeHost(appDirectory);
  // Only the microphone (audio, no camera) for the app's own page, used by the Sophia voice conversation.
  const trustedPage=(url:string|undefined)=>{if(!url)return false;try{const page=new URL(url);page.hash='';return developmentUrl?page.origin===developmentUrl:sameDrive(page.href)===sameDrive(pathToFileURL(entryFile).href);}catch{return false;}};
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    const media=details as {mediaTypes?:string[];requestingUrl?:string};
    const audioOnly=!!media.mediaTypes?.length&&media.mediaTypes.every(type=>type==='audio');
    // The main page (voice conversation) and the isolated activation window, microphone only.
    callback(permission==='media'&&audioOnly&&(contents===window?.webContents&&trustedPage(media.requestingUrl)||wake.owns(contents)&&media.requestingUrl===wake.page));
  });
  session.defaultSession.setPermissionCheckHandler((contents, permission, origin, details) =>
    permission==='media'&&(details as {mediaType?:string}).mediaType==='audio'&&(contents===window?.webContents&&(developmentUrl?origin===developmentUrl:origin==='file://'||trustedPage(origin))||wake.owns(contents)));
  const loginMemory=new LoginMemory(app.getPath('userData'));
  auth = new DesktopAuth(appDirectory, (account) => {
    if (!account) { void workspace.close(); presence.clear(); }
    if (window && !window.isDestroyed()) window.webContents.send('auth:account-changed', account);
  },loginMemory,()=>backendConnection.wait());
  presence=new RecordPresence(auth,state=>{if(window&&!window.isDestroyed())window.webContents.send('presence:changed',state);});
  for(const operation of ['enter','update','leave'] as const)ipcMain.handle('presence:'+operation,(event,input:unknown)=>{assertTrusted(event);return presence[operation](input);});
  // Chat attachments report their progress on the same channel as the folder uploads (token = document id).
  auth.documentProgress=(token,sent,total)=>{if(window&&!window.isDestroyed())window.webContents.send('client-documents:progress',{token,sent,total});};
  // Failures of the screen (page errors and React), sent by the page through the bridge.
  ipcMain.handle('failures:report',(event,input:unknown)=>{assertTrusted(event);const report=failureReport({...(input as object),where:'screen'});if(report)failures.report(report);});
  ipcMain.handle('clipboard:write-text', (event, value: unknown) => {
    assertTrusted(event);
    if (typeof value !== 'string') throw new Error('Texto inválido.');
    clipboard.writeText(value);
  });
  ipcMain.handle('auth:remembered', event=>{assertTrusted(event);return loginMemory.summary();});
  ipcMain.handle('auth:forget', async event=>{assertTrusted(event);await loginMemory.clear();});
  ipcMain.handle('auth:get-account', (event) => { assertTrusted(event); return auth.refreshAccount(); });
  ipcMain.handle('auth:get-personal-profile', event => { assertTrusted(event); return auth.personalProfile(); });
  ipcMain.handle('auth:save-personal-profile', (event, fields: unknown) => { assertTrusted(event); return auth.personalProfile({ fields }); });
  ipcMain.handle('auth:sign-in', (event, input: unknown) => { assertTrusted(event); return auth.signIn(input); });
  ipcMain.handle('auth:sign-out', (event) => { assertTrusted(event); return auth.signOut(); });
  ipcMain.handle('sophia:upload-document',(event,input:unknown)=>{assertTrusted(event);return auth.document('upload',input);});
  ipcMain.handle('documents:list-by-cpf',(event,input:unknown)=>{assertTrusted(event);return auth.document('listByCpf',input);});
  ipcMain.handle('sophia:download-document',(event,input:unknown)=>{assertTrusted(event);return auth.document('download',input);});
  for(const operation of ['list','get','submit','providers','documentTasks','status','decideRecordChange','inactivate','folders','saveFolder','deleteFolder','saveWorkspace','memories','getMemory','saveMemory','setMemory','trainings','getTraining','saveTraining','createTraining','deleteTraining'] as const) {
    ipcMain.handle('sophia:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.sophia(operation,input);});
  }
  for(const operation of messagingOperations) {
    ipcMain.handle('messaging:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.messaging(operation,input);});
  }
  for(const operation of ['list','get','options','save','setStatus','remove'] as const) {
    ipcMain.handle('catalogs:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageCatalogs(operation,input);});
  }
  for(const operation of ['list','references','cases','setReference','folders','saveFolder','removeFolder'] as const) {
    ipcMain.handle('client-documents:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageClientDocuments(operation,input);});
  }
  const clientFiles=new ClientFiles(auth,()=>window);
  const pleadingFiles=new PleadingFiles(auth,()=>window);
  const knowledgeFiles=new KnowledgeFilesBridge(auth);
  for(const operation of ['list','upload','remove'] as const)ipcMain.handle('knowledge-files:'+operation,(event,input:unknown)=>{assertTrusted(event);return knowledgeFiles[operation](input);});
  const instructions=new InstructionsBridge(auth);
  for(const operation of ['list','get','create','save','remove'] as const)ipcMain.handle('instructions:'+operation,(event,input:unknown)=>{assertTrusted(event);return instructions[operation](input);});
  for(const operation of pleadingOperations)ipcMain.handle('pleadings:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.pleadings(operation,input);});
  for(const operation of ['save','upload'] as const)ipcMain.handle('pleadings:'+operation,(event,input:unknown)=>{assertTrusted(event);return pleadingFiles[operation](input);});
  const voice=new VoiceBridge(auth,()=>window,appDirectory);
  const wakeModel=new WakeModel(appDirectory);
  // Activation by voice: the isolated window hears the phrases; only "heard" (with recent audio) reaches the main page.
  ipcMain.handle('voice:wake-start',async event=>{
    assertTrusted(event);
    // The first time, the model is downloaded; its progress goes to the movements panel (same channel as uploads).
    const model=await wakeModel.load(event=>{
      voice.emit({type:'model',...event});
      if(event.phase==='progress'&&window&&!window.isDestroyed())window.webContents.send('client-documents:progress',{token:'voice-model',sent:event.received??0,total:event.total});
    });
    if(!model)return {ok:false,code:'model_unavailable'};
    // While it listens for the name, a transcription token is kept ready for a faster start.
    voice.prepare();
    await wake.start(model,[...new Set(WAKE_PHRASES.map(phrase=>phrase.grammar)),'[unk]']);
    return {ok:true,data:null};
  });
  ipcMain.handle('voice:wake-stop',(event,release:unknown)=>{assertTrusted(event);if(release===true)wake.release();else wake.stop();});
  ipcMain.on('wake:ready',event=>wake.loaded(event.sender));
  // Development only: the words the recognizer heard around the name, to tune the activation rule with a real voice.
  ipcMain.on('wake:debug',(event,words:unknown)=>{
    if(!developmentUrl||!wake.owns(event.sender)||!Array.isArray(words))return;
    void appendFile(join(appDirectory,'.cache','voice','wake-debug.log'),new Date().toISOString()+' '+JSON.stringify(words).slice(0,2000)+String.fromCharCode(10)).catch(()=>{});
  });
  ipcMain.on('wake:heard',(event,audio:unknown)=>{
    if(!wake.owns(event.sender)||!Array.isArray(audio)||audio.length>200)return;
    const chunks=audio.filter((chunk):chunk is ArrayBuffer=>chunk instanceof ArrayBuffer&&chunk.byteLength<=64*1024);
    voice.emit({type:'wake',audio:chunks});
  });
  ipcMain.on('wake:failed',(event,code:unknown)=>{if(wake.owns(event.sender))voice.emit({type:'wake-error',code:typeof code==='string'?code.slice(0,40):'unavailable'});});
  ipcMain.handle('voice:start',event=>{assertTrusted(event);return voice.start();});
  ipcMain.handle('voice:stop',event=>{assertTrusted(event);voice.stop();});
  ipcMain.handle('voice:speak',(event,input:unknown)=>{assertTrusted(event);return voice.speak(input);});
  // Microphone audio arrives many times per second: a one-way message, checked like the others.
  ipcMain.on('voice:audio',(event,chunk:unknown)=>{try{assertTrusted(event as unknown as IpcMainInvokeEvent);}catch{return;}voice.audio(chunk);});
  ipcMain.handle('client-documents:choose',event=>{assertTrusted(event);return clientFiles.choose();});
  ipcMain.handle('client-documents:dropped',(event,paths:unknown)=>{assertTrusted(event);return clientFiles.dropped(paths);});
  ipcMain.handle('client-documents:upload',(event,input:unknown)=>{assertTrusted(event);return clientFiles.upload(input);});
  ipcMain.handle('client-documents:attach',(event,input:unknown)=>{assertTrusted(event);return clientFiles.attach(input);});
  ipcMain.handle('client-documents:preview',(event,input:unknown)=>{assertTrusted(event);return clientFiles.preview(input);});
  ipcMain.handle('client-documents:thumbnail',(event,input:unknown)=>{assertTrusted(event);return clientFiles.thumbnail(input);});
  ipcMain.handle('client-documents:save',(event,input:unknown)=>{assertTrusted(event);return clientFiles.save(input);});
  ipcMain.handle('client-documents:change',(event,input:unknown)=>{assertTrusted(event);return clientFiles.change(input);});
  ipcMain.handle('client-documents:remove',(event,input:unknown)=>{assertTrusted(event);return clientFiles.remove(input);});
  ipcMain.handle('clients:lookup-postal-code',(event,input:unknown)=>{assertTrusted(event);return auth.lookupPostalCode(input,'customers');});
  ipcMain.handle('users:lookup-postal-code',(event,input:unknown)=>{assertTrusted(event);return auth.lookupPostalCode(input);});
  ipcMain.handle('clients:removal',(event,input:unknown)=>{assertTrusted(event);return clientFiles.clientRemoval(input);});
  ipcMain.handle('context:timeline',(event,input:unknown)=>{assertTrusted(event);return auth.contextTimeline(input);});
  for(const operation of ['list','save','setStatus','remove','addAlias','removeAlias','addMarker','removeMarker','history'] as const)
    ipcMain.handle('documentTypes:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageDocumentTypes(operation,input);});
  for(const operation of ['list','get','options','save','setStatus','remove'] as const) {
    // Deleting a client takes everything that is only theirs (files included), so it goes through the backend.
    ipcMain.handle('clients:'+operation,(event,input:unknown)=>{assertTrusted(event);return operation==='remove'?clientFiles.deleteClient(input):auth.manageClients(operation,input);});
    if(operation!=='get')ipcMain.handle('origins:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageOrigins(operation,input);});
    ipcMain.handle('leads:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageLeads(operation,input);});
    ipcMain.handle('users:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageUsers(operation,input);});
  }
  for(const operation of ['list','inventory','save','state','start','stop','billing','catalog','create'] as const) {
    ipcMain.handle('runpod:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageRunPod(operation,input);});
  }
  for(const operation of ['list','occurrences','related','summary','setState'] as const) {
    ipcMain.handle('failure-issues:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.readFailures(operation,input);});
  }
  for(const operation of ['list','unread','read'] as const) {
    ipcMain.handle('notifications:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageNotifications(operation,input);});
  }
  for(const operation of ['list','options','totals'] as const) {
    ipcMain.handle('ai:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageAi(operation,input);});
  }
  for(const operation of ['list','options','counts','snapshot'] as const) {
    ipcMain.handle('audit:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.readAudit(operation,input);});
  }
  for(const operation of ['list','types','save','complete','remove'] as const) {
    ipcMain.handle('tasks:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageTasks(operation,input);});
  }
  for(const operation of ['list','options','save','setStatus','remove'] as const) {
    ipcMain.handle('cases:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageCases(operation,input);});
  }
  ipcMain.handle('integrations:list', (event,input: unknown) => { assertTrusted(event); return auth.integration('list',input); });
  ipcMain.handle('integrations:options', (event,input: unknown) => { assertTrusted(event); return auth.integration('options',input); });
  ipcMain.handle('integrations:create-batch', (event,input: unknown)=>{assertTrusted(event);return auth.integration('createBatch',input);});
  ipcMain.handle('integrations:create', (event,input: unknown) => { assertTrusted(event); return auth.integration('create',input); });
  ipcMain.handle('integrations:update', (event,input: unknown) => { assertTrusted(event); return auth.integration('update',input); });
  ipcMain.handle('integrations:set-status', (event,input: unknown) => { assertTrusted(event); return auth.integration('setStatus',input); });
  ipcMain.handle('integrations:remove', (event,input: unknown) => { assertTrusted(event); return auth.integration('remove',input); });
  async function draftOperation(event: IpcMainInvokeEvent, action: 'read' | 'save', content?: unknown) {
    assertTrusted(event);
    const actor = (await auth.refreshAccount())?.id;
    if (!actor) throw new Error('Sessão necessária.');
    if (action === 'save' && (typeof content !== 'string' || content.length > 12000)) throw new Error('Rascunho inválido.');
    const draft = await workspace.request(actor, action, content as string | undefined);
    if (auth.getAccount()?.id !== actor) throw new Error('Sessão encerrada.');
    return draft;
  }
  ipcMain.handle('workspace:get-draft', (event) => draftOperation(event, 'read'));
  ipcMain.handle('workspace:save-draft', (event, content: unknown) => draftOperation(event, 'save', content));
  ipcMain.handle('window:get-state', (event) => { assertTrusted(event); return { maximized: window!.isMaximized() }; });
  ipcMain.handle('window:minimize', (event) => { assertTrusted(event); window!.minimize(); });
  ipcMain.handle('window:toggle-maximize', (event) => {
    assertTrusted(event);
    if (window!.isMaximized()) window!.unmaximize();
    else window!.maximize();
  });
  ipcMain.handle('window:close', (event) => { assertTrusted(event); window!.close(); });
  ipcMain.handle('window:set-theme', (event, theme: unknown) => {
    assertTrusted(event);
    if (theme !== 'dark-gray' && theme !== 'dark-blue' && theme !== 'light') throw new Error('Tema inválido.');
    nativeTheme.themeSource = theme === 'light' ? 'light' : 'dark';
    window!.setBackgroundColor(theme === 'light' ? '#e7edf2' : theme === 'dark-blue' ? '#090e17' : '#121315');
  });
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { backendConnection.close();void workspace?.close(); });
