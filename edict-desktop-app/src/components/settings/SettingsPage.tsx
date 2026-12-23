import { lazy, Suspense, useEffect, useState } from 'react';
import {usersTableColumns,integrationsTableColumns,catalogTableColumns,rolesTableColumns,documentTypesTableColumns} from './table-layouts';
import {originsTableColumns} from '../clients/table-layouts';
import {PageSkeleton} from '../data/DataSkeleton';
import type {CatalogKey} from '../../../shared/catalogs';
import type { UserProfile } from '../../../shared/profile';
import {WorkspacePage} from '../WorkspacePage';
import './settings.css';

// Each settings page owns its queries and is imported only when selected.
const catalogPage=(catalog:CatalogKey)=>lazy(async()=>{const {default:Page}=await import('./CatalogPage');return {default:(_:{profile:UserProfile})=><Page catalog={catalog}/>};});
const pages=[
 {id:'users',path:'#/configuracoes/usuarios',label:'Usuários',Page:lazy(()=>import('./UsersPage')),columns:usersTableColumns},
 {id:'sectors',path:'#/configuracoes/setores',label:'Setores',Page:catalogPage('sectors'),columns:catalogTableColumns},
 {id:'units',path:'#/configuracoes/unidades',label:'Unidades',Page:catalogPage('units'),columns:catalogTableColumns},
 {id:'job_positions',path:'#/configuracoes/cargos',label:'Cargos',Page:catalogPage('job_positions'),columns:catalogTableColumns},
 {id:'contract_types',path:'#/configuracoes/tipos-de-contratos',label:'Tipos de contratos',Page:catalogPage('contract_types'),columns:catalogTableColumns},
 {id:'roles',path:'#/configuracoes/papeis',label:'Papéis',Page:catalogPage('roles'),columns:rolesTableColumns},
 {id:'origins',path:'#/configuracoes/origens',label:'Origens',Page:lazy(()=>import('../clients/OriginsList')),columns:originsTableColumns},
 {id:'document_types',path:'#/configuracoes/tipos-de-documento',label:'Tipos de documento',Page:lazy(()=>import('./DocumentTypesPage')),columns:documentTypesTableColumns},
 {id:'secrets',path:'#/configuracoes/secrets',label:'Secrets',Page:lazy(()=>import('./IntegrationsPage')),columns:integrationsTableColumns},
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
  const activeId=`settings-${selected.id}-tab`;
  return <WorkspacePage title="Configurações" body={{key:selected.id,'aria-labelledby':activeId}}
    tabs={{label:'Abas de configurações',activeId,
   items:pages.map(page=>({id:`settings-${page.id}-tab`,href:page.path,label:page.label}))}}>
    <Suspense fallback={<PageSkeleton label={`Carregando ${selected.label}`} columns={selected.columns}/>}><Page profile={profile} /></Suspense>
  </WorkspacePage>;
}
