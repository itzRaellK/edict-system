import {Button} from '../design-system/primitives';
import { useEffect, useRef, useState } from 'react';
import { firstName, type UserProfile } from '../../shared/profile';
import { SophiaWorkspace } from './sophia/SophiaWorkspace';
import { useExperience } from '../feedback/ExperienceProvider';

export function HomePage({ profile, homeRequest, visible }: { profile: UserProfile; homeRequest: number; visible: boolean }) {
  const [view, setView] = useState<'sophia' | 'overview'>('sophia');
  const main = useRef<HTMLElement>(null);
  const { play } = useExperience();
  useEffect(() => { if (visible) main.current?.focus({ preventScroll: true }); }, [visible]);
  useEffect(() => { if (homeRequest) { setView('sophia'); main.current?.focus({ preventScroll: true }); } }, [homeRequest]);
  const switcher = <div className="home-view-switch" role="group" aria-label="Visualização do Início">
    <Button variant="bare" type="button" aria-pressed={view === 'sophia'} onClick={() => { if (view !== 'sophia') { setView('sophia'); play('tap'); } }}>Sophia</Button>
    <span aria-hidden="true">/</span>
    <Button variant="bare" type="button" aria-pressed={view === 'overview'} onClick={() => { if (view !== 'overview') { setView('overview'); play('tap'); } }}>Visão geral</Button>
  </div>;
  return <main hidden={!visible} ref={main} tabIndex={-1} className="workspace-stage home-workspace" id="page-home" aria-label="Início">
    <SophiaWorkspace profile={profile} visible={visible && view === 'sophia'}>{switcher}</SophiaWorkspace>
    <section className="home-overview" hidden={view !== 'overview'} aria-label="Visão geral"><div className="home-content">{switcher}<h1>Olá, <span>{firstName(profile.name)}</span>.</h1></div></section>
  </main>;
}
