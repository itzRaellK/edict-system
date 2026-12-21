import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { Account, AuthFailure } from '../shared/auth';
import type { NeuralState } from './ambient/NeuralRenderer';
import { OrbBackdrop } from './components/OrbBackdrop';
import { ApplicationShell } from './components/ApplicationShell';
import { AccessHelpModal } from './components/login/AccessHelpModal';
import { Button, TextField } from './design-system/primitives';
import { useExperience } from './feedback/ExperienceProvider';
import { WorkspacePage } from './components/WorkspacePage';
import { SessionCacheProvider } from './components/data/session-cache';
import { HomePage } from './components/HomePage';
import { Sidebar } from './components/Sidebar';
import { SettingsPage } from './components/settings/SettingsPage';
import { UploadPanel } from './components/clients/UploadPanel';
import { uploads } from './components/clients/upload-queue';
import {toast} from './components/toast';
import { Toaster } from './components/Toaster';
import { PrivacyNotice } from './components/privacy/PrivacyNotice';
import { ProfilePageSkeleton } from './components/profile/ProfileLayout';
import { MessagingPageSkeleton } from './components/messaging/MessagingLayout';

const ClientsPage=lazy(()=>import('./components/clients/ClientsPage'));
const CasesPage=lazy(()=>import('./components/cases/CasesPage'));
const PleadingsPage=lazy(()=>import('./components/pleadings/PleadingsPage'));
const AuditPage=lazy(()=>import('./components/audit/AuditPage'));
const IntegrationsPage=lazy(()=>import('./components/integrations/IntegrationsPage'));
const ProfilePage=lazy(()=>import('./components/profile/ProfilePage'));
const TasksPage=lazy(()=>import('./components/tasks/TasksPage'));
const MessagingPage=lazy(()=>import('./components/messaging/MessagingPage'));
const CommercialPage=lazy(async()=>({default:(await import('./components/commercial/CommercialPage')).CommercialPage}));
function currentPage():'home'|'clients'|'cases'|'tasks'|'pleadings'|'commercial'|'messaging'|'settings'|'audit'|'integrations'|'profile'{
  if(location.hash.startsWith('#/configuracoes'))return 'settings';
  if(location.hash.startsWith('#/auditoria'))return 'audit';
  if(location.hash.startsWith('#/integracoes'))return 'integrations';
  if(location.hash.startsWith('#/comercial'))return 'commercial';
  if(location.hash==='#/conversas'||location.hash.startsWith('#/conversas/'))return 'messaging';
  if(location.hash.startsWith('#/clientes'))return 'clients';
  if(location.hash.startsWith('#/processos'))return 'cases';
  if(location.hash.startsWith('#/tarefas'))return 'tasks';
  if(location.hash.startsWith('#/pecas'))return 'pleadings';
  if(location.hash==='#/perfil'||location.hash.startsWith('#/perfil/'))return 'profile';
  return 'home';
}

const messages: Record<AuthFailure, string> = {
  access_denied: 'Seu usuário não possui um perfil ativo com acesso à aplicação. Procure a administração.',
  invalid_credentials: 'E-mail ou senha incorretos. Confira seus dados e tente novamente.',
  email_not_confirmed: 'Seu e-mail ainda precisa ser confirmado. Procure a administração ou a TI.',
  rate_limited: 'Muitas tentativas em pouco tempo. Aguarde um momento e tente novamente.',
  unavailable: 'Não foi possível conectar agora. Verifique sua conexão e tente novamente.',
  configuration: 'O acesso está indisponível neste momento. Entre em contato com a TI.',
  validation: 'Confira seu e-mail e preencha a senha para continuar.',
};

