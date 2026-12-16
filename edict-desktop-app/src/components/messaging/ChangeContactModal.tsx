import {useState} from 'react';
import type {MessagingBridge,MessagingPersonKind} from '../../../shared/messaging';
import {Modal} from '../Modal';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';
import {usePeopleOptions} from './NewConversation';

/** Troca do dono do número: escolhe outro cliente ou lead com telefone pelo mesmo seletor da Nova conversa. */
export function ChangeContactModal({bridge,open,onClose,onChoose}:{bridge:MessagingBridge;open:boolean;onClose():void;
  onChoose(kind:MessagingPersonKind,id:string):Promise<boolean>}){
  const people=usePeopleOptions(bridge);
  const [selected,setSelected]=useState<SelectedOption|undefined>();
  const [busy,setBusy]=useState(false);
  const person=people.person(selected?.value);
  function close(){if(!busy){setSelected(undefined);onClose();}}
  async function save(){
    if(!person||busy)return;
    setBusy(true);
    const done=await onChoose(person.kind,person.id);
    setBusy(false);
    if(done){setSelected(undefined);onClose();}
  }
  return <Modal open={open} title="Trocar contato" size="fields-select" busy={busy} onClose={close} onSubmit={()=>void save()}
    submitLabel="Vincular" canSubmit={!!person}>
    <SearchableSelect label="Contato (nome, CPF ou telefone)" selected={selected} emptyOption={false} disabled={busy} loadOptions={people.load} onChange={setSelected}/>
  </Modal>;
}
