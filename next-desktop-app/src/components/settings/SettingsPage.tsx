import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { UserProfile } from '../../../shared/profile';
import './settings.css';

// Each settings page owns its queries and is imported only when selected.
const pages=[{id:'integrations',path:'#/configuracoes/integracoes',label:'Integrações',Page:lazy(()=>import('./IntegrationsPage'))}];
export function SettingsPage({profile}:{profile:UserProfile}) {
  const heading=useRef<HTMLHeadingElement>(null);
  const [path,setPath]=useState(()=>location.hash);
  useEffect(()=>{
    heading.current?.focus({preventScroll:true});
    const change=()=>setPath(location.hash);
    window.addEventListener('hashchange',change);
    return()=>window.removeEventListener('hashchange',change);
  },[]);
  const selected=pages.find(page=>page.path===path) ?? pages[0];
  const Page=selected.Page;
  return <main className="workspace-stage settings-page" aria-label="Configurações">
    <div className="settings-content"><h1 ref={heading} tabIndex={-1}>Configurações</h1>
      <nav className="settings-sections" aria-label="Abas de configurações">{pages.map(page=><a key={page.id} href={page.path} aria-current={page===selected?'page':undefined} id={`settings-${page.id}-tab`}>{page.label}</a>)}</nav>
      <section key={selected.id} aria-labelledby={`settings-${selected.id}-tab`}><Suspense fallback={<p className="settings-empty">Carregando página…</p>}><Page profile={profile} /></Suspense></section>
    </div>
  </main>;
}
