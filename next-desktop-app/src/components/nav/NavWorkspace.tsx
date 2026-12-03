import { useCallback, useMemo, useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { canTrainNav, firstName, type UserProfile } from '../../../shared/profile';
import type { NavBridge, NavRun, MemoryRecord } from '../../../shared/nav';
import { NavFeedbackTracker } from '../../../shared/nav-feedback';
import { createNavSession, navReducer, type NavAction, type NavMessage } from '../../../shared/nav-workspace';
import { NeuralField } from '../NeuralField';
import { Skeleton, SkeletonGroup } from '../Skeleton';
import { Icon } from '../Icon';
import { IconButton } from '../../design-system/primitives';
import { NavMemories } from './NavMemories';
import { Button } from '../../design-system/primitives';
import { NavComposer } from './NavComposer';
import { NavConversationList } from './NavConversationList';
import { useExperience } from '../../feedback/ExperienceProvider';
import './nav.css';

const failure = (code:string) => code==='update_required'?'Reabra o Next para carregar a atualização de conversas e memórias.':code==='conversation_busy'?'Esta conversa já tem uma resposta em andamento.':
  code==='access_denied'||code==='unauthorized'?'Seu acesso à Nav precisa ser verificado.':
  code==='provider_limit'||code==='rate_limited'?'Limite de chamadas atingido. Tente novamente em instantes.':
  code==='draft_conflict'?'O rascunho foi alterado em outra sessão. Seu texto foi preservado aqui.':code==='duplicate_record'?'Já existe um registro com esse nome.':
  'Não foi possível conectar à Nav. Verifique se o next-backend está em execução.';

type RunPhase='sending'|'waiting'|'active';
const phaseLabel=(phase?:RunPhase)=>phase==='sending'?'Enviando mensagem…':phase==='waiting'?'Na fila…':phase==='active'?'Preparando resposta…':'Aguardando resposta…';

export function NavMessages({ messages, pending = false, phase, freshRequestId, memoryStates={}, canPublishOffice=false, onMemory }: { messages: readonly NavMessage[]; pending?: boolean; phase?:RunPhase; freshRequestId?:string;memoryStates?:Record<string,{status:string;confirmed:boolean}>;canPublishOffice?:boolean;onMemory?(id:string,action:'confirm'|'forget'):Promise<void> }) {
  return <div className="nav-message-list">{messages.map(message => <article key={message.requestId?`${message.role}:${message.requestId}`:message.id} className={`nav-message nav-message-${message.role}${message.role==='assistant'&&message.requestId===freshRequestId?' is-new-reply':''}`}>
    <h3>{message.role === 'user' ? 'Você' : 'Nav'}</h3><div className="nav-message-text">{message.text}</div>
    {message.reply?.handoff && <details className="nav-handoff"><summary>Rascunho para {message.reply.handoff.recipientName} · não enviado</summary><div className="nav-message-text">{message.reply.handoff.summary}</div></details>}
    {message.reply?.memorySuggestions?.map(item=><MemorySuggestion key={item.id} item={item} state={memoryStates[item.id]} canPublishOffice={canPublishOffice} onAction={onMemory}/>)}
  </article>)}{pending && <article className="nav-message nav-message-assistant nav-message-pending"><h3>Nav</h3><span className="nav-typing" data-phase={phase} role="status"><span className="sr-only">{phaseLabel(phase)}</span><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" /></span></article>}</div>;
}

function MemorySuggestion({item,state,onAction,canPublishOffice}:{item:{id:string;content:string;scope?:'personal'|'organization'};canPublishOffice:boolean;state?:{status:string;confirmed:boolean};onAction?(id:string,action:'confirm'|'forget'):Promise<void>}){
 const [busy,setBusy]=useState(false);if(state?.status==='inactive')return null;
 return <div className="nav-memory-suggestion"><p>{item.content}</p>{state?.confirmed?<small>Memória guardada</small>:<div>{(item.scope!=='organization'||canPublishOffice)?<Button className="w-auto whitespace-nowrap" disabled={busy} onClick={()=>{setBusy(true);void onAction?.(item.id,'confirm').finally(()=>setBusy(false));}}>{item.scope==='organization'?'Publicar':'Guardar na memória'}</Button>:<small>Aguardando um treinador</small>}<Button className="w-auto whitespace-nowrap" variant="text" disabled={busy} onClick={()=>{setBusy(true);void onAction?.(item.id,'forget').finally(()=>setBusy(false));}}>Descartar</Button></div>}</div>;
}

export function NavWorkspace({ profile, visible, children }: { profile: UserProfile; visible: boolean; children: ReactNode }) {
  const nav=useMemo<NavBridge>(()=>{const unavailable=async()=>({ok:false as const,code:window.next?.nav?'update_required':'unavailable'});return {list:unavailable,get:unavailable,submit:unavailable,status:unavailable,inactivate:unavailable,folders:unavailable,saveFolder:unavailable,deleteFolder:unavailable,saveWorkspace:unavailable,memories:unavailable,saveMemory:unavailable,setMemory:unavailable,getMemory:unavailable,...window.next?.nav};},[]);
  const [session, dispatch] = useReducer(navReducer, undefined, () => createNavSession(crypto.randomUUID()));
  const [memoriesOpen,setMemoriesOpen]=useState(()=>location.hash.startsWith('#/inicio/memorias')),[memoryStates,setMemoryStates]=useState<Record<string,{status:string;confirmed:boolean}>>({});
  const [foldersCursor,setFoldersCursor]=useState<string|null>(null);
  const [draftTick,setDraftTick]=useState(0);
  const savedDrafts=useRef(new Map<string,string>()),draftSaving=useRef(new Set<string>()),failedDrafts=useRef(new Map<string,string>());
  const deleting=useRef(new Set<string>());
  const [deletingChats,setDeletingChats]=useState<ReadonlySet<string>>(new Set());
  const [deletingFolders,setDeletingFolders]=useState<ReadonlySet<string>>(new Set());
  const writes=useRef(new Map<string,Promise<unknown>>());
  const [narrow, setNarrow] = useState(() => !matchMedia('(min-width: 900px)').matches);
  const [panelOpen, setPanelOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const [connection, setConnection] = useState('Conectando');
  const [notice, setNotice] = useState<string|null>(null);
  const [nextCursor, setNextCursor] = useState<string|null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyRequest, setHistoryRequest] = useState(0);
  const historyRetry=useRef(0);
  const { play } = useExperience();
  const [phases,setPhases]=useState<Record<string,{requestId:string;phase:RunPhase}>>({});
  const [pulse,setPulse]=useState<{id:string;requestId:string;state:'success'|'error'}|null>(null);
  const [composerFocused,setComposerFocused]=useState(false);
  const feedback=useRef(new NavFeedbackTracker());
  const pulseTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const visibleNow=useRef(visible);visibleNow.current=visible&&!memoriesOpen;
  const history = useRef<HTMLDivElement>(null);
  const panelTrigger = useRef<HTMLButtonElement>(null);
  const olderRequest=useRef<object|null>(null);
  const historyGeneration=useRef(0);
  const scrollPosition=useRef(0);
  const followLatest=useRef(true);
  const restoreHistory=useRef<{id:string;height:number;top:number}|null>(null);
  const latest = useRef(session); latest.current=session;
  const live = useRef(true);
  const submitting = useRef(new Set<string>());
  const watching = useRef(new Set<string>());
  useEffect(()=>{const update=()=>setMemoriesOpen(location.hash.startsWith('#/inicio/memorias'));window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
  const active = session.conversations.find(chat => chat.id === session.activeId)!;
  async function persistWorkspace(id:string,input:{folderId?:string|null;draft?:string}){
    const previous=writes.current.get(id)??Promise.resolve();
    const operation=previous.catch(()=>{}).then(()=>nav.saveWorkspace({conversationId:id,...input,...(input.draft!==undefined?{previousDraft:savedDrafts.current.get(id)??''}:{})}));
    writes.current.set(id,operation);const response=await operation;
    if(live.current&&response.ok){if(input.draft!==undefined)savedDrafts.current.set(id,response.data.draft);dispatch({type:'workspace-saved',id,folderId:response.data.folderId});}
    if(writes.current.get(id)===operation)writes.current.delete(id);return response;
  }
  const loadFolders=async(after?:string)=>{const response=await nav.folders(after?{after}:undefined);if(!live.current)return;if(response.ok){dispatch({type:'folders-loaded',items:response.data.items});setFoldersCursor(response.data.nextCursor);}else setNotice(failure(response.code));};
  const loadFolderOptions=useCallback(async(search:string,offset:number)=>{const response=await nav.folders({search,offset});if(!response.ok)throw new Error('Não foi possível carregar as pastas.');if(live.current)dispatch({type:'folders-loaded',items:response.data.items});return {options:response.data.items.map(item=>({value:item.id,label:item.name})),nextOffset:response.data.nextOffset??null};},[nav]);
  const rememberState=(record:MemoryRecord)=>setMemoryStates(previous=>({...previous,[record.id]:{status:record.status,confirmed:record.confirmed}}));
  const memoryAction=async(id:string,action:'confirm'|'forget')=>{const response=await nav.setMemory({id,action});if(!live.current)return;if(response.ok){rememberState(response.data);play('success');}else{setNotice(failure(response.code));play('error');}};
  const saveFolder=async(id:string,name:string)=>{const response=await nav.saveFolder({id,name});if(!live.current)return 'A sessão foi encerrada.';if(!response.ok){play('error');return failure(response.code);}dispatch({type:'create-folder',id:response.data.id,name:response.data.name});play('success');return null;};
  const moveConversation=async(id:string,folderId:string|null)=>{const response=await persistWorkspace(id,{folderId});if(!response.ok){play('error');return failure(response.code);}play('success');return null;};
  const loadList = async (after?:string) => {
    const response=await nav.list(after?{after}:undefined);
    if(!live.current)return;
    if(response.ok){dispatch({type:'hydrate',page:response.data});setNextCursor(response.data.nextCursor);setConnection('Conectado');setNotice(null);}
    else {setConnection('Indisponível');setNotice(failure(response.code));}
  };
  useEffect(()=>{
    live.current=true;void loadList();void loadFolders();
    return ()=>{live.current=false;if(pulseTimer.current)clearTimeout(pulseTimer.current);};
  },[]);
  useEffect(() => {
    const query = matchMedia('(min-width: 900px)');
    const update = () => { setNarrow(!query.matches); if (!query.matches) setPanelOpen(false); };
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(()=>{
    const retry=historyRetry.current!==historyRequest;historyRetry.current=historyRequest;
    // Persistence acknowledgements do not invalidate messages already owned by this session.
    if(!active.remote||active.loaded&&!retry){setLoadingHistory(false);return;}
    let cancelled=false;
    setLoadingHistory(true);
    void nav.get({conversationId:active.id}).then(response=>{
      if(cancelled||!live.current)return;
      if(response.ok){savedDrafts.current.set(active.id,response.data.draft??'');failedDrafts.current.delete(active.id);setMemoryStates(previous=>({...previous,...Object.fromEntries((response.data.memoryStates??[]).map(item=>[item.id,{status:item.status,confirmed:item.confirmed}]))}));dispatch({type:'loaded',detail:response.data});setNotice(null);}
      else setNotice(failure(response.code));
    }).finally(()=>{if(!cancelled&&live.current)setLoadingHistory(false);});
    return ()=>{cancelled=true;};
  },[active.id,active.remote,active.loaded,historyRequest]);
  async function flushDraft(id:string){
    const chat=latest.current.conversations.find(item=>item.id===id);
    if(!chat||deleting.current.has(id)||chat.pending||chat.remote&&!chat.loaded||draftSaving.current.has(id)||chat.draft===(savedDrafts.current.get(id)??'')||failedDrafts.current.get(id)===chat.draft)return;
    draftSaving.current.add(id);try{const response=await persistWorkspace(id,{draft:chat.draft});if(live.current&&!response.ok){failedDrafts.current.set(id,chat.draft);setNotice(failure(response.code));}else failedDrafts.current.delete(id);}finally{draftSaving.current.delete(id);if(live.current)setDraftTick(value=>value+1);}
  }
  useEffect(()=>{const timer=setTimeout(()=>void flushDraft(active.id),800);return()=>clearTimeout(timer);},[active.id,active.draft,active.pending,active.loaded,draftTick]);
  const signal=(id:string,requestId:string,cue:'reply'|'error')=>{
    play(cue);
    if(id!==latest.current.activeId||!visibleNow.current)return;
    if(pulseTimer.current)clearTimeout(pulseTimer.current);
    setPulse({id,requestId,state:cue==='reply'?'success':'error'});
    pulseTimer.current=setTimeout(()=>{if(live.current)setPulse(null);},1400);
  };
  useEffect(()=>{setPulse(null);if(pulseTimer.current)clearTimeout(pulseTimer.current);},[active.id,visible]);
  const receive = (id:string,run:NavRun) => {
    const chat=latest.current.conversations.find(item=>item.id===id);
    if(!chat||chat.status!=='active'||chat.pending!==run.requestId)return;
    if(run.status!=='completed'&&run.status!=='failed'){
      if(run.status==='waiting'||run.status==='active')setPhases(previous=>{
        const phase=run.status as RunPhase;
        return previous[id]?.requestId===run.requestId&&previous[id]?.phase===phase?previous:{...previous,[id]:{requestId:run.requestId,phase}};
      });
      dispatch({type:'error',id,error:null});return;
    }
    const cue=feedback.current.completion(chat,run);
    setPhases(previous=>{const next={...previous};delete next[id];return next;});
    if(run.result)dispatch({type:'received',id,requestId:run.requestId,text:run.result.text,reply:run.result.reply});
    else dispatch({type:'pending',id,requestId:null,error:'Não consegui concluir esta resposta. Você pode enviar uma nova mensagem.'});
    setConnection('Conectado');if(cue)signal(id,run.requestId,cue);
  };
  const pendingKey=session.conversations.filter(chat=>chat.pending&&chat.status==='active').map(chat=>chat.id+':'+chat.pending).join('|');
  useEffect(()=>{
    for(const chat of latest.current.conversations.filter(item=>item.pending&&item.status==='active')){
      const id=chat.id,requestId=chat.pending!,key=id+':'+requestId;
      if(watching.current.has(key))continue;
      watching.current.add(key);
      void (async()=>{
        // Read a real active snapshot before switching to the completion wait.
        let processing=false;
        while(live.current&&latest.current.conversations.some(item=>item.id===id&&item.pending===requestId&&item.status==='active')){
          if(submitting.current.has(id)){await new Promise(resolve=>setTimeout(resolve,100));continue;}
          const response=await nav.status({conversationId:id,requestId,wait:processing});
          if(!live.current||latest.current.conversations.find(item=>item.id===id)?.pending!==requestId)return;
          if(response.ok){
            receive(id,response.data);processing=response.data.status==='active';
            if(response.data.status==='completed'||response.data.status==='failed')return;
          }else{dispatch({type:'error',id,error:failure(response.code)});setConnection('Indisponível');if(feedback.current.connectionFailure(id,requestId))signal(id,requestId,'error');}
          await new Promise(resolve=>setTimeout(resolve,response.ok?(processing?150:750):1200));
        }
      })().finally(()=>watching.current.delete(key));
    }
  },[pendingKey]);

  useLayoutEffect(()=>{
    historyGeneration.current++;olderRequest.current=null;restoreHistory.current=null;followLatest.current=true;
  },[active.id]);
  useLayoutEffect(()=>{
    const element=history.current;if(!element||!visible)return;
    const anchor=restoreHistory.current;
    if(anchor?.id===active.id){
      element.scrollTop=anchor.top+element.scrollHeight-anchor.height;
      restoreHistory.current=null;
    }else if(followLatest.current)element.scrollTop=element.scrollHeight;
    scrollPosition.current=element.scrollTop;
    followLatest.current=element.scrollHeight-element.clientHeight-element.scrollTop<=96;
  },[active.id,active.messages,visible]);
  const closePanel = () => { setPanelOpen(false); requestAnimationFrame(() => panelTrigger.current?.focus()); };
  const newConversation = () => { if(!active.messages.length&&!active.draft.trim())return;const id=crypto.randomUUID();dispatch({ type: 'create-conversation', id });void persistWorkspace(id,{}).then(response=>{if(live.current&&!response.ok)setNotice(failure(response.code));}); if (narrow) setPanelOpen(false); setFocusRequest(current => current + 1); play('tap'); };
  const submit = async(id:string,requestId:string,message:string)=>{
    if(submitting.current.has(id))return;
    submitting.current.add(id);
    feedback.current.retry(id,requestId);setPulse(null);
    setPhases(previous=>({...previous,[id]:{requestId,phase:'sending'}}));
    dispatch({type:'error',id,error:null});
    await writes.current.get(id)?.catch(()=>{});
    const response=await nav.submit({conversationId:id,requestId,message});
    submitting.current.delete(id);
    if(!live.current)return;
    if(response.ok){savedDrafts.current.set(id,'');setConnection('Conectado');setNotice(null);receive(id,response.data);}
    else {
      dispatch({type:'error',id,error:failure(response.code)});setConnection('Indisponível');if(feedback.current.connectionFailure(id,requestId))signal(id,requestId,'error');
      // The request keeps its ID: retries recover a committed response instead of generating twice.
    }
  };
  const send = () => {
    if(!active.draft.trim()||active.pending||submitting.current.has(active.id)||loadingHistory||deleting.current.has(active.id))return;
    const requestId=crypto.randomUUID(),message=active.draft.trim();
    dispatch({type:'send',messageId:requestId});dispatch({type:'pending',id:active.id,requestId});
    play('submit');void submit(active.id,requestId,message);
  };
  const listDispatch = (action:NavAction)=>{
    if(action.type!=='inactivate'){dispatch(action);return;}
    if(deleting.current.has(action.id))return;
    const target=session.conversations.find(chat=>chat.id===action.id);
    if(target?.pending){setNotice('Aguarde a resposta antes de excluir esta conversa.');return;}
    if(!target?.remote && !target?.messages.length){dispatch(action);return;}
    deleting.current.add(action.id);setDeletingChats(new Set(deleting.current));play('submit');
    void (async()=>{await writes.current.get(action.id)?.catch(()=>{});return nav.inactivate({conversationId:action.id});})().then(response=>{
      if(!live.current)return;
      if(response.ok){dispatch(action);play('success');}else {setNotice(failure(response.code));play('error');}
    }).catch(()=>{if(live.current){setNotice('Não foi possível excluir a conversa.');play('error');}}).finally(()=>{deleting.current.delete(action.id);if(live.current)setDeletingChats(new Set(deleting.current));});
  };
  const older = async()=>{
    if(!active.beforeTurn||loadingHistory||olderRequest.current||deleting.current.has(active.id))return;
    const token={},id=active.id,generation=historyGeneration.current;
    olderRequest.current=token;setLoadingHistory(true);
    try{
      const response=await nav.get({conversationId:id,beforeTurn:active.beforeTurn});
      if(!live.current||historyGeneration.current!==generation||latest.current.activeId!==id)return;
      if(response.ok){
        const element=history.current;
        if(element)restoreHistory.current={id,height:element.scrollHeight,top:element.scrollTop};
        setMemoryStates(previous=>({...previous,...Object.fromEntries((response.data.memoryStates??[]).map(item=>[item.id,{status:item.status,confirmed:item.confirmed}]))}));
        dispatch({type:'loaded',detail:response.data,older:true});
      }else setNotice(failure(response.code));
    }finally{
      if(olderRequest.current===token){olderRequest.current=null;if(live.current)setLoadingHistory(false);}
    }
  };
  const historyScroll=()=>{
    const top=history.current?.scrollTop??0,previous=scrollPosition.current;
    scrollPosition.current=top;
    const element=history.current;
    followLatest.current=!!element&&element.scrollHeight-element.clientHeight-top<=96;
    if(top<previous&&top<=96)void older();
  };
  useEffect(()=>{
    const element=history.current;if(!element||!visible||!active.beforeTurn||loadingHistory)return;
    const fill=()=>{if(element.scrollHeight<=element.clientHeight)void older();};
    const observer=new ResizeObserver(fill);observer.observe(element);fill();
    return()=>observer.disconnect();
  },[active.id,active.beforeTurn,loadingHistory,visible]);
  const deleteFolder=async(id:string):Promise<string|null>=>{
    const members=latest.current.conversations.filter(chat=>chat.folderId===id&&chat.status==='active');
    if(members.some(chat=>chat.pending))return 'Aguarde as respostas em andamento antes de excluir a pasta.';
    if(deletingFolders.has(id)||members.some(chat=>deleting.current.has(chat.id)))return 'Esta exclusão já está em andamento.';
    for(const chat of members)deleting.current.add(chat.id);
    setDeletingChats(new Set(deleting.current));setDeletingFolders(previous=>new Set([...previous,id]));play('submit');
    try{
      await Promise.all(members.map(chat=>writes.current.get(chat.id)?.catch(()=>{})));
      const response=await nav.deleteFolder({id});
      if(!live.current)return 'A sessão foi encerrada.';
      if(!response.ok){play('error');return failure(response.code);}
      dispatch({type:'delete-folder',id,fallbackId:crypto.randomUUID()});play('success');return null;
    }catch{if(live.current)play('error');return 'Não foi possível excluir a pasta.';}
    finally{for(const chat of members)deleting.current.delete(chat.id);if(live.current){setDeletingChats(new Set(deleting.current));setDeletingFolders(previous=>new Set([...previous].filter(value=>value!==id)));}}
  };
  const phase=phases[active.id]?.requestId===active.pending?phases[active.id]?.phase:undefined;
  const currentPulse=pulse?.id===active.id?pulse:null;
  const cubeState=currentPulse?.state??(active.pending&&!active.error?(phase==='active'?'thinking':'attentive'):composerFocused?'attentive':'idle');
  const panelToggle=<IconButton ref={panelTrigger} label={panelOpen?'Recolher painel de conversas':'Mostrar conversas'} icon="panel-open" aria-expanded={panelOpen} aria-controls="nav-conversations-panel" onClick={()=>setPanelOpen(current=>!current)} />;
  return <><section className={`nav-workspace ${panelOpen ? 'has-conversations' : ''}`} hidden={!visible||memoriesOpen} aria-label="Nav">
    <div className="nav-atmosphere" aria-hidden="true"><div className="nav-background-cube"><NeuralField state={cubeState} /><div className="nav-black-veil" /></div></div>
    <div className="nav-main" inert={narrow && panelOpen}>
      <header className="nav-heading"><div className="nav-identity"><h1>Nav</h1><span className="nav-connection">{connection}</span></div><div className="nav-view-actions">{children}{!(narrow&&panelOpen)&&panelToggle}</div></header>
      <div className="nav-history-region">
      <div className="nav-conversation-body" ref={history} onScroll={historyScroll} role="region" aria-label="Histórico da conversa" tabIndex={0} aria-busy={loadingHistory||deletingChats.has(active.id)} data-deleting={deletingChats.has(active.id)||undefined}>
        <div className="nav-history-content" inert={deletingChats.has(active.id)}>
        {loadingHistory&&active.messages.length>0&&<div className="nav-history-loading"><SkeletonGroup label="Carregando mensagens anteriores"><Skeleton width="28%"/><Skeleton width="42%"/></SkeletonGroup></div>}
        {active.messages.length ? <NavMessages messages={active.messages} pending={!!active.pending&&!active.error} phase={phase} freshRequestId={currentPulse?.requestId} memoryStates={memoryStates} canPublishOffice={canTrainNav(profile)} onMemory={memoryAction} /> : <div className="nav-empty"><h2>Olá, {firstName(profile.name)}.</h2><p>Por onde começamos?</p></div>}
        </div>
      </div>
        {deletingChats.has(active.id)&&<div className="nav-deleting-overlay" role="status"><span>Excluindo… <Icon name="refresh" className="nav-deleting-spinner"/></span></div>}
      </div>
      <div className="nav-writing-area"><NavComposer value={active.draft} onChange={text => dispatch({ type: 'draft', text })} onSend={send} focusRequest={focusRequest} busy={!!active.pending||loadingHistory||deletingChats.has(active.id)} onFocus={()=>setComposerFocused(true)} onBlur={()=>{setComposerFocused(false);void flushDraft(active.id);}} />
        {(active.error||notice) && <p className="nav-session-notice" role="alert">{active.error||notice} {active.error&&active.pending&&<button type="button" className="nav-text-action" onClick={()=>{const message=active.messages.find(item=>item.requestId===active.pending&&item.role==='user');if(message)void submit(active.id,active.pending!,message.text);}}>Tentar novamente</button>}{!active.pending&&<button type="button" className="nav-text-action" onClick={()=>{void loadList();setHistoryRequest(current=>current+1);}}>Reconectar</button>}</p>}
      </div>
    </div>
    <div id="nav-conversations-panel" className={`nav-conversations-panel ${panelOpen ? 'is-open' : ''}`} aria-hidden={!panelOpen} inert={!panelOpen}>
      <NavConversationList deletingChats={deletingChats} deletingFolders={deletingFolders} loadFolderOptions={loadFolderOptions} saveFolder={saveFolder} moveConversation={moveConversation} onMemories={()=>{setMemoriesOpen(true);location.hash='#/inicio/memorias';play('tap');}} moreFolders={foldersCursor?<Button variant="text" onClick={()=>void loadFolders(foldersCursor)}>Mais pastas</Button>:undefined} deleteFolder={deleteFolder} navigationControl={narrow&&panelOpen?panelToggle:undefined} active={panelOpen && visible} modal={narrow} onSelectConversation={() => { if (narrow) closePanel(); }} session={session} dispatch={listDispatch} onNewConversation={newConversation} onClose={closePanel} />
      {panelOpen&&nextCursor&&<button type="button" className="nav-text-action" onClick={()=>void loadList(nextCursor)}>Mais conversas</button>}
    </div>
  </section>
    <NavMemories open={memoriesOpen&&visible} profile={profile} onClose={()=>{setMemoriesOpen(false);location.hash='#/inicio';}} nav={nav} onChange={rememberState}/>
  </>;
}
