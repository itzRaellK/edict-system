import { useEffect, useState } from 'react';
import { IconButton } from '../design-system/primitives';
import { CubeMark } from './CubeMark';
import { ThemeSettings } from './ThemeSettings';
import { NotificationAction } from './WorkspaceActions';

export function WindowBar({ onMaximized, authenticated = false }: { onMaximized(value: boolean): void; authenticated?: boolean }) {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    let active = true;
    const update = ({ maximized: value }: { maximized: boolean }) => {
      if (active) { setMaximized(value); onMaximized(value); }
    };
    const unsubscribe = window.edict?.window.onStateChanged(update);
    void window.edict?.window.getState().then(update).catch(() => {});
    return () => { active = false; unsubscribe?.(); };
  }, [onMaximized]);
  const control = (action: 'minimize' | 'toggleMaximize' | 'close') => { void window.edict?.window[action]().catch(() => {}); };
  return <header className="window-bar">
    <div className="window-identity"><CubeMark /><span>Edict</span></div>
    <div className="window-actions">
      <div className="window-utilities">{authenticated && <NotificationAction size="sm" />}<ThemeSettings size="sm" /></div>
      {window.edict && <>
        <span className="window-divider" aria-hidden="true" /><div className="window-controls">
        <IconButton size="sm" label="Minimizar" icon="minimize" onClick={() => control('minimize')} />
        <IconButton size="sm" label={maximized ? 'Restaurar janela' : 'Maximizar'} icon={maximized ? 'restore' : 'maximize'} onClick={() => control('toggleMaximize')} />
        <IconButton size="sm" variant="danger-hover" className="window-close" label="Fechar Edict" icon="close" onClick={() => control('close')} /></div>
      </>}
    </div>
  </header>;
}
