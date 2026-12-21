import {useCallback,useEffect,useRef,useState} from 'react';
import {messagingRefresh,type MessagingBridge,type MessagingConversation,type MessagingView} from '../../../shared/messaging';
import type {UserProfile} from '../../../shared/profile';
import {FormInput,Button} from '../../design-system/primitives';
import {Icon} from '../Icon';
import {NewConversation} from './NewConversation';
import {useInfiniteData} from '../data/useInfiniteData';
import {useSessionCache,useViewScroll,useViewState} from '../data/session-cache';
import {Avatar,ConversationSkeleton,MessagingError,MessagingLayout,MessagingPageSkeleton} from './MessagingLayout';
import {ConversationThread} from './ConversationThread';

const overviewError='Não foi possível carregar as abas de conversas.';
const listError='Não foi possível carregar as conversas.';
const timeFormat=new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit'});
const dateFormat=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',year:'2-digit'});
const numberFormat=new Intl.NumberFormat('pt-BR');

function Inbox({bridge,view,profile,composing,onCloseComposing,onCountsChange}:{
  bridge:MessagingBridge;view:MessagingView;profile:UserProfile;composing:boolean;onCloseComposing():void;onCountsChange():void;
}){
  const [search,setSearch]=useViewState(`inbox:${view.id}:search`,'');
  const [query,setQuery]=useState(()=>search.trim());
  const [selected,setSelected]=useState<MessagingConversation|null>(null);
  const [hasLocalChanges,setHasLocalChanges]=useState(false);
  const bottom=useRef<HTMLDivElement>(null);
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
  },[bridge,view.id,query]);
  const matches=useCallback((row:MessagingConversation)=>row.contactName.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')),[query]);
  const {rows,loading,error,hasMore,cacheKey,upsert,reload,loadMore}=useInfiniteData(loader,{key:['inbox',view.id,query],matches});
  const {ref:list,onScroll}=useViewScroll<HTMLDivElement>(cacheKey,rows.length>0);
  useEffect(()=>{
    if(!hasMore||loading||error||!list.current||!bottom.current)return;
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting))void loadMore();
    },{root:list.current});
    observer.observe(bottom.current);
    return ()=>observer.disconnect();
  },[hasMore,loading,error,loadMore]);
  const shown=useRef(rows);shown.current=rows;
  const opened=useRef(selected);opened.current=selected;
  const countsChanged=useRef(onCountsChange);countsChanged.current=onCountsChange;
  // Enquanto a página está visível, relê a primeira página da lista e reconcilia só as conversas novas ou com mensagem nova.
  useEffect(()=>{
    if(loading&&!rows.length)return;
    let active=true;
    const refresh=async()=>{
      if(document.visibilityState!=='visible')return;
      const result=await bridge.list({viewId:view.id,search:query||undefined}).catch(()=>null);
      if(!active||!result?.ok)return;
      const known=new Map(shown.current.map(row=>[row.id,row]));
      const changed=result.data.rows.filter(row=>{const old=known.get(row.id);return !old||old.lastMessageAt!==row.lastMessageAt||old.preview!==row.preview||old.contactName!==row.contactName||old.link!==row.link;});
      if(!changed.length)return;
      upsert(changed,false);
      setHasLocalChanges(true);
      const selectedRow=changed.find(row=>row.id===opened.current?.id);
      if(selectedRow)setSelected(selectedRow);
      if(changed.some(row=>!known.has(row.id)))countsChanged.current();
    };
    const timer=window.setInterval(()=>void refresh(),messagingRefresh.listMs);
    const visible=()=>{if(document.visibilityState==='visible')void refresh();};
    document.addEventListener('visibilitychange',visible);
    return ()=>{active=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
  },[bridge,view.id,query,loading,rows.length,upsert]);

  function update(row:MessagingConversation){
    upsert([row]);
    setHasLocalChanges(true);
    setSelected(row);
  }

  const ordered=hasLocalChanges?[...rows].sort((left,right)=>right.lastMessageAt.localeCompare(left.lastMessageAt)):rows;
  const initial=!rows.length&&loading;
  return <div className="messaging-layout" data-thread-open={selected!==null}>
    <section className="messaging-inbox" aria-label={`Conversas de ${view.name}`}>
      <div className="messaging-search">
        <Icon name="search"/>
        <FormInput type="search" label="Buscar pelo nome" placeholder="Buscar pelo nome" value={search} maxLength={120}
          onChange={event=>setSearch(event.target.value)} onClear={()=>setSearch('')}/>
      </div>
      <div className="messaging-list" ref={list} onScroll={onScroll} aria-label="Lista de conversas" role="region" tabIndex={0}>
        {initial?<ConversationSkeleton/>:ordered.map((row,index)=>{
          const date=new Date(row.lastMessageAt);
          return <Button variant="bare" type="button" key={row.id} ref={index===0?firstResult:undefined} className="messaging-row" aria-current={selected?.id===row.id?'true':undefined}
            onClick={event=>{selectedRow.current=event.currentTarget;setSelected(row);}}>
            <Avatar name={row.contactName}/>
            <span className="messaging-row-copy"><strong>{row.contactName}</strong><span>{row.preview??'Nenhuma mensagem'}</span></span>
            <span className="messaging-row-meta">
              <time dateTime={row.lastMessageAt}>{date.toDateString()===new Date().toDateString()?timeFormat.format(date):dateFormat.format(date)}</time>
            </span>
          </Button>;
        })}
        {error&&<MessagingError retry={()=>void (hasMore?loadMore():reload())}>{listError}</MessagingError>}
        {!initial&&!ordered.length&&!error&&<p className="messaging-feedback">{query?'Nenhuma conversa encontrada.':'Nenhuma conversa nesta aba.'}</p>}
        {loading&&rows.length>0&&<ConversationSkeleton count={1}/>}
        <div ref={bottom} aria-hidden="true" className="messaging-sentinel"/>
      </div>
    </section>
    {selected?<ConversationThread key={selected.id} bridge={bridge} conversation={selected} profile={profile} onChange={update}
      onBack={()=>{setSelected(null);requestAnimationFrame(()=>{
        const target=selectedRow.current?.isConnected?selectedRow.current:firstResult.current;
        target?.focus({preventScroll:true});
      });}}/>
      :<section className="messaging-thread messaging-empty" aria-label="Histórico de mensagens">
        <span className="messaging-empty-icon"><Icon name="message"/></span>
        <p>Selecione uma conversa</p>
      </section>}
    <NewConversation bridge={bridge} view={view} open={composing} onClose={onCloseComposing} onStarted={row=>{
      onCloseComposing();
      selectedRow.current=null;
      update(row);
      onCountsChange();
    }}/>
  </div>;
}

