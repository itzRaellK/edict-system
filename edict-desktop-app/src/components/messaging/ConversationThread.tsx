import {useCallback,useEffect,useId,useLayoutEffect,useRef,useState,type FormEvent} from 'react';
import {deliveryError,messagingCanSend,messagingRefresh,nationalPhone,type MessagingBridge,type MessagingConversation,type MessagingIdentity,type MessagingMessage,type MessagingPersonKind} from '../../../shared/messaging';
import type {UserProfile} from '../../../shared/profile';
import {Button,FormTextarea,IconButton} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {toast} from '../toast';
import {SearchableSelect,type SelectedOption} from '../data/SearchableSelect';
import {formatPhone} from '../commercial/LeadFields';
import {AddContact} from './AddContact';
import {personLabel,usePeopleOptions} from './NewConversation';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {useExperience} from '../../feedback/ExperienceProvider';
import {Avatar,MessagingError} from './MessagingLayout';
import {ConversationContext} from './ConversationContext';

const timeFormat=new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'});
const dateFormat=new Intl.DateTimeFormat('pt-BR',{dateStyle:'long'});
// Na fila e enviando são o mesmo momento para quem escreve: a mensagem ainda está saindo.
const deliveryLabels={queued:'Enviando',sending:'Enviando',sent:'Enviada',delivered:'Entregue',read:'Lida',failed:'Não enviada'};
/** Mensagem da tela: a recém-escrita aparece na hora (local) e é trocada pela gravada quando a API responde. */
type ThreadMessage=MessagingMessage&{local?:'sending'|'failed'};
const sendFailure='Não consegui enviar sua mensagem. Tente novamente.';
const historyError='Não foi possível carregar as mensagens.';
type ScrollPosition={bottom:true}|{anchor:HTMLElement;offset:number};

function restoreScroll(pane:HTMLDivElement,position:ScrollPosition){
  if('bottom' in position)pane.scrollTop=pane.scrollHeight;
  else if(position.anchor.isConnected)pane.scrollTop+=position.anchor.getBoundingClientRect().top-pane.getBoundingClientRect().top-position.offset;
}

function sameDay(first:MessagingMessage,second:MessagingMessage){
  return new Date(first.occurredAt).toDateString()===new Date(second.occurredAt).toDateString();
}

const byTime=(left:MessagingMessage,right:MessagingMessage)=>left.occurredAt.localeCompare(right.occurredAt)||left.id.localeCompare(right.id);
/**
 * Ordem da conversa: a de chegada ao Edict (horário gravado, mesmo formato em toda resposta). O que ainda está saindo fica
 * sempre no fim, na ordem em que foi escrito, e só entra na sequência quando a API confirma a gravação.
 */
function ordered(list:ThreadMessage[]){
  return [...list.filter(message=>!message.local).sort(byTime),...list.filter(message=>message.local)];
}

function sameRun(first:MessagingMessage|undefined,second:MessagingMessage|undefined){
  return !!first&&!!second&&first.direction!=='internal'&&first.direction===second.direction&&sameDay(first,second)
    &&Date.parse(second.occurredAt)-Date.parse(first.occurredAt)<=5*60_000;
}

