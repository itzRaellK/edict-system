import { IconButton } from '../design-system/primitives';

export function Sidebar({ signingOut, onHome, onClients, onCases, onCommercial, onMessaging, onSignOut, onSettings, onAudit, onIntegrations, onProfile, page }: {
  page: 'home' | 'clients' | 'cases' | 'commercial' | 'messaging' | 'settings' | 'audit' | 'integrations' | 'profile'; onAudit(): void; onIntegrations(): void; onClients(): void; onCases(): void; onCommercial(): void; onMessaging(): void; onSettings(): void; onProfile(): void; signingOut: boolean; onHome(): void; onSignOut(): void;
}) {
  return <nav className="workspace-sidebar" aria-label="Navegação da aplicação">
    <div className="sidebar-primary">
      <IconButton className={page==='home'?'sidebar-selected':''} label="Início" icon="sparkle" aria-current={page==='home'?'page':undefined} onClick={onHome} />
      <IconButton className={page==='clients'?'sidebar-selected':''} label="Clientes" icon="people" aria-current={page==='clients'?'page':undefined} onClick={onClients} />
      <IconButton className={page==='cases'?'sidebar-selected':''} label="Processos" icon="scale" aria-current={page==='cases'?'page':undefined} onClick={onCases} />
      <IconButton className={page==='commercial'?'sidebar-selected':''} label="Comercial" icon="store" aria-current={page==='commercial'?'page':undefined} onClick={onCommercial} />
      <IconButton className={page==='messaging'?'sidebar-selected':''} label="Conversas" icon="message" aria-current={page==='messaging'?'page':undefined} onClick={onMessaging} />
    </div>
    <div className="sidebar-account">
      <IconButton className={page==='profile'?'sidebar-selected':''} label="Meu perfil" icon="profile" aria-current={page==='profile'?'page':undefined} onClick={onProfile} />
      <IconButton className={page==='audit'?'sidebar-selected':''} label="Auditoria" icon="activity" aria-current={page==='audit'?'page':undefined} onClick={onAudit} />
      <IconButton className={page==='integrations'?'sidebar-selected':''} label="Integrações" icon="plug" aria-current={page==='integrations'?'page':undefined} onClick={onIntegrations} />
      <IconButton className={page==='settings'?'sidebar-selected':''} label="Configurações" icon="settings" aria-current={page==='settings'?'page':undefined} onClick={onSettings} />
      <IconButton className="sidebar-sign-out" variant="danger" label="Sair da conta" icon="logout" disabled={signingOut} aria-busy={signingOut} onClick={onSignOut} />
    </div>
  </nav>;
}
