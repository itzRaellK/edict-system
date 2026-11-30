import { useEffect, useRef, useState } from 'react';
import type { UserProfile } from '../../shared/profile';
import { NavWorkspace } from './nav/NavWorkspace';
import { useExperience } from '../feedback/ExperienceProvider';

export function HomePage({ profile, error }: { profile: UserProfile; error?: string }) {
  const [view, setView] = useState<'nav' | 'overview'>('nav');
  const main = useRef<HTMLElement>(null);
  const { play } = useExperience();
  useEffect(() => { main.current?.focus({ preventScroll: true }); }, []);
  const switcher = <div className="home-view-switch" role="group" aria-label="Visualização do Início">
    <button type="button" aria-pressed={view === 'nav'} onClick={() => { if (view !== 'nav') { setView('nav'); play('tap'); } }}>Nav</button>
    <span aria-hidden="true">/</span>
    <button type="button" aria-pressed={view === 'overview'} onClick={() => { if (view !== 'overview') { setView('overview'); play('tap'); } }}>Visão geral</button>
  </div>;
  return <main ref={main} tabIndex={-1} className="workspace-stage home-workspace" role="tabpanel" id="page-home" aria-labelledby="tab-home">
    {error && <div className="home-error form-message" role="alert">{error}</div>}
    <NavWorkspace profile={profile} visible={view === 'nav'}>{switcher}</NavWorkspace>
    <section className="home-overview" hidden={view !== 'overview'} aria-label="Visão geral"><div className="home-content">{switcher}<h1>Olá, <span>{profile.name}</span>.</h1></div></section>
  </main>;
}
