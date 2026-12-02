import { useEffect, useRef, useState, type Dispatch, type FormEvent } from 'react';
import type { NavAction, NavConversation, NavSession } from '../../../shared/nav-workspace';
import { Icon } from '../Icon';
import {Tooltip} from '../Tooltip';
import { IconButton } from '../../design-system/primitives';

export function NavConversationList({ session, dispatch, onNewConversation, onClose, modal, onSelectConversation, active }: {
  active: boolean; onSelectConversation(): void; modal: boolean; session: NavSession; dispatch: Dispatch<NavAction>; onNewConversation(): void; onClose(): void;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { if (modal && active) panel.current?.querySelector<HTMLButtonElement>('button')?.focus(); }, [modal, active]);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [name, setName] = useState('');
  const [folderError, setFolderError] = useState('');
  const [menu, setMenu] = useState<string | null>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const chats = session.conversations.filter(chat => chat.status === 'active');
  function closeFolderForm() { setCreatingFolder(false); setName(''); setFolderError(''); createButton.current?.focus(); }
  function createFolder(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (session.folders.some(folder => folder.name.toLocaleLowerCase('pt-BR') === trimmed.toLocaleLowerCase('pt-BR'))) {
      setFolderError('Já existe uma pasta com esse nome.'); return;
    }
    dispatch({ type: 'create-folder', id: crypto.randomUUID(), name: trimmed }); closeFolderForm();
  }
  function conversation(chat: NavConversation) {
    return <li key={chat.id} className={`nav-conversation-item ${chat.id === session.activeId ? 'is-selected' : ''}`}>
      <div className="nav-conversation-row">
        <Tooltip content={chat.title}><button className="nav-conversation-link" type="button" aria-current={chat.id === session.activeId ? 'true' : undefined} onClick={() => { dispatch({ type: 'activate', id: chat.id }); setMenu(null); onSelectConversation(); }}><span>{chat.title}</span></button></Tooltip>
        <IconButton size="xs" className="nav-row-menu" label={`Opções de ${chat.title}`} icon="more" aria-expanded={menu === chat.id} aria-controls={`chat-options-${chat.id}`} onClick={() => setMenu(current => current === chat.id ? null : chat.id)} />
      </div>
      {menu === chat.id && <div id={`chat-options-${chat.id}`} className="nav-chat-options" onKeyDown={event => { if (event.key === 'Escape') { setMenu(null); (event.currentTarget.previousElementSibling?.querySelector('.nav-row-menu') as HTMLButtonElement)?.focus(); } }}>
        <label>Pasta<select aria-label={`Pasta de ${chat.title}`} value={chat.folderId ?? ''} onChange={event => { dispatch({ type: 'move', id: chat.id, folderId: event.target.value || null }); setMenu(null); }}><option value="">Sem pasta</option>{session.folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label>
        <button type="button" className="nav-delete" onClick={() => { dispatch({ type: 'inactivate', id: chat.id, fallbackId: crypto.randomUUID() }); setMenu(null); }}><Icon name="trash" />Excluir conversa</button>
      </div>}
    </li>;
  }
  return <aside ref={panel} className="nav-conversations" role={modal && active ? 'dialog' : undefined} aria-modal={(modal && active) || undefined} aria-label="Conversas com o Nav" onKeyDown={event => {
    if (event.key === 'Escape' && !creatingFolder && !menu) { event.stopPropagation(); onClose(); }
    if (modal && event.key === 'Tab') {
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input, select')).filter(element => element.getClientRects().length > 0);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  }}>
    <div className="nav-list-heading"><h2>Conversas</h2><IconButton size="xs" label="Recolher conversas" icon="panel-close" onClick={onClose} /></div>
    <button type="button" className="nav-text-action nav-new-conversation" aria-label="Criar nova conversa" onClick={onNewConversation}><Icon name="plus" />Nova conversa</button>
    <div className="nav-list-scroll">
      <div className="nav-folder-heading"><h3>Pastas</h3><IconButton ref={createButton} size="xs" label="Criar pasta" icon="folder-plus" aria-expanded={creatingFolder} onClick={() => {setCreatingFolder(current=>!current);setFolderError('');}} /></div>
      {creatingFolder && <form className="nav-folder-form" onSubmit={createFolder} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); closeFolderForm(); } }}>
        <input autoFocus aria-label="Nome da pasta" maxLength={60} value={name} onChange={event => { setName(event.target.value); setFolderError(''); }} placeholder="Nome da pasta" aria-invalid={!!folderError} aria-describedby={folderError ? 'nav-folder-error' : undefined} />
        <IconButton size="xs" label="Salvar pasta" icon="check" disabled={!name.trim()} onClick={createFolder} />
        <IconButton size="xs" label="Cancelar criação da pasta" icon="close" onClick={closeFolderForm} />
        {folderError && <p id="nav-folder-error" className="nav-inline-error" role="alert">{folderError}</p>}
      </form>}
      {!session.folders.length && !creatingFolder && <p className="nav-list-empty">Organize suas conversas em pastas.</p>}
      {session.folders.map(folder => <section className="nav-folder" key={folder.id}>
        <button type="button" className="nav-folder-toggle" aria-expanded={!folder.collapsed} aria-controls={`folder-${folder.id}`} onClick={() => dispatch({ type: 'toggle-folder', id: folder.id })}><Icon name={folder.collapsed ? 'chevron-right' : 'chevron-down'} /><Icon name="folder" /><span>{folder.name}</span></button>
        <ul id={`folder-${folder.id}`} hidden={folder.collapsed}>{chats.filter(chat => chat.folderId === folder.id).map(conversation)}</ul>
      </section>)}
      <h3 className="nav-recent-heading">Conversas recentes</h3>
      <ul>{chats.filter(chat => !chat.folderId).map(conversation)}</ul>
    </div>
  </aside>;
}