function MessageBubble({message,showDate,startsRun,endsRun,simulated,onRetry}:{
  message:ThreadMessage;showDate:boolean;startsRun:boolean;endsRun:boolean;simulated:boolean;onRetry(message:ThreadMessage):void;
}){
  const occurredAt=new Date(message.occurredAt);
  const delivery=message.deliveryStatus&&deliveryLabels[message.deliveryStatus];
  const failure=message.deliveryStatus==='failed'?deliveryError(message.deliveryCode,message.deliveryReason):null;
  const showTime=endsRun||!!message.local||message.deliveryStatus==='failed'||message.deliveryStatus==='sending'||message.deliveryStatus==='queued';
  return <>
    {showDate&&<time className="messaging-day" dateTime={message.occurredAt}>{dateFormat.format(occurredAt)}</time>}
    <article className="messaging-message" data-direction={message.direction} data-start={startsRun} data-end={endsRun} data-message-id={message.id}
      data-local={message.local} data-pending={message.deliveryStatus==='queued'||message.deliveryStatus==='sending'||undefined}
      aria-label={message.direction==='outbound'?'Mensagem enviada':message.direction==='internal'?'Nota interna':'Mensagem recebida'}>
      <div className="messaging-bubble">
        {message.direction==='internal'&&<strong>Nota interna</strong>}
        <p>{message.body}</p>
      </div>
      {message.local==='failed'?<footer className="messaging-message-meta messaging-message-retry" role="alert">
        <span data-failed="true">{sendFailure}</span>
        <button type="button" onClick={()=>onRetry(message)}>Tentar novamente</button>
      </footer>:<footer className={showTime?'messaging-message-meta':'sr-only'} aria-live={message.direction==='outbound'?'polite':undefined}>
        <time dateTime={message.occurredAt}>{timeFormat.format(occurredAt)}</time>
        {delivery&&<span data-failed={message.deliveryStatus==='failed'}>{simulated&&message.deliveryStatus==='delivered'?'Entrega simulada':delivery}</span>}
        {failure&&<span className="messaging-message-error">{failure.code&&<b>{failure.code}</b>}{failure.text}</span>}
      </footer>}
    </article>
  </>;
}

const linkLabels={client:'Cliente',lead:'Lead',collaborator:'Colaborador'} as const;

/** Troca do dono do número: escolhe outro cliente ou lead com telefone pelo mesmo seletor da Nova conversa. */
function ChangeContact({bridge,open,onClose,onChoose}:{bridge:MessagingBridge;open:boolean;onClose():void;onChoose(kind:MessagingPersonKind,id:string):Promise<boolean>}){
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
  return <Modal open={open} title="Trocar contato" size="fields-select" busy={busy} onClose={close} footer={<>
    <Button variant="secondary" className="messaging-secondary" onClick={close} disabled={busy}>Cancelar</Button>
    <Button onClick={()=>void save()} disabled={busy||!person}>{busy?'Salvando…':'Vincular'}</Button>
  </>}>
    <SearchableSelect label="Contato (nome, CPF ou telefone)" selected={selected} emptyOption={false} disabled={busy} loadOptions={people.load} onChange={setSelected}/>
  </Modal>;
}

