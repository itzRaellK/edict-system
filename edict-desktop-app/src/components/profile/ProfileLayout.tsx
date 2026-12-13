import type { ReactNode } from 'react';
import { Skeleton, SkeletonGroup } from '../Skeleton';
import { WorkspacePage } from '../WorkspacePage';
import '../data/data.css';
import './profile.css';

const profileTabs = [
  { id: 'data', path: '#/perfil', label: 'Meus dados' },
  { id: 'privacy', path: '#/perfil/privacidade', label: 'Privacidade e LGPD' },
] as const;
type ProfileTab = typeof profileTabs[number]['id'];

export function profileTab(): ProfileTab {
  return profileTabs.find(item => item.path === location.hash)?.id ?? 'data';
}

export function ProfileLayout({ tab, actions, children }: { tab: ProfileTab; actions?: ReactNode; children: ReactNode }) {
  return <WorkspacePage key={tab} title="Meu perfil"
    navigation={<nav className="settings-sections" aria-label="Abas de Meu perfil">
      {profileTabs.map(item => <a key={item.id} id={`profile-${item.id}-tab`} href={item.path}
        aria-current={item.id === tab ? 'page' : undefined}>{item.label}</a>)}
    </nav>}>
    <section className="settings-section-content text-body" aria-labelledby={`profile-${tab}-tab`}>
      <div className="data-toolbar relative z-4 flex items-center justify-end gap-1.5">{actions}</div>
      <div className="profile-content">{children}</div>
    </section>
  </WorkspacePage>;
}

function LoadingFields({ title, count, wideFields }: { title: string; count: number; wideFields: number[] }) {
  return <fieldset className="user-field-group" aria-hidden="true">
    <legend>{title}</legend>
    <div className="profile-section-fields">
      {Array.from({ length: count }, (_, index) => <div className={wideFields.includes(index) ? 'profile-field profile-field-wide' : 'profile-field'} key={index}>
        <Skeleton width={68} />
        <Skeleton variant="field" />
      </div>)}
    </div>
  </fieldset>;
}

export function ProfileSkeleton() {
  return <SkeletonGroup label="Carregando dados do perfil">
    <div className="profile-form"><LoadingFields title="Dados pessoais" count={7} wideFields={[0]} /><LoadingFields title="Endereço" count={6} wideFields={[2, 5]} /></div>
    <fieldset className="user-field-group profile-professional" aria-hidden="true">
      <legend>Vínculo profissional</legend>
      <div className="profile-work-details">
        {Array.from({ length: 6 }, (_, index) => <div className="profile-field" key={index}>
          <Skeleton width={70} /><Skeleton variant="field" />
        </div>)}
      </div>
    </fieldset>
  </SkeletonGroup>;
}

export function ProfilePageSkeleton() {
  const tab = profileTab();
  return <ProfileLayout tab={tab} actions={tab === 'data' && <Skeleton variant="circle" className="skeleton-toolbar-action" />}>
    {tab === 'data' ? <ProfileSkeleton /> : <SkeletonGroup label="Carregando aviso de privacidade" className="profile-privacy">
      <Skeleton width="75%" /><Skeleton width="90%" /><Skeleton width="60%" />
    </SkeletonGroup>}
  </ProfileLayout>;
}
