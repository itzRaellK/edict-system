import { test, expect, _electron, type ElectronApplication, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';

const appDirectory = resolve(fileURLToPath(new URL('../', import.meta.url)));
let server: Server;
let endpoint: string;
let electronApp: ElectronApplication;
let closed = false;
let page: Page;
let requests: { email?: string; password?: string }[];
let responseMode: 'success' | 'invalid' | 'unavailable';
let responseDelay = 0;
let profileMode: 'active' | 'denied' | 'unavailable' = 'active';
const testProfile = {
  id: 'test-profile', name: 'Pessoa de Teste',
  unit: { id: 'test-unit', name: 'Unidade de Teste' },
  sector: { id: 'test-sector', name: 'Setor de Teste' },
  role: { id: 'test-role', code: 'admin', name: 'Administrador' },
  isAdmin: true, permissions: [],
};
let profileRequests: { authorized: boolean; schema?: string; body: unknown }[] = [];

test.beforeAll(async () => {
  server = createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url?.startsWith('/auth/v1/token')) {
      let body = '';
      for await (const chunk of request) body += chunk;
      requests.push(JSON.parse(body));
      if (responseDelay) await new Promise(resolve => setTimeout(resolve, responseDelay));
      if (responseMode === 'invalid') {
        response.writeHead(400).end(JSON.stringify({ code: 'invalid_credentials', msg: 'Invalid login credentials' }));
      } else if (responseMode === 'unavailable') {
        response.destroy();
      } else {
        const payload = Buffer.from(JSON.stringify({ sub: 'test-account', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
        response.end(JSON.stringify({
          access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`, refresh_token: 'test-refresh-token',
          token_type: 'bearer', expires_in: 3600,
          user: { id: 'test-account', email: 'colaborador@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
        }));
      }
    } else if (request.url?.startsWith('/rest/v1/rpc/get_my_profile')) {
      let body = '';
      for await (const chunk of request) body += chunk;
      profileRequests.push({ authorized: Boolean(request.headers.authorization?.startsWith('Bearer eyJ')), schema: request.headers['content-profile'] as string | undefined, body: body ? JSON.parse(body) : {} });
      if (profileMode === 'unavailable') response.writeHead(503).end(JSON.stringify({ message: 'Profile unavailable' }));
      else response.end(JSON.stringify(profileMode === 'denied' ? null : testProfile));
    } else if (request.url?.startsWith('/auth/v1/logout')) response.writeHead(204).end();
    else response.writeHead(404).end('{}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.beforeEach(async ({}, testInfo) => {
  closed = false;
  requests = [];
  responseMode = 'success';
  responseDelay = 0;
  profileMode = 'active'; profileRequests = [];
  const environment: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) if (value !== undefined && name !== 'ELECTRON_RUN_AS_NODE') environment[name] = value;
  electronApp = await _electron.launch({
    args: [appDirectory],
    env: {
      ...environment,
      SUPABASE_URL: endpoint,
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_local_test',
      NEXT_START_HIDDEN: '1',
      NEXT_USER_DATA_DIR: join(appDirectory, '.cache/test-profiles', `test-${process.pid}-${testInfo.testId.replace(/[^a-zA-Z0-9]/g, '').slice(-30)}`),
    },
  });
  page = await electronApp.firstWindow();
  // Exercise real audio synthesis without playing test sounds in the office.
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true));
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
});

test.afterEach(async () => { if (!closed) await electronApp?.close(); });
test.afterAll(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); });

test('valida os campos, permite conferir a senha e exibe ajuda acessível', async () => {
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('Informe um e-mail válido.')).toBeVisible();
  await expect(page.getByLabel('E-mail corporativo')).toBeFocused();
  expect(requests).toHaveLength(0);
  await page.getByLabel('Senha', { exact: true }).fill('minha senha de teste');
  await page.getByRole('button', { name: 'Mostrar senha' }).click();
  await expect(page.getByLabel('Senha', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ocultar senha' }).click();
  await expect(page.getByLabel('Senha', { exact: true })).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Solicitar redefinição de senha' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
});

test('autentica pelo processo principal e encerra a sessão sem expor tokens à interface', async () => {
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha apenas para o teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa de Teste.' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Início' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Conta conectada')).toHaveCount(0);
  await expect(page.getByLabel('Rascunho para o assistente')).toHaveCount(0);
  expect(requests).toHaveLength(1);
  const account = await page.evaluate(() => window.next!.auth.getAccount());
  expect(account).toEqual({ id: 'test-account', email: 'colaborador@example.com', profile: testProfile });
  expect(profileRequests.length).toBeGreaterThan(0);
  expect(profileRequests.every(request => request.authorized && request.schema === 'users' && JSON.stringify(request.body) === '{}')).toBe(true);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  expect(await page.evaluate(() => typeof (window as unknown as { require?: unknown }).require)).toBe('undefined');
  await page.evaluate(() => window.next!.auth.signOut());
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.next!.auth.getAccount())).toBeNull();
});

test('mantém o login e apresenta erro quando as credenciais são recusadas', async () => {
  responseMode = 'invalid';
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha incorreta');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeEnabled();
  await expect(page.locator('.neural-field')).toHaveAttribute('data-state', 'error');
  expect(await page.evaluate(() => window.next!.auth.getAccount())).toBeNull();
});

test('adapta o login por largura e altura, incluindo 1360 × 760 e telas estreitas', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mkdir(join(appDirectory, '.cache/screenshots'), { recursive: true });
  await page.screenshot({ path: join(appDirectory, '.cache/screenshots/login-desktop.png') });
  await electronApp.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(780, 720); });
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  await page.screenshot({ path: join(appDirectory, '.cache/screenshots/login-compact.png') });
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setMinimumSize(280, 300));
  for (const [width, height] of [[1920, 1080], [1360, 760], [1024, 600], [800, 500], [640, 480], [560, 420], [390, 844], [320, 640]]) {
    await electronApp.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size[0], size[1]), [width, height]);
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Solicitar redefinição de senha' })).toBeInViewport();
    const dimensions = await page.locator('.access-card').boundingBox();
    expect(dimensions!.width).toBeLessThanOrEqual(410);
    expect(dimensions!.width).toBeGreaterThanOrEqual(Math.min(280, width - 48));
    await expect(page.getByLabel('E-mail corporativo')).toBeInViewport();
    await expect(page.getByLabel('Senha', { exact: true })).toBeInViewport();
    expect(await page.locator('.access-layout').evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: join(appDirectory, `.cache/screenshots/login-${width}x${height}.png`) });
  }
});

test('troca e preserva o tema sem armazenar dados da conta', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark-gray');
  await page.getByRole('button', { name: 'Alternar tema', exact: true }).click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark-blue');
  await mkdir(join(appDirectory, '.cache/screenshots'), { recursive: true });
  await page.screenshot({ path: join(appDirectory, '.cache/screenshots/login-dark-blue.png') });
  await page.getByRole('button', { name: 'Alternar tema', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'next.theme': 'light' });
  await mkdir(join(appDirectory, '.cache/screenshots'), { recursive: true });
  await page.screenshot({ path: join(appDirectory, '.cache/screenshots/login-light.png') });
  await page.getByRole('button', { name: 'Alternar tema', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark-gray');
  await page.screenshot({ path: join(appDirectory, '.cache/screenshots/login-dark-gray.png') });
});

test('mantém controles próprios da janela e restringe os comandos nativos', async () => {
  await expect(page.getByRole('button', { name: 'Minimizar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Maximizar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fechar Next', exact: true })).toBeVisible();
  expect(await electronApp.evaluate(({ Menu, BrowserWindow }) => ({ menu: Menu.getApplicationMenu(), frame: BrowserWindow.getAllWindows()[0].isMenuBarVisible() }))).toEqual({ menu: null, frame: false });
  await page.evaluate(() => {
    (window as unknown as { observedWindowState?: unknown }).observedWindowState = undefined;
    window.next!.window.onStateChanged(state => { (window as unknown as { observedWindowState: unknown }).observedWindowState = state; });
  });
  // Exercise the native state event while keeping the test window hidden.
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('window:state-changed', { maximized: true }));
  await expect(page.getByRole('button', { name: 'Restaurar janela' })).toBeVisible();
  await expect(page.locator('.desktop-shell')).toHaveClass(/is-maximized/);
  const rejected = await page.evaluate(async () => {
    try { await window.next!.window.setTheme('invalid' as never); return false; } catch { return true; }
  });
  expect(rejected).toBe(true);
});

test('desenha o cubo de vidro e respeita movimento reduzido e foco', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(page.locator('canvas')).toHaveAttribute('data-renderer', 'glass-cube');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const signature = async () => (await page.locator('canvas').screenshot({ animations: 'allow' })).toString('base64');
  const pixels = await page.locator('canvas').evaluate(canvas => {
    document.dispatchEvent(new Event('visibilitychange'));
    const gl = canvas.getContext('webgl2')!;
    const data = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    let painted = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) painted++;
    return { painted, error: gl.getError() };
  });
  expect(pixels.painted).toBeGreaterThan(1000);
  expect(pixels.error).toBe(0);
  const first = await signature();
  expect(first.length).toBeGreaterThan(1000);
  // Consecutive browser paints must keep the cube static in reduced-motion mode.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(await signature()).toBe(first);
  await page.getByLabel('E-mail corporativo').focus();
  await expect(page.locator('.neural-field')).toHaveAttribute('data-state', 'attentive');
  await page.getByRole('heading', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.neural-field')).toHaveAttribute('data-state', 'idle');
});

test('fecha o aplicativo pelo controle próprio da barra', async () => {
  const finished = electronApp.waitForEvent('close');
  await page.getByRole('button', { name: 'Fechar Next', exact: true }).click();
  await finished;
  closed = true;
});

test('anima quadros, pausa ao ocultar e retoma sem congelar', async () => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  await page.clock.install();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const frame = async () => (await page.locator('canvas').screenshot({ animations: 'allow' })).toString('base64');
  await page.clock.runFor(200);
  const first = await frame();
  await page.clock.runFor(500);
  expect(await frame()).not.toBe(first);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const paused = await frame();
  await page.clock.runFor(400);
  expect(await frame()).toBe(paused);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(400);
  expect(await frame()).not.toBe(paused);
});

test('segue o movimento do sistema sem botão de pausa e preserva a preferência de som', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await expect(page.getByRole('button', { name: /Pausar animação|Ativar animação/ })).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'on');
  await page.evaluate(() => localStorage.setItem('next.sound', 'off'));
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem('next.sound'))).toBe('off');
  await expect(page.getByRole('button', { name: 'Configurações de som' })).toHaveCount(0);
});

test('mostra processamento e sintetiza feedback de sucesso sem atrasar o login', async () => {
  responseDelay = 600;
  await page.evaluate(() => {
    const Base = window.AudioContext;
    (window as unknown as { audioContexts: AudioContext[] }).audioContexts = [];
    window.AudioContext = class extends Base {
      constructor(options?: AudioContextOptions) {
        super(options);
        (window as unknown as { audioContexts: AudioContext[] }).audioContexts.push(this);
      }
    };
  });
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.neural-field')).toHaveAttribute('data-state', 'thinking');
  await expect(page.getByRole('button', { name: 'Entrando…' })).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa de Teste.' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Início' })).toHaveAttribute('aria-selected', 'true');
  expect(await page.evaluate(() => (window as unknown as { audioContexts: AudioContext[] }).audioContexts.some(context => context.state === 'running'))).toBe(true);
});

test('mantém o armazenamento local protegido por sessão, sem painel de rascunho no Início', async () => {
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa de Teste.' })).toBeVisible();
  await expect(page.getByLabel('Rascunho para o assistente')).toHaveCount(0);
  await page.evaluate(() => window.next!.workspace.saveDraft('Texto do teste de IPC.'));
  expect(await page.evaluate(async () => (await window.next!.workspace.getDraft()).content)).toBe('Texto do teste de IPC.');
  await page.evaluate(() => window.next!.auth.signOut());
  const rejected = await page.evaluate(async () => { try { await window.next!.workspace.getDraft(); return false; } catch { return true; } });
  expect(rejected).toBe(true);
});

test('respeita o silêncio nos feedbacks sem oferecer controles de som na topbar', async () => {
  await page.evaluate(() => localStorage.setItem('next.sound', 'off'));
  await page.addInitScript(() => {
    const Base = window.AudioContext;
    (window as unknown as { audioContexts: AudioContext[] }).audioContexts = [];
    window.AudioContext = class extends Base {
      constructor(options?: AudioContextOptions) { super(options); (window as unknown as { audioContexts: AudioContext[] }).audioContexts.push(this); }
    };
  });
  await page.reload();
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa de Teste.' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { audioContexts: AudioContext[] }).audioContexts.length)).toBe(0);
  await expect(page.getByRole('button', { name: 'Configurações de som' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sair da conta' })).toHaveCount(0);
});

test('mantém a barra apenas com marca, tema e controles da janela, sem rodapé', async () => {
  const bar = page.locator('.window-bar');
  await expect(bar.getByText('Next', { exact: true })).toBeVisible();
  await expect(bar.getByRole('button')).toHaveCount(4);
  await expect(bar.locator('.window-identity svg path')).toHaveCount(1);
  await expect(bar.locator('filter, linearGradient, radialGradient')).toHaveCount(0);
  await expect(page.locator('footer, .stage-footer')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Configurações de som' })).toHaveCount(0);
});

test('mantém o formulário acessível com zoom de 200% e erros de validação', async () => {
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(2));
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('Informe um e-mail válido.')).toBeVisible();
  await expect(page.getByLabel('E-mail corporativo')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Solicitar redefinição de senha' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entendi' })).toBeInViewport();
});

test('adapta a interface sem bridge desktop e omite controles nativos', async () => {
  const opened = electronApp.waitForEvent('window');
  await electronApp.evaluate(async ({ BrowserWindow }, file) => {
    const preview = new BrowserWindow({ show: false, width: 390, height: 844, frame: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    await preview.loadFile(file);
  }, join(appDirectory, 'dist/index.html'));
  const preview = await opened;
  await preview.emulateMedia({ reducedMotion: 'reduce' });
  await expect(preview.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  await expect(preview.locator('.window-bar').getByRole('button')).toHaveCount(1);
  await expect(preview.getByRole('button', { name: 'Alternar tema', exact: true })).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Minimizar', exact: true })).toHaveCount(0);
  await expect(preview.getByRole('button', { name: 'Entrar', exact: true })).toBeInViewport();
  await preview.screenshot({ path: join(appDirectory, '.cache/screenshots/login-mobile.png') });
});

test('troca os temas diretamente sem perder o preenchimento do formulário', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');
  await page.getByLabel('E-mail corporativo').fill('teste@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de demonstração');
  const button = page.getByRole('button', { name: 'Alternar tema', exact: true });
  for (const theme of ['dark-blue', 'light', 'dark-gray']) {
    await button.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  }
  await expect(page.getByLabel('E-mail corporativo')).toHaveValue('teste@example.com');
  await expect(page.getByLabel('Senha', { exact: true })).toHaveValue('senha de demonstração');
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('nega a entrada sem perfil ativo, mesmo após autenticar no Auth', async () => {
  profileMode = 'denied';
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('perfil ativo');
  await expect(page.getByRole('tablist')).toHaveCount(0);
  expect(await page.evaluate(() => window.next!.auth.getAccount())).toBeNull();
});

test('revalida o perfil e encerra o acesso quando ele deixa de estar ativo', async () => {
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa de Teste.' })).toBeVisible();
  profileMode = 'denied';
  expect(await page.evaluate(() => window.next!.auth.getAccount())).toBeNull();
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  const rejected = await page.evaluate(async () => { try { await window.next!.workspace.getDraft(); return false; } catch { return true; } });
  expect(rejected).toBe(true);
});

test('Início abre o Nav compacto e preserva a separação entre as barras', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa de Teste.' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Início' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Fechar Início' })).toHaveCount(0);
  const topbar = page.getByRole('navigation', { name: 'Navegação da aplicação' });
  const frame = await page.locator('.window-bar').boundingBox(), tabs = await topbar.boundingBox();
  expect(tabs!.y).toBeGreaterThanOrEqual(frame!.y + frame!.height - 1);
  await expect(page.locator('.window-bar').getByRole('button', { name: 'Alternar tema' })).toHaveCount(0);
  await expect(topbar.getByRole('button')).toHaveCount(3);
  const actions = await topbar.locator('.workspace-actions button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));
  expect(actions).toEqual(['Notificações', 'Alternar tema', 'Meu perfil']);
  await expect(page.locator('.nav-workspace canvas')).toHaveAttribute('data-renderer', 'glass-cube');
  await expect(page.locator('footer, .access-layout')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Início' }).focus();
  await page.keyboard.press('Delete');
  await expect(page.getByRole('tab', { name: 'Início' })).toBeVisible();
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setMinimumSize(280, 300));
  for (const [width, height] of [[1360, 760], [1024, 600], [800, 500], [560, 420], [390, 844], [320, 640]]) {
    await electronApp.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(size[0], size[1]), [width, height]);
    await expect(page.getByRole('heading', { name: 'Olá, Pessoa de Teste.' })).toBeInViewport();
    await expect(page.getByLabel('Mensagem para o Nav')).toBeInViewport();
    await expect(page.getByRole('tab', { name: 'Início' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.locator('.nav-workspace').evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    expect(await page.getByLabel('Mensagem para o Nav').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeLessThanOrEqual(14);
    await mkdir(join(appDirectory, '.cache/screenshots'), { recursive: true });
    await page.screenshot({ path: join(appDirectory, `.cache/screenshots/nav-${width}x${height}.png`) });
  }
  await page.getByRole('button', { name: 'Mostrar conversas' }).click();
  await expect(page.getByRole('dialog', { name: 'Conversas com o Nav' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recolher conversas' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Mostrar conversas' })).toBeFocused();
  await page.getByRole('button', { name: 'Mostrar conversas' }).click();
  await page.getByRole('button', { name: 'Criar nova conversa', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Conversas com o Nav' })).toHaveCount(0);
  await expect(page.getByLabel('Mensagem para o Nav')).toBeFocused();
});

test('não libera o Início quando a leitura do perfil falha', async () => {
  profileMode = 'unavailable';
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Não foi possível conectar');
  await expect(page.getByRole('tablist')).toHaveCount(0);
  expect(await page.evaluate(() => window.next!.auth.getAccount())).toBeNull();
});

async function enterNav() {
  await page.getByLabel('E-mail corporativo').fill('colaborador@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha de teste');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByLabel('Mensagem para o Nav')).toBeVisible();
}

test('organiza conversas por pasta, preserva rascunhos e limpa os dados ao sair', async () => {
  test.setTimeout(45_000);
  await enterNav();
  const composer = page.getByLabel('Mensagem para o Nav');
  await composer.fill('Preparar pauta da equipe');
  await page.getByRole('button', { name: 'Visão geral', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olá, Pessoa de Teste.' })).toBeVisible();
  await page.getByRole('button', { name: 'Nav', exact: true }).click();
  await expect(composer).toHaveValue('Preparar pauta da equipe');
  await page.getByRole('button', { name: 'Criar pasta', exact: true }).click();
  await page.getByLabel('Nome da pasta').fill('Rotina');
  await page.getByRole('button', { name: 'Salvar pasta' }).click();
  await expect(page.getByRole('button', { name: 'Rotina', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Enviar mensagem', exact: true }).click();
  await expect(page.locator('.nav-message-user')).toContainText('Preparar pauta da equipe');
  await expect(page.locator('.nav-message-assistant')).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('apenas nesta sessão');
  await page.getByRole('button', { name: 'Opções de Preparar pauta da equipe' }).click();
  await page.getByLabel('Pasta de Preparar pauta da equipe').selectOption({ label: 'Rotina' });
  await expect(page.locator('.nav-folder')).toContainText('Preparar pauta da equipe');
  await page.getByRole('button', { name: 'Criar nova conversa', exact: true }).click();
  await expect(composer).toBeFocused();
  await composer.fill('Outro assunto');
  await page.getByRole('button', { name: 'Enviar mensagem', exact: true }).click();
  await page.getByRole('button', { name: 'Opções de Outro assunto' }).click();
  await page.getByRole('button', { name: 'Excluir conversa', exact: true }).click();
  await expect(page.locator('.nav-message-user')).toContainText('Preparar pauta da equipe');
  await expect(page.getByRole('button', { name: 'Outro assunto', exact: true })).toHaveCount(0);
  await page.evaluate(() => window.next!.auth.signOut());
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toBeVisible();
  await enterNav();
  await expect(page.locator('.nav-message')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Rotina', exact: true })).toHaveCount(0);
  await expect(composer).toHaveValue('');
});

test('limita a escrita longa, mantém leitura e envio acessíveis e respeita os temas', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enterNav();
  await electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 760));
  const composer = page.getByLabel('Mensagem para o Nav');
  const longText = Array.from({ length: 100 }, (_, index) => `Linha ${index + 1}: conteúdo de teste para verificar leitura e escrita extensas.`).join('\n');
  const short = await composer.boundingBox();
  await composer.fill(longText);
  const grown = await composer.boundingBox();
  expect(grown!.height).toBeGreaterThan(short!.height);
  expect(grown!.height).toBeLessThanOrEqual(160);
  expect(await composer.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(page.getByRole('button', { name: 'Enviar mensagem', exact: true })).toBeInViewport();
  await page.getByRole('button', { name: 'Enviar mensagem', exact: true }).click();
  await expect(page.locator('.nav-message-text')).toHaveText(longText);
  expect(await page.getByRole('region', { name: 'Histórico da conversa' }).evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(composer).toBeInViewport();
  expect((await composer.boundingBox())!.height).toBeLessThanOrEqual(40);
  await composer.fill('Rascunho preservado entre temas');
  for (const theme of ['dark-blue', 'light', 'dark-gray']) {
    await page.getByRole('button', { name: 'Alternar tema', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(composer).toHaveValue('Rascunho preservado entre temas');
    await expect(composer).toBeInViewport();
    await page.screenshot({ path: join(appDirectory, `.cache/screenshots/nav-${theme}.png`) });
  }
  await page.evaluate(() => document.body.style.zoom = '2');
  await expect(composer).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Enviar mensagem', exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
