import { type UserProfile } from '../../shared/profile';
import { IconButton } from '../design-system/primitives';
import { ProfileAction } from './WorkspaceActions';

export function Sidebar({ profile, signingOut, onHome, onClients, onCases, onCommercial, onSignOut, onSettings, onAudit, onIntegrations, page }: {
  page: 'home' | 'clients' | 'cases' | 'commercial' | 'settings' | 'audit' | 'integrations'; onAudit(): void; onIntegrations(): void; onClients(): void; onCases(): void; onCommercial(): void; onSettings(): void; profile: UserProfile; signingOut: boolean; onHome(): void; onSignOut(): void;
}) {
  return <nav className="workspace-sidebar" aria-label="Navegação da aplicação">
    <div className="sidebar-primary">
      <IconButton className={page==='home'?'sidebar-selected':''} label="Início" icon="sparkle" aria-current={page==='home'?'page':undefined} onClick={onHome} />
      <IconButton className={page==='clients'?'sidebar-selected':''} label="Clientes" icon="people" aria-current={page==='clients'?'page':undefined} onClick={onClients} />
      <IconButton className={page==='cases'?'sidebar-selected':''} label="Processos" icon="scale" aria-current={page==='cases'?'page':undefined} onClick={onCases} />
      <IconButton className={page==='commercial'?'sidebar-selected':''} label="Comercial" icon="store" aria-current={page==='commercial'?'page':undefined} onClick={onCommercial} />
    </div>
    <div className="sidebar-account"><ProfileAction profile={profile} />
      <IconButton className={page==='audit'?'sidebar-selected':''} label="Auditoria" icon="activity" aria-current={page==='audit'?'page':undefined} onClick={onAudit} />
      <IconButton className={page==='integrations'?'sidebar-selected':''} label="Integrações" icon="plug" aria-current={page==='integrations'?'page':undefined} onClick={onIntegrations} />
      <IconButton className={page==='settings'?'sidebar-selected':''} label="Configurações" icon="settings" aria-current={page==='settings'?'page':undefined} onClick={onSettings} />
      <IconButton className="sidebar-sign-out" variant="danger" label="Sair da conta" icon="logout" disabled={signingOut} aria-busy={signingOut} onClick={onSignOut} />
    </div>
  </nav>;
}
