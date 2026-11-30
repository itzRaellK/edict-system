import { useEffect, useRef, useState } from 'react';
import type { UserProfile } from '../../shared/profile';
import { IconButton } from '../design-system/primitives';
import { ThemeSettings } from './ThemeSettings';

export function WorkspaceActions({ profile }: { profile: UserProfile }) {
  const [open, setOpen] = useState<'profile' | 'notifications' | null>(null);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) setOpen(null); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  return <div className="workspace-actions" ref={container} onKeyDown={event => {
    if (event.key === 'Escape' && open) { container.current?.querySelector<HTMLButtonElement>(`[data-panel="${open}"]`)?.focus(); setOpen(null); }
  }}>
    <IconButton label="Notificações" icon="bell" data-panel="notifications" aria-expanded={open === 'notifications'} aria-controls="workspace-notifications" onClick={() => setOpen(current => current === 'notifications' ? null : 'notifications')} />
    <ThemeSettings />
    <IconButton label="Meu perfil" icon="profile" data-panel="profile" aria-expanded={open === 'profile'} aria-controls="workspace-profile" onClick={() => setOpen(current => current === 'profile' ? null : 'profile')} />
    {open === 'notifications' && <section className="workspace-popover" id="workspace-notifications" aria-label="Notificações"><h2>Notificações</h2><p>Seus avisos aparecerão aqui.</p></section>}
    {open === 'profile' && <section className="workspace-popover" id="workspace-profile" aria-label="Meu perfil"><h2>{profile.name}</h2><p>{profile.sector.name} · {profile.unit.name}</p><p>{profile.role.name}</p></section>}
  </div>;
}