export function App() {
  const { play, animated } = useExperience();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember,setRemember]=useState(false);
  const [savedEmail,setSavedEmail]=useState('');
  const usableSavedPassword=remember && savedEmail.toLowerCase()===email.trim().toLowerCase() && !!savedEmail;
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [booting, setBooting] = useState(true);
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState(false);
  const [fields, setFields] = useState<{ email?: string; password?: string }>({});
  const [helpOpen, setHelpOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [page,setPage] = useState(currentPage);
  const [homeRequest, setHomeRequest] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLElement>(null);

  function navigate(next: ReturnType<typeof currentPage>) {
    setPage(next);
    const hash=next==='settings'?'#/configuracoes/usuarios':next==='audit'?'#/auditoria':next==='integrations'?'#/integracoes/runpod':next==='clients'?'#/clientes':next==='cases'?'#/processos':next==='tasks'?'#/tarefas':next==='pleadings'?'#/pecas':next==='commercial'?'#/comercial':next==='messaging'?'#/conversas':next==='profile'?'#/perfil':'#/inicio';
    if (location.hash!==hash) location.hash=hash;
  }
  useEffect(() => {
    const update=() => setPage(currentPage());
    window.addEventListener('hashchange',update);
    return () => window.removeEventListener('hashchange',update);
  },[]);
  useEffect(() => { document.title=account ? `${page==='settings'?'Configurações':page==='audit'?'Auditoria':page==='integrations'?'Integrações':page==='clients'?'Clientes':page==='cases'?'Processos':page==='tasks'?'Tarefas':page==='pleadings'?'Peças':page==='commercial'?'Comercial':page==='messaging'?'Conversas':page==='profile'?'Meu perfil':'Início'} · Edict` : 'Edict'; },[account?.id,page]);

  function reportError(message:string) {
    setError(true);
    toast.error(message);
  }

  function signalError() {
    play('error');
    if (animated) card.current?.animate([
      { transform: 'translateX(0)' }, { transform: 'translateX(-4px)' },
      { transform: 'translateX(3px)' }, { transform: 'translateX(0)' },
    ], { duration: 260, easing: 'ease-out' });
  }

  useEffect(() => {
    const bridge = window.edict;
    let active = true;
    const unsubscribe = bridge?.auth.onAccountChanged((next) => { if (active) setAccount(next); });
    if (bridge) {
      void Promise.all([bridge.auth.getAccount(),bridge.auth.getRemembered().catch(()=>null)]).then(([next,saved])=>{
        if(!active)return;
        setAccount(next);
        if(saved){setEmail(saved.email);setSavedEmail(saved.email);setRemember(true);}
      })
        .catch(() => { if (active) reportError(messages.unavailable); })
        .finally(() => { if (active) setBooting(false); });
    } else setBooting(false);
    return () => { active = false; unsubscribe?.(); };
  }, []);

  useEffect(() => {
    setHomeRequest(0);

  }, [account?.id]);
  useLayoutEffect(()=>{uploads.setAccount(account?.id??null);},[account?.id]);

  useEffect(() => {
    const bridge = window.edict;
    if (!account || !bridge) return;
    let active = true;
    const check = () => {
      if (document.hidden) return;
      void bridge.auth.getAccount().then(next => { if (active) setAccount(next); })
        .catch(() => { if (active) { reportError(messages.unavailable); play('error'); } });
    };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => { active = false; window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, [account?.id, play]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const validation: typeof fields = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) validation.email = 'Informe um e-mail válido.';
    if (!password && !usableSavedPassword) validation.password = 'Informe sua senha.';
    setFields(validation);
    setError(false);
    if (validation.email || validation.password) {
      if (validation.email) toast.error(validation.email);
      if (validation.password) toast.error(validation.password);
      signalError();
      (validation.email ? emailField : passwordField).current?.focus();
      return;
    }
    if (!window.edict) { reportError('Para entrar, abra o aplicativo Edict no seu computador.'); signalError(); return; }
    play('submit');
    setBusy(true);
    try {
      const result = await window.edict.auth.signIn({ email: email.trim(), password,remember });
      if (result.ok) { setAccount(result.account); setPassword(''); setVisible(false); if(result.remembered){setSavedEmail(email.trim());}else if(remember){setSavedEmail('');setRemember(false);toast.error('Você entrou, mas não foi possível memorizar o acesso neste computador.');} play('success'); }
      else { reportError(messages[result.code]); signalError(); }
    } catch { reportError(messages.unavailable); signalError(); }
    finally { setBusy(false); }
  }

  async function signOut() {
    if (signingOut || !window.edict) return;
    setSigningOut(true); setError(false);
    try { await window.edict.auth.signOut(); setAccount(null); navigate('home'); play('exit'); }
    catch { reportError('Não foi possível sair da conta. Tente novamente.'); play('error'); }
    finally { setSigningOut(false); }
  }

  const invalid = Boolean(error || fields.email || fields.password);
  const neuralState: NeuralState = booting || busy ? 'thinking' : invalid ? 'error' : account ? 'success' : focused ? 'attentive' : 'idle';
  const status = booting ? 'Preparando acesso' : busy ? (account ? 'Encerrando sessão' : 'Autenticando') : invalid ? 'Verifique seu acesso' : account ? 'Sessão iniciada' : 'Aguardando acesso';

  return <ApplicationShell authenticated={!!account}>
    {account ? <SessionCacheProvider key={account.id}><div className="workspace-layout">
      <Sidebar page={page} signingOut={signingOut} onProfile={() => { navigate('profile'); play('tap'); }} onSettings={() => { navigate('settings'); play('tap'); }} onAudit={() => { navigate('audit'); play('tap'); }} onIntegrations={() => { navigate('integrations'); play('tap'); }} onClients={() => { navigate('clients'); play('tap'); }} onCases={() => { navigate('cases'); play('tap'); }} onTasks={() => { navigate('tasks'); play('tap'); }} onPleadings={() => { navigate('pleadings'); play('tap'); }} onCommercial={() => { navigate('commercial'); play('tap'); }} onMessaging={() => { navigate('messaging'); play('tap'); }} onHome={() => { navigate('home'); setHomeRequest(current => current + 1); play('tap'); }} onSignOut={() => { void signOut(); }} />
      <HomePage key={`home:${account.id}`} profile={account.profile} visible={page==='home'} homeRequest={homeRequest} />
      {page==='clients' && <Suspense fallback={null}><ClientsPage key={account.id} profile={account.profile}/></Suspense>}
      {page==='cases' && <Suspense fallback={null}><CasesPage key={account.id} profile={account.profile}/></Suspense>}
      {page==='tasks' && <Suspense fallback={null}><TasksPage key={account.id}/></Suspense>}
      {page==='pleadings' && <Suspense fallback={null}><PleadingsPage key={account.id} profile={account.profile}/></Suspense>}
      {page==='commercial' && <Suspense fallback={null}><CommercialPage key={account.id} profile={account.profile}/></Suspense>}
      {page==='messaging' && <Suspense fallback={<MessagingPageSkeleton/>}><MessagingPage key={account.id} profile={account.profile}/></Suspense>}
      {page==='audit' && <Suspense fallback={null}><AuditPage key={account.id}/></Suspense>}
      {page==='integrations' && <Suspense fallback={null}><IntegrationsPage key={account.id}/></Suspense>}
      {page==='profile' && <Suspense fallback={<ProfilePageSkeleton />}><ProfilePage key={account.id} profile={account.profile}/></Suspense>}
      {page==='settings' && <SettingsPage key={`settings:${account.id}`} profile={account.profile} />}
      <UploadPanel key={`uploads:${account.id}`} />
    </div></SessionCacheProvider> : <WorkspacePage layout="full" title="Acesso ao Edict" className="access-stage">
      <OrbBackdrop state={neuralState} className="access-backdrop" />
      <div className="access-layout">
        <section className="brand-panel" aria-labelledby="brand-title">
          <div className="brand-copy">
            <h2 id="brand-title">O próximo nível da advocacia brasileira.</h2>
          </div>
        </section>
        <section ref={card} className={`access-card ${invalid ? 'has-error' : ''} ${busy ? 'is-busy' : ''}`} aria-label="Acesso ao Edict">
          <span className="sr-only" role="status">{status}</span>
          {booting ? <div className="session-loading" role="status"><span className="spinner" /> Preparando acesso…</div> : <div className="panel-view" key="login">
              <div className="card-heading"><h1>Entrar</h1><p>Acesse seu ambiente de trabalho.</p></div>
              <form onSubmit={signIn} noValidate aria-label="Entrar na conta" aria-busy={busy} onFocusCapture={() => setFocused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
                <TextField ref={emailField} id="email" name="email" label="E-mail corporativo" icon="mail" type="email" placeholder="seu.nome@escritorio.com.br" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={320} value={email} disabled={busy} onChange={(event) => { setEmail(event.target.value); setFields(current => ({ ...current, email: undefined })); setError(false); }} invalid={!!fields.email} required />
                <TextField ref={passwordField} id="password" name="password" label="Senha" icon="lock" type={visible ? 'text' : 'password'} placeholder={usableSavedPassword?'Senha memorizada neste computador':'Sua senha'} autoComplete="current-password" maxLength={4096} value={password} disabled={busy} onChange={(event) => { setPassword(event.target.value); setFields(current => ({ ...current, password: undefined })); setError(false); }} invalid={!!fields.password} required trailing={<Button iconOnly className="password-toggle" label={visible ? 'Ocultar senha' : 'Mostrar senha'} icon={visible ? 'eye-off' : 'eye'} aria-pressed={visible} onClick={() => setVisible(current => !current)} disabled={busy} />} />
                <label className="login-remember"><input type="checkbox" checked={remember} disabled={busy} onChange={event=>{
                  const checked=event.target.checked;setRemember(checked);
                  if(!checked){void window.edict?.auth.forget().then(()=>setSavedEmail('')).catch(()=>{setRemember(true);reportError('Não foi possível remover o acesso memorizado. Tente novamente.');});}
                }} />Memorizar usuário e senha</label>
                <Button className="sign-in-button relative text-center" type="submit" disabled={busy}
                  icon={busy?undefined:'arrow'} iconPosition="end" iconClassName="pointer-events-none absolute right-4">
                  {busy ? <><span className="spinner" /> Entrando…</> : <span>Entrar</span>}
                </Button>
              </form>
              <div className="access-help flex-wrap gap-x-4">
                <Button variant="text" onClick={() => { play('tap'); setHelpOpen(true); }}>Solicitar redefinição de senha</Button>
                <Button variant="text" aria-haspopup="dialog" onClick={() => { play('tap'); setPrivacyOpen(true); }}>Privacidade e LGPD</Button>
              </div>
            </div>}
        </section>
      </div>
    </WorkspacePage>}
    <Toaster />
    <AccessHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    <PrivacyNotice open={!account && privacyOpen} onClose={() => setPrivacyOpen(false)} />
  </ApplicationShell>;
}