function currentView(){return location.hash.split('/')[2]??'';}

export default function MessagingPage({profile}:{profile:UserProfile}){
  const bridge=window.edict?.messaging;
  const cache=useSessionCache();
  const [views,setViews]=useState<MessagingView[]|null>(()=>cache?.readQuery<MessagingView[]>('messaging:views')??null);
  const [requestedView,setRequestedView]=useState(currentView);
  const [composing,setComposing]=useState(false);
  const [error,setError]=useState('');
  const generation=useRef(0);
  const load=useCallback(async()=>{
    const version=++generation.current;
    const revision=cache?.revision;
    setError('');
    try{
      const result=await bridge?.views();
      if(!result?.ok)throw new Error(overviewError);
      if(generation.current!==version)return;
      if(cache?.revision===revision)cache?.writeQuery('messaging:views',result.data.views);
      setViews(result.data.views);
    }catch{if(generation.current===version)setError(overviewError);}
  },[bridge,cache]);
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
  return <MessagingLayout actions={view&&bridge&&<Button iconOnly variant="primary"
    label="Nova conversa" icon="plus" aria-haspopup="dialog" disabled={!view.queues.length} onClick={()=>setComposing(true)}/>}
    tabs={views?.length?{label:'Áreas de conversas',className:'messaging-tabs',
      activeId:view&&`inbox-${view.id}-tab`,items:views.map(item=>({
        id:`inbox-${item.id}-tab`,href:`#/conversas/${item.id}`,label:item.name,
        detail:<span aria-label={`${item.total} ${item.total===1?'conversa':'conversas'}`}>{numberFormat.format(item.total)}</span>,
      }))}:undefined}>
    {error&&<MessagingError retry={()=>void load()}>{error}</MessagingError>}
    {view&&bridge?<Inbox key={view.id} bridge={bridge} view={view} profile={profile} composing={composing}
      onCloseComposing={()=>setComposing(false)} onCountsChange={()=>void load()}/>:views&&!error&&<p className="messaging-feedback">Nenhuma aba de conversas disponível.</p>}
  </MessagingLayout>;
}
