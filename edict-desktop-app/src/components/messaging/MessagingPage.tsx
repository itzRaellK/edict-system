import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {messagingRefresh,type MessagingBridge,type MessagingConversation,type MessagingQueue,type MessagingView} from '../../../shared/messaging';
import {Button,FormInput,FormTextarea,IconButton} from '../../design-system/primitives';
import {Icon} from '../Icon';
import {Modal} from '../Modal';
import {useInfiniteData} from '../data/useInfiniteData';
import {Avatar,ConversationSkeleton,MessagingError,MessagingLayout,MessagingPageSkeleton} from './MessagingLayout';
import {ConversationThread} from './ConversationThread';

const overviewError='Não foi possível carregar as abas de conversas.';
const listError='Não foi possível carregar as conversas.';
const timeFormat=new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'});
const dateFormat=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',year:'2-digit'});
const numberFormat=new Intl.NumberFormat('pt-BR');

function Inbox({bridge,view,simulation,onCloseSimulation,onCountsChange}:{
  bridge:MessagingBridge;view:MessagingView;simulation:boolean;onCloseSimulation():void;onCountsChange():void;
}){
  const [search,setSearch]=useState('');
  const [query,setQuery]=useState('');
  const [resolvedQuery,setResolvedQuery]=useState<string|null>(null);
  const [selected,setSelected]=useState<MessagingConversation|null>(null);
  const [hasLocalChanges,setHasLocalChanges]=useState(false);
  const currentQuery=useRef(query);
  currentQuery.current=query;
  const list=useRef<HTMLDivElement>(null), bottom=useRef<HTMLDivElement>(null);
  const firstResult=useRef<HTMLButtonElement>(null);
  const selectedRow=useRef<HTMLButtonElement|null>(null);

  useEffect(()=>{
    const timer=window.setTimeout(()=>setQuery(search.trim()),250);
    return ()=>window.clearTimeout(timer);
  },[search]);
  const loader=useCallback(async(after:string|null)=>{
    try{
      const result=await bridge.list({viewId:view.id,after:after??undefined,search:query||undefined});
      if(!result.ok)throw new Error(listError);
      return result.data;
    }catch{throw new Error(listError);}
    finally{if(currentQuery.current===query)setResolvedQuery(query);}
  },[bridge,view.id,query]);
  const matches=useCallback((row:MessagingConversation)=>row.contactName.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')),[query]);
  const {rows,loading,error,hasMore,upsert,reload,loadMore}=useInfiniteData(loader,true,matches);
  useEffect(()=>{
    if(!hasMore||loading||error||!list.current||!bottom.current)return;
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting))void loadMore();
    },{root:list.current});
    observer.observe(bottom.current);
    return ()=>observer.disconnect();
  },[hasMore,loading,error,loadMore]);
  useEffect(()=>{if(list.current)list.current.scrollTop=0;},[query]);
  const shown=useRef(rows);shown.current=rows;
  const opened=useRef(selected);opened.current=selected;
  const countsChanged=useRef(onCountsChange);countsChanged.current=onCountsChange;
  // Enquanto a página está visível, relê a primeira página da lista e reconcilia só as conversas novas ou com mensagem nova.
  useEffect(()=>{
    if(resolvedQuery!==query)return;
    let active=true;
    const refresh=async()=>{
      if(document.visibilityState!=='visible')return;
      const result=await bridge.list({viewId:view.id,search:query||undefined}).catch(()=>null);
      if(!active||!result?.ok)return;
      const known=new Map(shown.current.map(row=>[row.id,row]));
      const changed=result.data.rows.filter(row=>{const old=known.get(row.id);return !old||old.lastMessageAt!==row.lastMessageAt||old.messageCount!==row.messageCount||old.preview!==row.preview;});
      if(!changed.length)return;
      upsert(changed);
      setHasLocalChanges(true);
      const selectedRow=changed.find(row=>row.id===opened.current?.id);
      if(selectedRow)setSelected(selectedRow);
      if(changed.some(row=>!known.has(row.id)))countsChanged.current();
    };
    const timer=window.setInterval(()=>void refresh(),messagingRefresh.listMs);
    const visible=()=>{if(document.visibilityState==='visible')void refresh();};
    document.addEventListener('visibilitychange',visible);
    return ()=>{active=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
  },[bridge,view.id,query,resolvedQuery,upsert]);

  function update(row:MessagingConversation){
    upsert([row]);
    setHasLocalChanges(true);
    setSelected(row);
  }

  const ordered=hasLocalChanges?[...rows].sort((left,right)=>right.lastMessageAt.localeCompare(left.lastMessageAt)):rows;
  const initial=resolvedQuery!==query||(!rows.length&&loading);
  return <div className="messaging-layout" data-thread-open={selected!==null}>
    <section className="messaging-inbox" aria-label={`Conversas de ${view.name}`}>
      <div className="messaging-search">
        <Icon name="search"/>
        <FormInput type="search" label="Buscar pelo nome" placeholder="Buscar pelo nome" value={search} maxLength={120}
          onChange={event=>setSearch(event.target.value)}/>
      </div>
      <div className="messaging-list" ref={list} aria-label="Lista de conversas" role="region" tabIndex={0}>
        {initial?<ConversationSkeleton/>:ordered.map((row,index)=>{
          const date=new Date(row.lastMessageAt);
          return <button type="button" key={row.id} ref={index===0?firstResult:undefined} className="messaging-row" aria-current={selected?.id===row.id?'true':undefined}
            onClick={event=>{selectedRow.current=event.currentTarget;setSelected(row);}}>
            <Avatar name={row.contactName}/>
            <span className="messaging-row-copy"><strong>{row.contactName}</strong><span>{row.preview??'Nenhuma mensagem'}</span></span>
            <span className="messaging-row-meta">
              <time dateTime={row.lastMessageAt}>{date.toDateString()===new Date().toDateString()?timeFormat.format(date):dateFormat.format(date)}</time>
              <span className="messaging-row-count" aria-label={`${row.messageCount} ${row.messageCount===1?'mensagem':'mensagens'}`}>
                <Icon name="message"/>{numberFormat.format(row.messageCount)}
              </span>
            </span>
          </button>;
        })}
        {error&&<MessagingError retry={()=>void (hasMore?loadMore():reload())}>{listError}</MessagingError>}
        {!initial&&!ordered.length&&!error&&<p className="messaging-feedback">{query?'Nenhuma conversa encontrada.':'Nenhuma conversa nesta aba.'}</p>}
        {loading&&rows.length>0&&<ConversationSkeleton count={1}/>}
        <div ref={bottom} aria-hidden="true" className="messaging-sentinel"/>
      </div>
    </section>
    {selected?<ConversationThread key={selected.id} bridge={bridge} conversation={selected} onChange={update}
      onBack={()=>{setSelected(null);requestAnimationFrame(()=>{
        const target=selectedRow.current?.isConnected?selectedRow.current:firstResult.current;
        target?.focus({preventScroll:true});
      });}}/>
      :<section className="messaging-thread messaging-empty" aria-label="Histórico de mensagens">
        <span className="messaging-empty-icon"><Icon name="message"/></span>
        <p>Selecione uma conversa</p>
      </section>}
    <SimulationDialog bridge={bridge} queues={view.queues} open={simulation} onClose={onCloseSimulation} onCreated={row=>{
      selectedRow.current=null;
      update(row);
      onCountsChange();
    }}/>
  </div>;
}

