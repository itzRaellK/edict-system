import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { Theme } from '../../shared/window';
import { paintTheme, type ThemeTransition } from './theme-transition';

const storageKey = 'edict.theme';
export const themeOrder: Theme[] = ['dark-gray', 'dark-blue', 'light'];
const ThemeContext = createContext<{ theme: Theme; cycleTheme(): void; transitioning: boolean } | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, updateTheme] = useState<Theme>(() => {
    try { const value = localStorage.getItem(storageKey); return value === 'light' || value === 'dark-blue' ? value : 'dark-gray'; }
    catch { return 'dark-gray'; }
  });
  const selected = useRef(theme);
  const generation = useRef(0);
  const transition = useRef<ThemeTransition | null>(null);
  const [transitioning, setTransitioning] = useState(false);
  useEffect(() => () => { transition.current?.cancel(); }, []);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    void window.edict?.window.setTheme(theme).catch(() => {});
  }, [theme]);
  function cycleTheme() {
    const next = themeOrder[(themeOrder.indexOf(selected.current) + 1) % themeOrder.length];
    selected.current = next;
    const request = ++generation.current;
    transition.current?.cancel();
    const commit = () => {
      if (request !== generation.current) return;
      try { localStorage.setItem(storageKey, next); } catch { /* Keep the preference for this session. */ }
      flushSync(() => updateTheme(next));
    };
    if (document.documentElement.dataset.motion === 'off' || !document.startViewTransition) {
      commit(); setTransitioning(false); return;
    }
    const current = paintTheme(commit);
    transition.current = current; setTransitioning(true);
    void current.finished.finally(() => { if (transition.current === current) { transition.current = null; setTransitioning(false); } });
  }
  return <ThemeContext.Provider value={{ theme, cycleTheme, transitioning }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('ThemeProvider ausente.');
  return value;
}
