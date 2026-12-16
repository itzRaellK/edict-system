import {useCallback,useId,useRef,useState,type FormEvent} from 'react';
import {formatDocument} from '../../../shared/clients';
import {nationalPhone,type MessagingBridge,type MessagingConversation,type MessagingMessage,type MessagingPerson,type MessagingView} from '../../../shared/messaging';
import {Button,FormTextarea} from '../../design-system/primitives';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Modal} from '../Modal';
import {SearchableSelect,type OptionPage,type SelectedOption} from '../data/SearchableSelect';
import {formatPhone} from '../commercial/LeadFields';

const kindLabels={client:'Cliente',lead:'Lead'} as const;
/** Tipos de mensagem: por enquanto só texto livre; os templates entram nesta lista quando existirem. */
const messageKinds:SelectedOption[]=[{value:'free',label:'Texto livre'}];
const failures:Record<string,string>={
  messaging_channel_unavailable:'Esta aba ainda não tem um número de WhatsApp para enviar.',
  messaging_person_without_phone:'Este cadastro não tem um telefone válido.',
  messaging_person_not_found:'O cadastro não foi encontrado. Escolha de novo.',
};

export const personLabel=(person:Pick<MessagingPerson,'kind'|'name'|'document'>&{phone?:string|null})=>[person.name,
  formatDocument(person.document,person.document.length===14?'company':'individual'),person.phone?formatPhone(nationalPhone(person.phone)):null,
  kindLabels[person.kind]].filter(Boolean).join(' · ');

/**
 * Carrega pessoas (clientes e leads com telefone) para o seletor global, que pagina por posição: cada posição guarda o
 * cursor da API que a continua.
 */
export function usePeopleOptions(bridge:MessagingBridge){
  const cursors=useRef(new Map<string,string>());
  const people=useRef(new Map<string,MessagingPerson>());
  const load=useCallback(async(search:string,offset:number):Promise<OptionPage>=>{
    const after=offset?cursors.current.get(search+'\u0000'+offset):undefined;
    if(offset&&!after)return {options:[],nextOffset:null};
    const result=await bridge.people({search:search||undefined,after});
    if(!result.ok)throw new Error('Não foi possível carregar os contatos.');
    const {rows,nextCursor}=result.data;
    for(const row of rows)people.current.set(`${row.kind}:${row.id}`,row);
    const next=offset+rows.length;
    if(nextCursor)cursors.current.set(search+'\u0000'+next,nextCursor);
    return {options:rows.map(row=>({value:`${row.kind}:${row.id}`,label:personLabel(row)})),nextOffset:nextCursor?next:null};
  },[bridge]);
  return {load,person:(value:string|null|undefined)=>value?people.current.get(value):undefined};
}

/**
 * Nova conversa pelo número da aba: à esquerda, a pessoa (nome, CPF/CNPJ ou telefone) e o tipo de mensagem; à direita,
 * a mensagem como será enviada. Enviar abre ou reaproveita a conversa com a pessoa e manda a primeira mensagem.
 */
export function NewConversation({bridge,view,open,onClose,onStarted}:{bridge:MessagingBridge;view:MessagingView;open:boolean;onClose():void;
  onStarted(conversation:MessagingConversation,message:MessagingMessage):void}){
  const {play}=useExperience();
  const formId=useId();
  const people=usePeopleOptions(bridge);
  const [selected,setSelected]=useState<SelectedOption|undefined>();
  const [kind,setKind]=useState<SelectedOption|undefined>(messageKinds[0]);
  const [body,setBody]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const request=useRef<{id:string;key:string}|null>(null);
  const person=people.person(selected?.value);
  const loadKinds=useCallback(async()=>({options:messageKinds.map(option=>({value:option.value!,label:option.label})),nextOffset:null}),[]);

  function close(){
    if(busy)return;
    request.current=null;setSelected(undefined);setKind(messageKinds[0]);setBody('');setError('');
    onClose();
  }
  async function send(event:FormEvent){
    event.preventDefault();
    const text=body.trim();
    if(busy||!person||!text)return;
    // O mesmo pedido repetido (mesma pessoa e texto) reusa o id: a API não grava a mensagem duas vezes.
    const key=`${person.kind}:${person.id}:${text}`;
    const command=request.current?.key===key?request.current:{id:crypto.randomUUID(),key};
    request.current=command;
    setBusy(true);setError('');play('submit');
    try{
      const result=await bridge.start({viewId:view.id,kind:person.kind,personId:person.id,id:command.id,body:text});
      if(!result.ok){setError(failures[result.code]??'Não consegui enviar a mensagem. Tente novamente.');play('error');return;}
      request.current=null;setSelected(undefined);setBody('');
      onStarted(result.data.conversation,result.data.message);
    }catch{setError('Não consegui enviar a mensagem. Tente novamente.');play('error');}
    finally{setBusy(false);}
  }

  return <Modal open={open} title="Nova conversa" size="text" busy={busy} onClose={close} footer={<>
    <Button variant="secondary" className="messaging-secondary" onClick={close} disabled={busy}>Cancelar</Button>
    <Button type="submit" form={formId} disabled={busy||!person||!body.trim()}>{busy?'Enviando…':'Enviar'}</Button>
  </>}>
    <form id={formId} className="messaging-new" onSubmit={send}>
      <div className="messaging-new-fields">
        <SearchableSelect label="Contato (nome, CPF ou telefone)" selected={selected} emptyOption={false} disabled={busy}
          loadOptions={people.load} onChange={option=>{setSelected(option);setError('');}}/>
        <SearchableSelect label="Mensagem" selected={kind} emptyOption={false} disabled={busy} loadOptions={loadKinds}
          onChange={option=>setKind(option??messageKinds[0])}/>
        {error&&<p className="messaging-send-error" role="alert">{error}</p>}
      </div>
      <section className="messaging-new-preview" aria-label="Mensagem a enviar">
        <p className="messaging-new-recipient">{person?`Para ${person.name} · ${formatPhone(nationalPhone(person.phone))} · ${view.name}`:'Escolha o contato'}</p>
        <FormTextarea label="Mensagem" placeholder="Escreva a mensagem" value={body} maxLength={4096} rows={8} disabled={busy}
          containerClassName="messaging-new-body" onChange={event=>setBody(event.target.value)}/>
      </section>
    </form>
  </Modal>;
}
