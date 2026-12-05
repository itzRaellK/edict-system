import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { UserProfile } from '../../shared/profile';
import { IconButton, type IconButtonSize } from '../design-system/primitives';
import type { IconName } from './Icon';

function PopoverAction({ label, icon, id, children, size='md' }: { size?:IconButtonSize; label: string; icon: IconName; id: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); container.current?.querySelector<HTMLButtonElement>('button')?.focus(); }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <div className="workspace-action" ref={container} onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false); }}>
    <IconButton size={size} label={label} icon={icon} aria-expanded={open} aria-controls={id} onClick={() => setOpen(current => !current)} />
    {open && <section className="workspace-popover" id={id} aria-label={label}>{children}</section>}
  </div>;
}

export function NotificationAction({size='md'}:{size?:IconButtonSize}) {
  return <PopoverAction size={size} label="Notificações" icon="bell" id="workspace-notifications"><h2>Notificações</h2><p>Seus avisos aparecerão aqui.</p></PopoverAction>;
}
export function ProfileAction({ profile }: { profile: UserProfile }) {
  return <PopoverAction label="Meu perfil" icon="profile" id="workspace-profile"><h2>{profile.name}</h2><p>{profile.sector.name} · {profile.unit.name}</p><p>{profile.role.name}</p></PopoverAction>;
}
