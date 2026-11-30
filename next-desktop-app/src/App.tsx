import { useEffect, useReducer, useRef, useState, type FormEvent } from 'react';
import type { Account, AuthFailure } from '../shared/auth';
import type { NeuralState } from './ambient/NeuralRenderer';
import { Icon } from './components/Icon';
import { NeuralField } from './components/NeuralField';
import { WindowBar } from './components/WindowBar';
import { Button, IconButton, TextField } from './design-system/primitives';
import { useExperience } from './feedback/ExperienceProvider';
import { HomePage } from './components/HomePage';
import { WorkspaceTabs } from './components/WorkspaceTabs';
import { WorkspaceActions } from './components/WorkspaceActions';
import { createWorkspace, workspaceReducer } from '../shared/workspace-tabs';

const messages: Record<AuthFailure, string> = {
  access_denied: 'Seu usuário não possui um perfil ativo com acesso à aplicação. Procure a administração.',
  invalid_credentials: 'E-mail ou senha incorretos. Confira seus dados e tente novamente.',
  email_not_confirmed: 'Seu e-mail ainda precisa ser confirmado. Procure a administração ou a TI.',
  rate_limited: 'Muitas tentativas em pouco tempo. Aguarde um momento e tente novamente.',
  unavailable: 'Não foi possível conectar agora. Verifique sua conexão e tente novamente.',
  configuration: 'O acesso está indisponível neste momento. Entre em contato com a TI.',
  validation: 'Confira seu e-mail e preencha a senha para continuar.',
};

