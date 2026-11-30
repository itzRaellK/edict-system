import { app, BrowserWindow, ipcMain, Menu, nativeTheme, screen, session, type IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';
import { DesktopAuth } from './auth.cjs';
import { WorkspaceStore } from './database/workspace-store.cjs';

const appDirectory = app.getAppPath();
if (!app.isPackaged) {
  const dataDirectory = process.env.NEXT_USER_DATA_DIR || join(appDirectory, '.cache/user-data');
  mkdirSync(dataDirectory, { recursive: true });
  app.setPath('userData', dataDirectory);
}
app.setName('Next');
const applicationId = 'br.com.next.desktop';
const applicationIcon = join(appDirectory, 'assets', process.platform === 'win32' ? 'app-icon.ico' : 'app-icon.png');
if (process.platform === 'win32') app.setAppUserModelId(applicationId);
let window: BrowserWindow | null = null;
let auth: DesktopAuth;
let workspace: WorkspaceStore;
const entryFile = join(appDirectory, 'dist/index.html');
const developmentUrl = !app.isPackaged && process.env.NEXT_DEV_SERVER_URL === 'http://127.0.0.1:1420'
  ? process.env.NEXT_DEV_SERVER_URL : null;

function assertTrusted(event: IpcMainInvokeEvent) {
  const frame = event.senderFrame;
  if (!window || !frame || event.sender !== window.webContents || frame !== window.webContents.mainFrame) throw new Error('Acesso não permitido.');
  const trusted = developmentUrl
    ? new URL(frame.url).origin === developmentUrl
    : frame.url === pathToFileURL(entryFile).href;
  if (!trusted) throw new Error('Acesso não permitido.');
}

function createWindow() {
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  window = new BrowserWindow({
    width: Math.min(1120, Math.floor(area.width * 0.92)),
    height: Math.min(740, Math.floor(area.height * 0.9)),
    minWidth: Math.min(560, area.width), minHeight: Math.min(420, area.height),
    title: 'Next', icon: applicationIcon, backgroundColor: '#121315',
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
  window.once('ready-to-show', () => { if (process.env.NEXT_START_HIDDEN !== '1') window?.show(); });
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
  auth = new DesktopAuth(appDirectory, (account) => {
    if (!account) void workspace.close();
    if (window && !window.isDestroyed()) window.webContents.send('auth:account-changed', account);
  });
  ipcMain.handle('auth:get-account', (event) => { assertTrusted(event); return auth.refreshAccount(); });
  ipcMain.handle('auth:sign-in', (event, input: unknown) => { assertTrusted(event); return auth.signIn(input); });
  ipcMain.handle('auth:sign-out', (event) => { assertTrusted(event); return auth.signOut(); });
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
app.on('before-quit', () => { void workspace?.close(); });
