import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import type { UserProfile } from '../../../shared/profile';
import { createNavSession, navReducer, type NavMessage } from '../../../shared/nav-workspace';
import { NeuralField } from '../NeuralField';
import { IconButton } from '../../design-system/primitives';
import { NavComposer } from './NavComposer';
import { NavConversationList } from './NavConversationList';
import { useExperience } from '../../feedback/ExperienceProvider';
import './nav.css';

export function NavMessages({ messages }: { messages: readonly NavMessage[] }) {
  return <div className="nav-message-list">{messages.map(message => <article key={message.id} className={`nav-message nav-message-${message.role}`}>
    <h3>{message.role === 'user' ? 'Você' : 'Nav'}</h3><div className="nav-message-text">{message.text}</div>
  </article>)}</div>;
}

export function NavWorkspace({ profile, visible, children }: { profile: UserProfile; visible: boolean; children: ReactNode }) {
  const [session, dispatch] = useReducer(navReducer, undefined, () => createNavSession(crypto.randomUUID()));
  const [narrow, setNarrow] = useState(() => !matchMedia('(min-width: 900px)').matches);
  const [panelOpen, setPanelOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const { play } = useExperience();
  const history = useRef<HTMLDivElement>(null);
  const panelTrigger = useRef<HTMLButtonElement>(null);
  const active = session.conversations.find(chat => chat.id === session.activeId)!;
  useEffect(() => {
    const query = matchMedia('(min-width: 900px)');
    const update = () => { setNarrow(!query.matches); if (!query.matches) setPanelOpen(false); };
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  // The component stays mounted across Home views, retaining its draft and scroll position.
  useEffect(() => {
    if (visible) history.current?.scrollTo({ top: history.current.scrollHeight });
  }, [active.id, active.messages.length]);
  const closePanel = () => { setPanelOpen(false); requestAnimationFrame(() => panelTrigger.current?.focus()); };
  const newConversation = () => { dispatch({ type: 'create-conversation', id: crypto.randomUUID() }); if (narrow) setPanelOpen(false); setFocusRequest(current => current + 1); play('tap'); };
  const send = () => { if (active.draft.trim()) { dispatch({ type: 'send', messageId: crypto.randomUUID() }); play('submit'); } };
  return <section className={`nav-workspace ${panelOpen ? 'has-conversations' : ''}`} hidden={!visible} aria-label="Nav">
    <div className="nav-atmosphere" aria-hidden="true"><div className="nav-background-cube"><NeuralField state="idle" /><div className="nav-black-veil" /></div></div>
    <div className="nav-main" inert={narrow && panelOpen}>
      <header className="nav-heading"><div className="nav-identity"><h1>Nav</h1><span className="nav-connection">Não conectado</span></div><div className="nav-view-actions">{children}<IconButton ref={panelTrigger} label={panelOpen?'Recolher painel de conversas':'Mostrar conversas'} icon="panel-open" aria-expanded={panelOpen} aria-controls="nav-conversations-panel" onClick={()=>setPanelOpen(current=>!current)} /></div></header>
      <div className="nav-conversation-body" ref={history} role="region" aria-label="Histórico da conversa" tabIndex={0}>
        {active.messages.length ? <NavMessages messages={active.messages} /> : <div className="nav-empty"><h2>Olá, {profile.name}.</h2><p>Por onde começamos?</p></div>}
      </div>
      <div className="nav-writing-area"><NavComposer value={active.draft} onChange={text => dispatch({ type: 'draft', text })} onSend={send} focusRequest={focusRequest} />
        {active.messages.length > 0 && <p className="nav-session-notice" role="status">O Nav ainda não está conectado. Esta conversa fica disponível apenas nesta sessão.</p>}
      </div>
    </div>
    <div id="nav-conversations-panel" className={`nav-conversations-panel ${panelOpen ? 'is-open' : ''}`} aria-hidden={!panelOpen} inert={!panelOpen}>
      <NavConversationList active={panelOpen && visible} modal={narrow} onSelectConversation={() => { if (narrow) closePanel(); }} session={session} dispatch={dispatch} onNewConversation={newConversation} onClose={closePanel} />
    </div>
  </section>;
}
