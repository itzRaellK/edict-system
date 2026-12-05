import { lazy, Suspense, useEffect, useState } from 'react';
import {usersTableColumns,integrationsTableColumns,catalogTableColumns,rolesTableColumns} from './table-layouts';
import {originsTableColumns} from '../clients/table-layouts';
import {PageSkeleton} from '../data/DataSkeleton';
import type {CatalogKey} from '../../../shared/catalogs';
import type { UserProfile } from '../../../shared/profile';
import {WorkspacePage} from '../WorkspacePage';
import './settings.css';

// Each settings page owns its queries and is imported only when selected.
const catalogPage=(catalog:CatalogKey)=>lazy(async()=>{const {default:Page}=await import('./CatalogPage');return {default:({profile}:{profile:UserProfile})=><Page profile={profile} catalog={catalog}/>};});
const pages=[
 {id:'users',path:'#/configuracoes/usuarios',label:'Usuários',Page:lazy(()=>import('./UsersPage')),columns:usersTableColumns},
 {id:'sectors',path:'#/configuracoes/setores',label:'Setores',Page:catalogPage('sectors'),columns:catalogTableColumns},
 {id:'units',path:'#/configuracoes/unidades',label:'Unidades',Page:catalogPage('units'),columns:catalogTableColumns},
 {id:'job_positions',path:'#/configuracoes/cargos',label:'Cargos',Page:catalogPage('job_positions'),columns:catalogTableColumns},
 {id:'contract_types',path:'#/configuracoes/tipos-de-contratos',label:'Tipos de contratos',Page:catalogPage('contract_types'),columns:catalogTableColumns},
 {id:'roles',path:'#/configuracoes/papeis',label:'Papéis',Page:catalogPage('roles'),columns:rolesTableColumns},
 {id:'origins',path:'#/configuracoes/origens',label:'Origens',Page:lazy(()=>import('../clients/OriginsList')),columns:originsTableColumns},
 {id:'integrations',path:'#/configuracoes/integracoes',label:'Integrações',Page:lazy(()=>import('./IntegrationsPage')),columns:integrationsTableColumns},
];
export function SettingsPage({profile}:{profile:UserProfile}) {
  const [path,setPath]=useState(()=>location.hash);
  useEffect(()=>{
    const change=()=>setPath(location.hash);
    window.addEventListener('hashchange',change);
    return()=>window.removeEventListener('hashchange',change);
  },[]);
  const selected=pages.find(page=>page.path===path) ?? pages[0];
  const Page=selected.Page;
  return <WorkspacePage title="Configurações" navigation={<nav className="settings-sections" aria-label="Abas de configurações">{pages.map(page=><a key={page.id} href={page.path} aria-current={page===selected?'page':undefined} id={`settings-${page.id}-tab`}>{page.label}</a>)}</nav>}>
    <section className="settings-section-content" key={selected.id} aria-labelledby={`settings-${selected.id}-tab`}><Suspense fallback={<PageSkeleton label={`Carregando ${selected.label}`} columns={selected.columns}/>}><Page profile={profile} /></Suspense></section>
  </WorkspacePage>;
}
