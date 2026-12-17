import type {BeginRowUpdate} from '../data/useRowUpdates';
import {useEffect,useRef,useState} from 'react';
import {leadFields,type Lead} from '../../../shared/leads';
import type {CommercialChannel} from '../../../shared/profile';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {toast} from '../toast';
import {LeadFields,LeadFormSkeleton,leadMessages,type LeadEditor} from './LeadFields';

/**
 * Cadastro e edição de lead sobre o Modal universal, usado pelo Comercial e por outras telas (como o "Adicionar contato"
 * das Conversas). O canal (externo ou online) vem de quem abre. Avisos vão ao toaster.
 */
export function LeadModal({editor,loading=false,channel,onChange,onClose,onSaved,beginRowUpdate}:{editor:LeadEditor|null;loading?:boolean;channel:CommercialChannel;
  onChange(editor:LeadEditor):void;onClose():void;onSaved(lead:Lead):void;beginRowUpdate?:BeginRowUpdate}){
  const [busy,setBusy]=useState(false);
  const alive=useRef(false),{play}=useExperience();
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const fail=(message:string)=>{toast.error(message);play('error');};
  async function save(){
    if(!editor||busy)return;
    if(!leadFields(editor.fields)){fail(leadMessages.validation);return;}
    const finishUpdate=beginRowUpdate?.(editor.id);
    setBusy(true);play('submit');
    try{
      const result=await window.edict?.leads.save({id:editor.id,channel,fields:editor.fields});
      if(!alive.current)return;
      if(result?.ok){onSaved(result.data);play('success');}else fail(leadMessages[result?.code??'unavailable']);
    }catch{if(alive.current)fail(leadMessages.unavailable);}
    finally{finishUpdate?.();if(alive.current)setBusy(false);}
  }
  return <Modal open={!!editor||loading} loading={loading} skeleton={<LeadFormSkeleton/>} title="Lead" formLabel={editor?.id?'Editar lead':'Novo lead'}
    formClassName="modal-form user-form" size="user" busy={busy} onSubmit={()=>void save()} onClose={onClose}>
    {editor&&<LeadFields editor={editor} busy={busy} onChange={onChange}/>}
  </Modal>;
}
