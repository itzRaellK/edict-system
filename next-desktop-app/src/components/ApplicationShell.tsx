import { useState, type ReactNode } from 'react';
import { WindowBar } from './WindowBar';

/** One surface and one window bar for login, home and settings. */
export function ApplicationShell({authenticated,children}:{authenticated:boolean;children:ReactNode}) {
  const [maximized,setMaximized]=useState(false);
  return <div className={`desktop-shell ${maximized?'is-maximized':''}`}>
    <WindowBar authenticated={authenticated} onMaximized={setMaximized} />
    {children}
  </div>;
}
