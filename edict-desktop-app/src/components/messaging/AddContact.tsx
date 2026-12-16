import {useEffect,useRef,useState} from 'react';
import {emptyClientFields} from '../../../shared/clients';
import {emptyLeadFields} from '../../../shared/leads';
import {nationalPhone,type MessagingPersonKind} from '../../../shared/messaging';
import type {UserProfile} from '../../../shared/profile';
import {ownOrigin,type ClientEditor} from '../clients/ClientFields';
import {ClientModal} from '../clients/ClientModal';
import type {LeadEditor} from '../commercial/LeadFields';
import {LeadModal} from '../commercial/LeadModal';

/**
 * Cadastro do dono de um número a partir da conversa, com o telefone já preenchido. As duas formas existem (cliente e
 * lead); a tela de Conversas abre a de cliente (decisão de 16/12/2026). Um lead criado aqui entra no canal online.
 */
export function AddContact({kind,phone,profile,onClose,onSaved}:{kind:MessagingPersonKind|null;phone:string|null;profile:UserProfile;
  onClose():void;onSaved(kind:MessagingPersonKind,id:string):void}){
  const [client,setClient]=useState<ClientEditor|null>(null);
  const [lead,setLead]=useState<LeadEditor|null>(null);
  const request=useRef(0);
  useEffect(()=>{
    const current=++request.current;
    const number=nationalPhone(phone)||null;
    setClient(kind==='client'?{id:null,fields:{...emptyClientFields(profile.unit.id),phone:number},refs:{unit_id:profile.unit}}:null);
    setLead(kind==='lead'?{id:null,fields:{...emptyLeadFields(profile.unit.id),phone:number},refs:{unit_id:profile.unit}}:null);
    if(!kind)return;
    // A origem ligada a quem cadastra, quando há exatamente uma, como nas páginas de Clientes e Comercial.
    void ownOrigin(profile.id).then(origin=>{
      if(!origin||current!==request.current)return;
      const withOrigin=<T extends {fields:{origin_id:string|null};refs:object}>(editor:T|null)=>editor&&!editor.fields.origin_id
        ?{...editor,fields:{...editor.fields,origin_id:origin.id},refs:{...editor.refs,origin_id:origin}}:editor;
      setClient(withOrigin);setLead(withOrigin);
    });
  },[kind,phone,profile]);
  return <>
    <ClientModal editor={client} onChange={setClient} onClose={onClose} onSaved={saved=>onSaved('client',saved.id)}/>
    <LeadModal editor={lead} channel="online" onChange={setLead} onClose={onClose} onSaved={saved=>onSaved('lead',saved.id)}/>
  </>;
}
