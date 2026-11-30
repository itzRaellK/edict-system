import { useEffect, useState } from 'react';
import { IconButton } from '../design-system/primitives';
import { CubeMark } from './CubeMark';
import { ThemeSettings } from './ThemeSettings';

export function WindowBar({ onMaximized, showTheme = true }: { onMaximized(value: boolean): void; showTheme?: boolean }) {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    let active = true;
    const update = ({ maximized: value }: { maximized: boolean }) => {
      if (active) { setMaximized(value); onMaximized(value); }
    };
    const unsubscribe = window.next?.window.onStateChanged(update);
    void window.next?.window.getState().then(update).catch(() => {});
    return () => { active = false; unsubscribe?.(); };
  }, [onMaximized]);
  const control = (action: 'minimize' | 'toggleMaximize' | 'close') => { void window.next?.window[action]().catch(() => {}); };
  return <header className="window-bar">
    <div className="window-identity"><CubeMark /><span>Next</span></div>
    <div className="window-actions">
      {showTheme && <ThemeSettings />}
      {window.next && <>
        {showTheme && <span className="window-divider" aria-hidden="true" />}
        <IconButton label="Minimizar" icon="minimize" onClick={() => control('minimize')} />
        <IconButton label={maximized ? 'Restaurar janela' : 'Maximizar'} icon={maximized ? 'restore' : 'maximize'} onClick={() => control('toggleMaximize')} />
        <IconButton className="window-close" label="Fechar Next" icon="close" onClick={() => control('close')} />
      </>}
    </div>
  </header>;
}
