import {BackendConnection} from './backend-connection.cjs';
import { app, BrowserWindow, clipboard, ipcMain, Menu, nativeTheme, screen, session, type IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';
import { LoginMemory } from './login-memory.cjs';
import { DesktopAuth } from './auth.cjs';
import { ClientFiles } from './client-files.cjs';
import { WorkspaceStore } from './database/workspace-store.cjs';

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
const backendSession=process.argv.find(value=>value.startsWith('--edict-backend-session='))?.slice('--edict-backend-session='.length);
if(backendSession&&!/^[0-9a-f-]{36}$/.test(backendSession))throw new Error('Invalid backend session.');
const backendConnection=new BackendConnection(backendSession?join(appDirectory,'.cache/backend-connections',backendSession+'.json'):undefined);
const entryFile = join(appDirectory, 'dist/index.html');
const developmentUrl = !app.isPackaged && process.env.EDICT_DEV_SERVER_URL === 'http://127.0.0.1:1420'
  ? process.env.EDICT_DEV_SERVER_URL : null;

function assertTrusted(event: IpcMainInvokeEvent) {
  const frame = event.senderFrame;
  if (!window || !frame || event.sender !== window.webContents || frame !== window.webContents.mainFrame) throw new Error('Acesso não permitido.');
  const frameUrl = new URL(frame.url);
  frameUrl.hash = '';
  const trusted = developmentUrl
    ? frameUrl.origin === developmentUrl
    : frameUrl.href === pathToFileURL(entryFile).href;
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
  window.on('closed', () => { window = null; });
  if (developmentUrl) void window.loadURL(developmentUrl);
  else void window.loadFile(entryFile);
}

void app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  workspace = new WorkspaceStore(app.getPath('userData'), join(appDirectory, '.generated/sqlite-schema.sql'));
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  const loginMemory=new LoginMemory(app.getPath('userData'));
  auth = new DesktopAuth(appDirectory, (account) => {
    if (!account) void workspace.close();
    if (window && !window.isDestroyed()) window.webContents.send('auth:account-changed', account);
  },loginMemory,()=>backendConnection.wait());
  // Chat attachments report their progress on the same channel as the folder uploads (token = document id).
  auth.documentProgress=(token,sent,total)=>{if(window&&!window.isDestroyed())window.webContents.send('client-documents:progress',{token,sent,total});};
  ipcMain.handle('clipboard:write-text', (event, value: unknown) => {
    assertTrusted(event);
    if (typeof value !== 'string') throw new Error('Texto inválido.');
    clipboard.writeText(value);
  });
  ipcMain.handle('auth:remembered', event=>{assertTrusted(event);return loginMemory.summary();});
  ipcMain.handle('auth:forget', async event=>{assertTrusted(event);await loginMemory.clear();});
  ipcMain.handle('auth:get-account', (event) => { assertTrusted(event); return auth.refreshAccount(); });
  ipcMain.handle('auth:sign-in', (event, input: unknown) => { assertTrusted(event); return auth.signIn(input); });
  ipcMain.handle('auth:sign-out', (event) => { assertTrusted(event); return auth.signOut(); });
  ipcMain.handle('sophia:upload-document',(event,input:unknown)=>{assertTrusted(event);return auth.document('upload',input);});
  ipcMain.handle('documents:list-by-cpf',(event,input:unknown)=>{assertTrusted(event);return auth.document('listByCpf',input);});
  ipcMain.handle('sophia:download-document',(event,input:unknown)=>{assertTrusted(event);return auth.document('download',input);});
  for(const operation of ['list','get','submit','status','inactivate','folders','saveFolder','deleteFolder','saveWorkspace','memories','getMemory','saveMemory','setMemory','trainings','getTraining','saveTraining','skills','getSkill','saveSkill','createTraining','createSkill','deleteTraining','deleteSkill'] as const) {
    ipcMain.handle('sophia:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.sophia(operation,input);});
  }
  for(const operation of ['list','options','save','setStatus','remove'] as const) {
    ipcMain.handle('catalogs:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageCatalogs(operation,input);});
  }
  for(const operation of ['list','references','cases','setReference'] as const) {
    ipcMain.handle('client-documents:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageClientDocuments(operation,input);});
  }
  const clientFiles=new ClientFiles(auth,()=>window);
  ipcMain.handle('client-documents:choose',event=>{assertTrusted(event);return clientFiles.choose();});
  ipcMain.handle('client-documents:dropped',(event,paths:unknown)=>{assertTrusted(event);return clientFiles.dropped(paths);});
  ipcMain.handle('client-documents:upload',(event,input:unknown)=>{assertTrusted(event);return clientFiles.upload(input);});
  ipcMain.handle('client-documents:preview',(event,input:unknown)=>{assertTrusted(event);return clientFiles.preview(input);});
  ipcMain.handle('client-documents:thumbnail',(event,input:unknown)=>{assertTrusted(event);return clientFiles.thumbnail(input);});
  ipcMain.handle('client-documents:save',(event,input:unknown)=>{assertTrusted(event);return clientFiles.save(input);});
  ipcMain.handle('client-documents:change',(event,input:unknown)=>{assertTrusted(event);return clientFiles.change(input);});
  ipcMain.handle('client-documents:remove',(event,input:unknown)=>{assertTrusted(event);return clientFiles.remove(input);});
  ipcMain.handle('clients:lookup-postal-code',(event,input:unknown)=>{assertTrusted(event);return auth.lookupPostalCode(input,'customers');});
  ipcMain.handle('users:lookup-postal-code',(event,input:unknown)=>{assertTrusted(event);return auth.lookupPostalCode(input);});
  for(const operation of ['list','get','options','save','setStatus','remove'] as const) {
    ipcMain.handle('clients:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageClients(operation,input);});
    if(operation!=='get')ipcMain.handle('origins:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageOrigins(operation,input);});
    ipcMain.handle('leads:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageLeads(operation,input);});
    ipcMain.handle('users:'+operation,(event,input:unknown)=>{assertTrusted(event);return auth.manageUsers(operation,input);});
  }
  for(const operation of ['list','options','progress','save','advance','setSituation','setStatus','remove'] as const) {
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
