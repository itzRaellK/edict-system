import { useEffect, useRef, useState } from 'react';
import { firstName, type UserProfile } from '../../shared/profile';
import { SophiaWorkspace } from './sophia/SophiaWorkspace';
import { useExperience } from '../feedback/ExperienceProvider';
import {toast} from './toast';

export function HomePage({ profile, error, homeRequest, visible }: { profile: UserProfile; error?: string; homeRequest: number; visible: boolean }) {
  const [view, setView] = useState<'sophia' | 'overview'>('sophia');
  const main = useRef<HTMLElement>(null);
  const { play } = useExperience();
  useEffect(() => { if (visible) main.current?.focus({ preventScroll: true }); }, [visible]);
  useEffect(() => { if (error) toast.error(error); }, [error]);
  useEffect(() => { if (homeRequest) { setView('sophia'); main.current?.focus({ preventScroll: true }); } }, [homeRequest]);
  const switcher = <div className="home-view-switch" role="group" aria-label="Visualização do Início">
    <button type="button" aria-pressed={view === 'sophia'} onClick={() => { if (view !== 'sophia') { setView('sophia'); play('tap'); } }}>Sophia</button>
    <span aria-hidden="true">/</span>
    <button type="button" aria-pressed={view === 'overview'} onClick={() => { if (view !== 'overview') { setView('overview'); play('tap'); } }}>Visão geral</button>
  </div>;
  return <main hidden={!visible} ref={main} tabIndex={-1} className="workspace-stage home-workspace" id="page-home" aria-label="Início">
    <SophiaWorkspace profile={profile} visible={visible && view === 'sophia'}>{switcher}</SophiaWorkspace>
    <section className="home-overview" hidden={view !== 'overview'} aria-label="Visão geral"><div className="home-content">{switcher}<h1>Olá, <span>{firstName(profile.name)}</span>.</h1></div></section>
  </main>;
}
