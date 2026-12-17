import type {BeginRowUpdate} from '../data/useRowUpdates';
import {useEffect,useRef,useState} from 'react';
import {clientFields,type Client} from '../../../shared/clients';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {toast} from '../toast';
import {ClientFields,ClientFormSkeleton,clientMessages,type ClientEditor} from './ClientFields';

/**
 * Cadastro, edição e conversão de lead em cliente, sobre o Modal universal. Usado por Clientes, Comercial (converter) e
 * Conversas (adicionar contato). Avisos de validação e de falha vão ao toaster.
 */
export function ClientModal({editor,loading=false,onChange,onClose,onSaved,beginRowUpdate}:{editor:ClientEditor|null;loading?:boolean;
  onChange(editor:ClientEditor):void;onClose():void;onSaved(client:Client):void;beginRowUpdate?:BeginRowUpdate}){
  const [busy,setBusy]=useState(false);
  const alive=useRef(false),{play}=useExperience();
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const fail=(message:string)=>{toast.error(message);play('error');};
  async function save(){
    if(!editor||busy)return;
    if(!clientFields(editor.fields)){fail(clientMessages.validation);return;}
    const finishUpdate=beginRowUpdate?.(editor.id??editor.fields.lead_id);
    setBusy(true);play('submit');
    try{
      const result=await window.edict?.clients.save({id:editor.id,fields:editor.fields});
      if(!alive.current)return;
      if(result?.ok){onSaved(result.data);play('success');}else fail(clientMessages[result?.code??'unavailable']);
    }catch{if(alive.current)fail(clientMessages.unavailable);}
    finally{finishUpdate?.();if(alive.current)setBusy(false);}
  }
  return <Modal open={!!editor||loading} loading={loading} skeleton={<ClientFormSkeleton/>} title={editor?.fields.lead_id?'Converter lead em cliente':'Cliente'}
    formLabel={editor?.id?'Editar cliente':'Novo cliente'} formClassName="modal-form user-form" size="user" busy={busy} onSubmit={()=>void save()} onClose={onClose}>
    {editor&&<ClientFields editor={editor} busy={busy} onChange={onChange}/>}
  </Modal>;
}