export function ConversationThread({bridge,conversation,profile,onChange,onBack}:{bridge:MessagingBridge;conversation:MessagingConversation;profile:UserProfile;
  onChange(row:MessagingConversation):void;onBack():void}){
  const [messages,setMessages]=useState<ThreadMessage[]>([]);
  const [history,setHistory]=useState({ready:false,loading:true,before:null as string|null,error:''});
  const [body,setBody]=useState('');
  const [contextOpen,setContextOpen]=useState(false);
  const contextId=useId();
  const contextToggle=useRef<HTMLButtonElement|null>(null);
  const scroll=useRef<HTMLDivElement>(null), top=useRef<HTMLDivElement>(null);
  const pendingHistory=useRef(false), generation=useRef(0);
  const {play}=useExperience();
  const queue=useRef<Promise<void>>(Promise.resolve());
  const [identity,setIdentity]=useState<MessagingIdentity|null>(null);
  const [adding,setAdding]=useState<MessagingPersonKind|null>(null);
  const [changing,setChanging]=useState(false);
  const changed=useRef(onChange);changed.current=onChange;

  // Dono do número: ao abrir, identifica (vincula sozinho quando há um único cadastro) e mostra a faixa quando falta.
  useEffect(()=>{
    let active=true;
    void bridge.identity({conversationId:conversation.id}).then(result=>{
      if(!active||!result.ok)return;
      setIdentity(result.data);
      changed.current(result.data.conversation);
    }).catch(()=>{});
    return ()=>{active=false;};
  },[bridge,conversation.id]);

  async function link(kind:MessagingPersonKind,personId:string){
    const result=await bridge.link({conversationId:conversation.id,kind,personId}).catch(()=>null);
    if(!result?.ok){toast.error('Não consegui vincular o contato.');play('error');return false;}
    setIdentity(current=>current&&{...current,state:'linked',candidates:[],conversation:result.data.conversation});
    changed.current(result.data.conversation);
    toast.success('Contato vinculado.');play('success');
    return true;
  }
  const position=useRef<ScrollPosition|null>(null);
  const contextPosition=useRef<ScrollPosition|null>(null);
  const simulated=conversation.provider==='simulated';
  const canSend=messagingCanSend(conversation.provider);
  const current=useRef<ThreadMessage[]>([]);
  current.current=messages;

  const readPosition=useCallback((preferBottom=false):ScrollPosition|null=>{
    const pane=scroll.current;
    if(!pane)return null;
    if(preferBottom&&pane.scrollHeight-pane.clientHeight-pane.scrollTop<=4)return {bottom:true};
    const edge=pane.getBoundingClientRect().top;
    const anchor=Array.from(pane.querySelectorAll<HTMLElement>('[data-message-id]')).find(item=>item.getBoundingClientRect().bottom>edge);
    return anchor?{anchor,offset:anchor.getBoundingClientRect().top-edge}:null;
  },[]);

  const load=useCallback(async(before:string|null)=>{
    if(pendingHistory.current)return;
    pendingHistory.current=true;
    const version=generation.current;
    setHistory(current=>({...current,loading:true,error:''}));
    try{
      const result=await bridge.history({conversationId:conversation.id,before:before??undefined});
      if(generation.current!==version)return;
      if(!result.ok)throw new Error(historyError);
      const {rows,nextCursor}=result.data;
      if(rows.length>20||(nextCursor!==null&&(!rows.length||nextCursor===before)))throw new Error(historyError);
      if(before)position.current=readPosition();
      else position.current={bottom:true};
      setMessages(current=>{
        const seen=new Set(current.map(message=>message.id));
        return [...rows.filter(message=>!seen.has(message.id)),...current];
      });
      setHistory({ready:true,before:nextCursor,loading:false,error:''});
    }catch{
      if(generation.current===version)setHistory(current=>({...current,loading:false,error:historyError}));
    }finally{
      if(generation.current===version)pendingHistory.current=false;
    }
  },[bridge,conversation.id,readPosition]);

  useEffect(()=>{
    void load(null);
    return ()=>{generation.current++;pendingHistory.current=false;};
  },[load]);

  // Enquanto a página está visível, relê as mensagens mais recentes: acrescenta as novas e atualiza o estado de entrega.
  const refresh=useCallback(async()=>{
    if(pendingHistory.current||document.visibilityState!=='visible')return;
    const version=generation.current;
    const result=await bridge.history({conversationId:conversation.id}).catch(()=>null);
    if(generation.current!==version||pendingHistory.current||!result?.ok)return;
    const {rows:latest,nextCursor}=result.data;
    const known=new Map(current.current.map(message=>[message.id,message]));
    const added=latest.filter(message=>!known.has(message.id));
    const changed=latest.some(message=>{const old=known.get(message.id);return !!old&&(old.deliveryStatus!==message.deliveryStatus||old.deliveryCode!==message.deliveryCode||old.deliveryReason!==message.deliveryReason);});
    if(!added.length&&!changed)return;
    if(added.length)position.current=readPosition(true);
    if(added.some(message=>message.direction==='inbound'))play('reply');
    if(latest.some(message=>message.deliveryStatus==='failed'&&known.get(message.id)?.deliveryStatus!=='failed'&&known.has(message.id)))play('error');
    // Sem nenhuma mensagem em comum, chegaram mais de 20 desde a última leitura: recomeça pelas mais recentes.
    if(current.current.length&&added.length===latest.length&&latest.length>=20){
      setMessages(latest);setHistory(state=>({...state,before:nextCursor}));return;
    }
    const fresh=new Map(latest.map(message=>[message.id,message]));
    setMessages(list=>ordered([...list.map(message=>fresh.get(message.id)??message),...added.filter(message=>!list.some(item=>item.id===message.id))]));
  },[bridge,conversation.id,readPosition,play]);

  useEffect(()=>{
    if(!history.ready)return;
    const timer=window.setInterval(()=>void refresh(),messagingRefresh.threadMs);
    const visible=()=>{if(document.visibilityState==='visible')void refresh();};
    document.addEventListener('visibilitychange',visible);
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
  },[history.ready,refresh]);

  useLayoutEffect(()=>{
    const pane=scroll.current, restore=position.current;
    position.current=null;
    if(pane&&restore)restoreScroll(pane,restore);
  },[messages]);

  useLayoutEffect(()=>{
    const pane=scroll.current;
    if(!pane||!contextPosition.current)return;
    const restore=()=>{if(contextPosition.current)restoreScroll(pane,contextPosition.current);};
    restore();
    const observer=new ResizeObserver(restore);
    observer.observe(pane);
    const timeout=window.setTimeout(()=>{contextPosition.current=null;observer.disconnect();},300);
    return ()=>{observer.disconnect();window.clearTimeout(timeout);};
  },[contextOpen]);

  useEffect(()=>{
    if(!history.before||history.loading||history.error||!top.current||!scroll.current)return;
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting))void load(history.before);
    },{root:scroll.current});
    observer.observe(top.current);
    return ()=>observer.disconnect();
  },[history.before,history.loading,history.error,load]);

  // Entrega uma mensagem já mostrada na tela. O mesmo id torna a nova tentativa segura: a API não grava duas vezes.
  async function deliver(command:{id:string;body:string}){
    const version=generation.current;
    try{
      const result=await bridge.send({conversationId:conversation.id,...command});
      if(generation.current!==version)return;
      if(!result.ok)throw new Error();
      const {conversation:summary,message}=result.data;
      setMessages(list=>ordered(list.map(item=>item.id===message.id?message:item)));
      onChange(summary);
      if(message.deliveryStatus==='failed')play('error');
    }catch{
      if(generation.current!==version)return;
      setMessages(list=>list.map(item=>item.id===command.id&&item.local?{...item,local:'failed'}:item));
      play('error');
    }
  }

  // Uma entrega de cada vez, na ordem escrita: a seguinte só sai quando a anterior foi gravada (ou falhou).
  function enqueue(command:{id:string;body:string}){
    queue.current=queue.current.then(()=>deliver(command));
  }

  function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const value=body.trim();
    if(!value||!history.ready||!canSend)return;
    const command={id:crypto.randomUUID(),body:value};
    play('submit');
    setBody('');
    position.current={bottom:true};
    setMessages(list=>[...list,{id:command.id,direction:'outbound',body:value,occurredAt:new Date().toISOString(),
      deliveryStatus:'sending',deliveryCode:null,local:'sending'}]);
    enqueue(command);
  }

  function retry(message:ThreadMessage){
    play('submit');
    // A nova tentativa vai para o fim, como uma mensagem escrita agora.
    setMessages(list=>[...list.filter(item=>item.id!==message.id),{...message,local:'sending'}]);
    enqueue({id:message.id,body:message.body});
  }

  function toggleContext(){
    contextPosition.current=readPosition(true);
    setContextOpen(open=>!open);
  }

  function closeContext(){
    toggleContext();
    contextToggle.current?.focus({preventScroll:true});
  }

  return <section className="messaging-thread" aria-label={`Conversa com ${conversation.contactName}`}
    onKeyDown={event=>{if(event.key==='Escape'&&contextOpen&&!event.defaultPrevented)closeContext();}}>
    <header className="messaging-thread-header">
      <IconButton className="min-[741px]:hidden" size="sm" label="Voltar à lista de conversas" icon="chevron-left" onClick={onBack}/>
      <Avatar name={conversation.contactName}/>
      <div className="messaging-thread-title">
        <h2>{conversation.contactName}{conversation.link&&<span className="messaging-link-label">{linkLabels[conversation.link]}</span>}</h2>
        <p>{[conversation.phone?formatPhone(nationalPhone(conversation.phone)):null,conversation.channelName].filter(Boolean).join(' · ')}</p>
      </div>
      {simulated&&<span className="messaging-simulation-label">Simulação</span>}
      <IconButton label={conversation.link?'Trocar contato':'Vincular contato'} icon="people" variant="blue-hover" onClick={()=>setChanging(true)}/>
      <IconButton ref={contextToggle} label={contextOpen?'Recolher painel de contexto':'Mostrar contexto'} icon="panel-open"
        aria-expanded={contextOpen} aria-controls={contextId} onClick={toggleContext}/>
    </header>
    <div className={`context-split messaging-thread-body ${contextOpen?'is-open':''}`}>
      <div className="messaging-thread-main">
        {identity?.state==='unknown'&&<div className="messaging-identity" role="status">
          <p>Este número não está nos seus contatos.</p>
          <Button variant="secondary" className="messaging-secondary" onClick={()=>setAdding('client')}>Adicionar contato</Button>
        </div>}
        {identity?.state==='ambiguous'&&<div className="messaging-identity" role="status">
          <p>Este número está em mais de um cadastro. De quem é?</p>
          <div className="messaging-identity-choices">{identity.candidates.map(candidate=>
            <Button key={candidate.kind+candidate.id} variant="secondary" className="messaging-secondary"
              onClick={()=>void link(candidate.kind,candidate.id)}>{personLabel(candidate)}</Button>)}</div>
        </div>}
        <div className="messaging-history" ref={scroll} tabIndex={0} aria-label="Histórico de mensagens" role="region"
          onWheel={()=>{contextPosition.current=null;}}>
          <div className="messaging-stream">
            <div ref={top} aria-hidden="true" className="messaging-sentinel"/>
            {history.error&&<MessagingError retry={()=>void load(history.before)}>{history.error}</MessagingError>}
            {history.loading&&<SkeletonGroup label={history.ready?'Carregando mensagens anteriores':'Carregando mensagens'} className={`messaging-message-skeleton ${history.ready?'messaging-older-skeleton':''}`}>
              {(history.ready?[25]:[30,45,26,38,28]).map(width=><Skeleton key={width} width={`${width}%`} height={history.ready?'var(--space-1)':'var(--action-size-sm)'}/>)}
            </SkeletonGroup>}
            {history.ready&&!messages.length&&<p className="messaging-feedback">Nenhuma mensagem nesta conversa.</p>}
            {messages.map((message,index)=>{
              const previous=messages[index-1];
              return <MessageBubble key={message.id} message={message} simulated={simulated} onRetry={retry}
                showDate={!previous||!sameDay(previous,message)} startsRun={!sameRun(previous,message)} endsRun={!sameRun(message,messages[index+1])}/>;
            })}
          </div>
        </div>
        {canSend?<div className="messaging-composer-bar">
          <form className="messaging-composer" onSubmit={send} aria-label={simulated?'Enviar mensagem simulada':'Enviar mensagem'}>
            <FormTextarea rows={1} containerClassName="messaging-composer-field" label="Mensagem" placeholder="Escreva uma mensagem" value={body}
              disabled={!history.ready} maxLength={4096} onChange={event=>setBody(event.target.value)}
              onKeyDown={event=>{
                if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();event.currentTarget.form?.requestSubmit();}
              }}/>
            <IconButton type="submit" label={simulated?'Enviar mensagem simulada':'Enviar mensagem'} variant="primary" size="sm" icon="send" disabled={!history.ready||!body.trim()}/>
          </form>
        </div>:<p className="messaging-feedback">Envio indisponível neste canal.</p>}
      </div>
      <ConversationContext key={conversation.id} bridge={bridge} conversation={conversation} id={contextId} open={contextOpen} onClose={closeContext}/>
    </div>
    <AddContact kind={adding} phone={conversation.phone} profile={profile} onClose={()=>setAdding(null)}
      onSaved={(kind,id)=>{setAdding(null);void link(kind,id);}}/>
    <ChangeContact bridge={bridge} open={changing} onClose={()=>setChanging(false)} onChoose={link}/>
  </section>;
}
