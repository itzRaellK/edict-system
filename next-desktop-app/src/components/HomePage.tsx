import { useEffect, useRef, useState } from 'react';
import { firstName, type UserProfile } from '../../shared/profile';
import { NavWorkspace } from './nav/NavWorkspace';
import { useExperience } from '../feedback/ExperienceProvider';

export function HomePage({ profile, error, homeRequest, visible }: { profile: UserProfile; error?: string; homeRequest: number; visible: boolean }) {
  const [view, setView] = useState<'nav' | 'overview'>('nav');
  const main = useRef<HTMLElement>(null);
  const { play } = useExperience();
  useEffect(() => { if (visible) main.current?.focus({ preventScroll: true }); }, [visible]);
  useEffect(() => { if (homeRequest) { setView('nav'); main.current?.focus({ preventScroll: true }); } }, [homeRequest]);
  const switcher = <div className="home-view-switch" role="group" aria-label="Visualização do Início">
    <button type="button" aria-pressed={view === 'nav'} onClick={() => { if (view !== 'nav') { setView('nav'); play('tap'); } }}>Nav</button>
    <span aria-hidden="true">/</span>
    <button type="button" aria-pressed={view === 'overview'} onClick={() => { if (view !== 'overview') { setView('overview'); play('tap'); } }}>Visão geral</button>
  </div>;
  return <main hidden={!visible} ref={main} tabIndex={-1} className="workspace-stage home-workspace" id="page-home" aria-label="Início">
    {error && <div className="home-error form-message" role="alert">{error}</div>}
    <NavWorkspace profile={profile} visible={visible && view === 'nav'}>{switcher}</NavWorkspace>
    <section className="home-overview" hidden={view !== 'overview'} aria-label="Visão geral"><div className="home-content">{switcher}<h1>Olá, <span>{firstName(profile.name)}</span>.</h1></div></section>
  </main>;
}
