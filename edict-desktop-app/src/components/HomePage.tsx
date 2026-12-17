import { useEffect, useRef, useState } from 'react';
import { firstName, type UserProfile } from '../../shared/profile';
import { WorkspacePage } from './WorkspacePage';
import { ViewSwitcher } from './ViewSwitcher';
import { SophiaWorkspace } from './sophia/SophiaWorkspace';
import { useExperience } from '../feedback/ExperienceProvider';

const homeViews = [{ id: 'sophia', label: 'Sophia' }, { id: 'overview', label: 'Visão geral' }] as const;

export function HomePage({ profile, homeRequest, visible }: { profile: UserProfile; homeRequest: number; visible: boolean }) {
  const [view, setView] = useState<'sophia' | 'overview'>('sophia');
  const main = useRef<HTMLElement>(null);
  const { play } = useExperience();
  useEffect(() => { if (visible) main.current?.focus({ preventScroll: true }); }, [visible]);
  useEffect(() => { if (homeRequest) { setView('sophia'); main.current?.focus({ preventScroll: true }); } }, [homeRequest]);
  const switcher = <ViewSwitcher className="home-view-switch" label="Visualização do Início" value={view}
    options={homeViews} separator="/" onSelect={next => { if (view !== next) { setView(next); play('tap'); } }} />;
  return <WorkspacePage layout="full" title="Início" hidden={!visible} ref={main} tabIndex={-1} className="home-workspace" id="page-home">
    <SophiaWorkspace profile={profile} visible={visible && view === 'sophia'}>{switcher}</SophiaWorkspace>
    <section className="home-overview" hidden={view !== 'overview'} aria-label="Visão geral"><div className="home-content">{switcher}<h1>Olá, <span>{firstName(profile.name)}</span>.</h1></div></section>
  </WorkspacePage>;
}