function SimulationDialog({bridge,queues,open,onClose,onCreated}:{bridge:MessagingBridge;queues:MessagingQueue[];open:boolean;onClose():void;onCreated(row:MessagingConversation):void}){
  const [queueId,setQueueId]=useState('');
  const [name,setName]=useState(''),[body,setBody]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const pending=useRef(false);
  const request=useRef<{id:string;queueId:string;name:string;body:string}|null>(null);
  const queue=queues.find(item=>item.id===queueId)??queues[0];
  function close(){
    request.current=null;
    setName('');setBody('');setQueueId('');setError('');
    onClose();
  }
  async function simulate(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(pending.current||!queue||!name.trim()||!body.trim())return;
    const input={queueId:queue.id,name:name.trim(),body:body.trim()};
    const last=request.current;
    const command=last&&last.queueId===input.queueId&&last.name===input.name&&last.body===input.body?last:{id:crypto.randomUUID(),...input};
    request.current=command;
    pending.current=true;
    setBusy(true);setError('');
    try{
      const result=await bridge.simulate(command);
      if(!result.ok)throw new Error();
      close();
      onCreated(result.data.conversation);
    }catch{setError('Não foi possível criar a conversa de teste. Tente novamente.');}
    finally{pending.current=false;setBusy(false);}
  }

  return <Modal open={open} title="Simular mensagem recebida" className="messaging-simulation-dialog" onClose={close} busy={busy} footer={<>
    <Button variant="secondary" className="messaging-secondary" onClick={close} disabled={busy}>Cancelar</Button>
    <Button type="submit" form="messaging-simulation" disabled={busy||!queue||!name.trim()||!body.trim()}>Simular</Button>
  </>}>
    <form id="messaging-simulation" className="messaging-simulation" onSubmit={simulate}>
      {queues.length>1&&<label className="messaging-queue-select">Fila<select value={queue?.id??''} onChange={event=>setQueueId(event.target.value)} disabled={busy}>
        {queues.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
      <FormInput label="Nome do contato de teste" value={name} onChange={event=>setName(event.target.value)} maxLength={160} disabled={busy} data-modal-autofocus required/>
      <FormTextarea label="Mensagem recebida" value={body} onChange={event=>setBody(event.target.value)} maxLength={4096} disabled={busy} required/>
      {error&&<p className="messaging-send-error" role="alert">{error}</p>}
    </form>
  </Modal>;
}

function currentView(){return location.hash.split('/')[2]??'';}

export default function MessagingPage(){
  const bridge=window.edict?.messaging;
  const [views,setViews]=useState<MessagingView[]|null>(null);
  const [requestedView,setRequestedView]=useState(currentView);
  const [simulation,setSimulation]=useState(false);
  const [error,setError]=useState('');
  const generation=useRef(0);
  const load=useCallback(async()=>{
    const version=++generation.current;
    setError('');
    try{
      const result=await bridge?.views();
      if(!result?.ok)throw new Error(overviewError);
      if(generation.current===version)setViews(result.data.views);
    }catch{if(generation.current===version)setError(overviewError);}
  },[bridge]);
  useEffect(()=>{
    void load();
    return ()=>{generation.current++;};
  },[load]);
  useEffect(()=>{
    const update=()=>setRequestedView(currentView());
    window.addEventListener('hashchange',update);
    return ()=>window.removeEventListener('hashchange',update);
  },[]);

  if(!views&&!error)return <MessagingPageSkeleton/>;
  const view=views?.find(item=>item.id===requestedView)??views?.[0];
  return <MessagingLayout actions={view&&bridge&&<IconButton className="settings-add"
    label="Simular mensagem recebida" icon="plus" aria-haspopup="dialog" disabled={!view.queues.length} onClick={()=>setSimulation(true)}/>}
    navigation={!!views?.length&&<nav className="settings-sections messaging-tabs" aria-label="Áreas de conversas">
    {views.map(item=><a key={item.id} href={`#/conversas/${item.id}`} aria-current={item.id===view?.id?'page':undefined}>
      {item.name}<span aria-label={`${item.total} ${item.total===1?'conversa':'conversas'}`}>{numberFormat.format(item.total)}</span>
    </a>)}
  </nav>}>
    {error&&<MessagingError retry={()=>void load()}>{error}</MessagingError>}
    {view&&bridge?<Inbox key={view.id} bridge={bridge} view={view} simulation={simulation}
      onCloseSimulation={()=>setSimulation(false)} onCountsChange={()=>void load()}/>:views&&!error&&<p className="messaging-feedback">Nenhuma aba de conversas disponível.</p>}
  </MessagingLayout>;
}
