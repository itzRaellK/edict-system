import { useEffect, useRef } from 'react';
import type { UserProfile } from '../../shared/profile';

export function HomePage({ profile, error }: { profile: UserProfile; error?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return <main className="workspace-stage panel-view" role="tabpanel" id="page-home" aria-labelledby="tab-home">
    <div className="home-content">
      <h1 ref={heading} tabIndex={-1}>Olá, <span>{profile.name}</span>.</h1>
      {error && <div className="form-message" role="alert">{error}</div>}
    </div>
  </main>;
}
