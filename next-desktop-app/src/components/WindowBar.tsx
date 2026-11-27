import { useEffect, useState } from 'react';
import { IconButton } from '../design-system/primitives';
import { SoundSettings } from './SoundSettings';
import { ThemeSettings } from './ThemeSettings';

export function WindowBar({ onMaximized }: { onMaximized(value: boolean): void }) {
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
    <div className="window-identity"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 19V5l14 14V5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg><span>NEXT</span></div>
    <div className="window-actions">
      <SoundSettings />
      <ThemeSettings />
      <span className="window-divider" aria-hidden="true" />
      <IconButton label="Minimizar" icon="minimize" onClick={() => control('minimize')} />
      <IconButton label={maximized ? 'Restaurar janela' : 'Maximizar'} icon={maximized ? 'restore' : 'maximize'} onClick={() => control('toggleMaximize')} />
      <IconButton className="window-close" label="Fechar Next" icon="close" onClick={() => control('close')} />
    </div>
  </header>;
}
