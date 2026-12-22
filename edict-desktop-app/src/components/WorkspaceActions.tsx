import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, type ButtonSize } from '../design-system/primitives';
import type { IconName } from './Icon';
import { useNotifications } from './notifications/useNotifications';
import { NotificationItem } from './notifications/NotificationItem';

function PopoverAction({ label, icon, id, children, size='md', badge, onOpen }: {
  size?: ButtonSize;
  label: string;
  icon: IconName;
  id: string;
  children: ReactNode | ((close: () => void) => ReactNode);
  badge?: ReactNode;
  onOpen?(): void;
}) {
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
    <Button iconOnly size={size} label={label} icon={icon} aria-expanded={open} aria-controls={id} badge={badge} onClick={() => setOpen(current => { if (!current) onOpen?.(); return !current; })} />
    {open && <section className="workspace-popover" id={id} aria-label={label}>{typeof children === 'function' ? children(() => setOpen(false)) : children}</section>}
  </div>;
}

/** The bell: notices of the application (a pleading ready or failed), written by code; opening one goes to it. */
export function NotificationAction({size='md'}:{size?:ButtonSize}) {
  const {unread,items,load,open}=useNotifications();
  return <PopoverAction size={size} label={unread?`Notificações (${unread} não ${unread===1?'lida':'lidas'})`:'Notificações'} icon="bell" id="workspace-notifications"
    badge={unread>0?<span className="notification-count">{unread>99?'99+':unread}</span>:undefined} onOpen={()=>void load()}>
    {close=><><h2>Notificações</h2>
      {!items?.length?<p>{items?'Seus avisos aparecerão aqui.':'Carregando…'}</p>
        :<ul className="notification-list">{items.map(item=><li key={item.id}>
          <NotificationItem title={item.title} subject={item.subject} detail={item.detail} note={item.note} createdAt={item.created_at} read={!!item.read_at} tone={item.kind==='pleading_failed'?'danger':undefined}
            onOpen={()=>{void open(item);close();}}/></li>)}</ul>}</>}
  </PopoverAction>;
}