function AccessHelp({ open, onClose }: { open: boolean; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  return <dialog className="glass-surface help-dialog" ref={dialog} onClose={onClose} aria-labelledby="help-title" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <IconButton className="dialog-close" label="Fechar ajuda" icon="close" onClick={onClose} />
    <span className="surface-symbol"><Icon name="help" /></span>
    <h2 id="help-title">Redefinição de senha</h2>
    <p>A redefinição de senha é realizada pelos responsáveis pela gestão de usuários do escritório. Entre em contato com eles para solicitar a alteração.</p>
    <Button onClick={onClose}>Entendi <Icon name="check" /></Button>
  </dialog>;
}

export function App() {
  const { play, animated } = useExperience();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [booting, setBooting] = useState(true);
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<{ email?: string; password?: string }>({});
  const [helpOpen, setHelpOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [navigation, dispatch] = useReducer(workspaceReducer, undefined, createWorkspace);
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLElement>(null);

  function signalError() {
    play('error');
    if (animated) card.current?.animate([
      { transform: 'translateX(0)' }, { transform: 'translateX(-4px)' },
      { transform: 'translateX(3px)' }, { transform: 'translateX(0)' },
    ], { duration: 260, easing: 'ease-out' });
  }

  useEffect(() => {
    const bridge = window.next;
    let active = true;
    const unsubscribe = bridge?.auth.onAccountChanged((next) => { if (active) setAccount(next); });
    if (bridge) {
      void bridge.auth.getAccount().then((next) => { if (active) setAccount(next); })
        .catch(() => { if (active) setError(messages.unavailable); })
        .finally(() => { if (active) setBooting(false); });
    } else setBooting(false);
    return () => { active = false; unsubscribe?.(); };
  }, []);

  useEffect(() => {
    dispatch({ type: 'reset' });
    document.title = account ? 'Início · Next' : 'Next';
  }, [account?.id]);

  useEffect(() => {
    const bridge = window.next;
    if (!account || !bridge) return;
    let active = true;
    const check = () => {
      if (document.hidden) return;
      void bridge.auth.getAccount().then(next => { if (active) setAccount(next); })
        .catch(() => { if (active) { setError(messages.unavailable); play('error'); } });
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
    if (!password) validation.password = 'Informe sua senha.';
    setFields(validation);
    setError('');
    if (validation.email || validation.password) {
      signalError();
      (validation.email ? emailField : passwordField).current?.focus();
      return;
    }
    if (!window.next) { setError('Para entrar, abra o aplicativo Next no seu computador.'); signalError(); return; }
    play('submit');
    setBusy(true);
    try {
      const result = await window.next.auth.signIn({ email: email.trim(), password });
      if (result.ok) { setAccount(result.account); setPassword(''); setVisible(false); play('success'); }
      else { setError(messages[result.code]); signalError(); }
    } catch { setError(messages.unavailable); signalError(); }
    finally { setBusy(false); }
  }

  const invalid = Boolean(error || fields.email || fields.password);
  const neuralState: NeuralState = booting || busy ? 'thinking' : invalid ? 'error' : account ? 'success' : focused ? 'attentive' : 'idle';
  const status = booting ? 'Preparando acesso' : busy ? (account ? 'Encerrando sessão' : 'Autenticando') : invalid ? 'Verifique seu acesso' : account ? 'Sessão iniciada' : 'Aguardando acesso';

  return <div className={`desktop-shell ${maximized ? 'is-maximized' : ''}`}>
    <WindowBar onMaximized={setMaximized} showTheme={!account} />
    {account ? <>
      <nav className="workspace-bar" aria-label="Navegação da aplicação">
        <WorkspaceTabs navigation={navigation} onActivate={id => dispatch({ type: 'activate', id })} onClose={id => dispatch({ type: 'close', id })} />
        <WorkspaceActions profile={account.profile} />
      </nav>
      <HomePage key={account.id} profile={account.profile} error={error} />
    </> : <main className="access-stage">
      <div className="cube-glass-layer" aria-hidden="true" />
      <div className="access-layout">
        <section className="brand-panel" aria-labelledby="brand-title">
          <div className="cube-scene"><NeuralField state={neuralState} /></div>
          <div className="brand-copy">
            <h2 id="brand-title">O próximo nível<br />da advocacia brasileira.</h2>
          </div>
        </section>
        <section ref={card} className={`access-card ${invalid ? 'has-error' : ''} ${busy ? 'is-busy' : ''}`} aria-label="Acesso ao Next">
          <span className="sr-only" role="status">{status}</span>
          {booting ? <div className="session-loading" role="status"><span className="spinner" /> Preparando acesso…</div> : <div className="panel-view" key="login">
              <div className="card-heading"><h1>Entrar</h1><p>Acesse seu ambiente de trabalho.</p></div>
              <form onSubmit={signIn} noValidate aria-label="Entrar na conta" aria-busy={busy} onFocusCapture={() => setFocused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
                <TextField ref={emailField} id="email" name="email" label="E-mail corporativo" icon="mail" type="email" placeholder="seu.nome@escritorio.com.br" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={320} value={email} disabled={busy} onChange={(event) => { setEmail(event.target.value); setFields(current => ({ ...current, email: undefined })); setError(''); }} error={fields.email} required />
                <TextField ref={passwordField} id="password" name="password" label="Senha" icon="lock" type={visible ? 'text' : 'password'} placeholder="Sua senha" autoComplete="current-password" maxLength={4096} value={password} disabled={busy} onChange={(event) => { setPassword(event.target.value); setFields(current => ({ ...current, password: undefined })); setError(''); }} error={fields.password} required trailing={<IconButton className="password-toggle" label={visible ? 'Ocultar senha' : 'Mostrar senha'} icon={visible ? 'eye-off' : 'eye'} aria-pressed={visible} onClick={() => setVisible(current => !current)} disabled={busy} />} />
                {error && <div className="form-message" role="alert">{error}</div>}
                <Button className="sign-in-button" type="submit" disabled={busy}>{busy ? <><span className="spinner" /> Entrando…</> : <>Entrar <Icon name="arrow" /></>}</Button>
              </form>
              <div className="access-help"><Button variant="text" onClick={() => { play('tap'); setHelpOpen(true); }}>Solicitar redefinição de senha <Icon name="arrow" /></Button></div>
            </div>}
        </section>
      </div>
    </main>}
    <AccessHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
  </div>;
}
