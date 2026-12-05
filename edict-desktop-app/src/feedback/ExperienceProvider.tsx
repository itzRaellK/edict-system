import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SoundFeedback, type Cue } from './sound';

function stored(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
function save(key: string, value: string) { try { localStorage.setItem(key, value); } catch {} }
interface Experience { animated: boolean; sound: boolean; toggleSound(): void; play(cue: Cue): void }
const Context = createContext<Experience | null>(null);

export function ExperienceProvider({ children }: { children: ReactNode }) {
  const [sound, setSound] = useState(() => stored('edict.sound') !== 'off');
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const engine = useRef<SoundFeedback | null>(null);
  const animated = !reduced;
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(query.matches);
    query.addEventListener('change', change);
    return () => { query.removeEventListener('change', change); engine.current?.destroy(); engine.current = null; };
  }, []);
  useLayoutEffect(() => { document.documentElement.dataset.motion = animated ? 'on' : 'off'; }, [animated]);
  const play = useCallback((cue: Cue) => {
    if (!sound) return;
    engine.current ??= new SoundFeedback();
    void engine.current.play(cue);
  }, [sound]);
  function toggleSound() {
    save('edict.sound', sound ? 'off' : 'on');
    if (sound) engine.current?.stop();
    else { engine.current ??= new SoundFeedback(); void engine.current.play('tap'); }
    setSound(!sound);
  }
  return <Context.Provider value={{ animated, sound, toggleSound, play }}>{children}</Context.Provider>;
}
export function useExperience() {
  const value = useContext(Context);
  if (!value) throw new Error('ExperienceProvider ausente.');
  return value;
}
