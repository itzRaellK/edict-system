import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { firstName, type UserProfile } from '../../../shared/profile';
import type { NavBridge, NavRun } from '../../../shared/nav';
import { NavFeedbackTracker } from '../../../shared/nav-feedback';
import { createNavSession, navReducer, type NavAction, type NavMessage } from '../../../shared/nav-workspace';
import { NeuralField } from '../NeuralField';
import { IconButton } from '../../design-system/primitives';
import { NavComposer } from './NavComposer';
import { NavConversationList } from './NavConversationList';
import { useExperience } from '../../feedback/ExperienceProvider';
import './nav.css';

const failure = (code:string) => code==='conversation_busy'?'Esta conversa já tem uma resposta em andamento.':
  code==='access_denied'||code==='unauthorized'?'Seu acesso à Nav precisa ser verificado.':
  code==='provider_limit'||code==='rate_limited'?'Limite de chamadas atingido. Tente novamente em instantes.':
  'Não foi possível conectar à Nav. Verifique se o next-backend está em execução.';

type RunPhase='sending'|'waiting'|'active';
const phaseLabel=(phase?:RunPhase)=>phase==='sending'?'Enviando mensagem…':phase==='waiting'?'Na fila…':phase==='active'?'Preparando resposta…':'Aguardando resposta…';

export function NavMessages({ messages, pending = false, phase, freshRequestId }: { messages: readonly NavMessage[]; pending?: boolean; phase?:RunPhase; freshRequestId?:string }) {
  return <div className="nav-message-list">{messages.map(message => <article key={message.requestId?`${message.role}:${message.requestId}`:message.id} className={`nav-message nav-message-${message.role}${message.role==='assistant'&&message.requestId===freshRequestId?' is-new-reply':''}`}>
    <h3>{message.role === 'user' ? 'Você' : 'Nav'}</h3><div className="nav-message-text">{message.text}</div>
    {message.reply?.handoff && <details className="nav-handoff"><summary>Rascunho para {message.reply.handoff.recipientName} · não enviado</summary><div className="nav-message-text">{message.reply.handoff.summary}</div></details>}
  </article>)}{pending && <article className="nav-message nav-message-assistant nav-message-pending"><h3>Nav</h3><span className="nav-typing" data-phase={phase} role="status"><span className="sr-only">{phaseLabel(phase)}</span><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" /></span></article>}</div>;
}

export function NavWorkspace({ profile, visible, children }: { profile: UserProfile; visible: boolean; children: ReactNode }) {
  const unavailable=async()=>({ok:false as const,code:'unavailable'});
  const nav:NavBridge=window.next?.nav??{list:unavailable,get:unavailable,submit:unavailable,status:unavailable,inactivate:unavailable};
  const [session, dispatch] = useReducer(navReducer, undefined, () => createNavSession(crypto.randomUUID()));
  const [narrow, setNarrow] = useState(() => !matchMedia('(min-width: 900px)').matches);
  const [panelOpen, setPanelOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const [connection, setConnection] = useState('Conectando');
  const [notice, setNotice] = useState<string|null>(null);
  const [nextCursor, setNextCursor] = useState<string|null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyRequest, setHistoryRequest] = useState(0);
  const { play } = useExperience();
  const [phases,setPhases]=useState<Record<string,{requestId:string;phase:RunPhase}>>({});
  const [pulse,setPulse]=useState<{id:string;requestId:string;state:'success'|'error'}|null>(null);
  const [composerFocused,setComposerFocused]=useState(false);
  const feedback=useRef(new NavFeedbackTracker());
  const pulseTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const visibleNow=useRef(visible);visibleNow.current=visible;
  const history = useRef<HTMLDivElement>(null);
  const panelTrigger = useRef<HTMLButtonElement>(null);
  const latest = useRef(session); latest.current=session;
  const live = useRef(true);
  const submitting = useRef(new Set<string>());
  const watching = useRef(new Set<string>());
  const active = session.conversations.find(chat => chat.id === session.activeId)!;
  const loadList = async (after?:string) => {
    const response=await nav.list(after?{after}:undefined);
    if(!live.current)return;
    if(response.ok){dispatch({type:'hydrate',page:response.data});setNextCursor(response.data.nextCursor);setConnection('Conectado');setNotice(null);}
    else {setConnection('Indisponível');setNotice(failure(response.code));}
  };
  useEffect(()=>{
    live.current=true;void loadList();
    return ()=>{live.current=false;if(pulseTimer.current)clearTimeout(pulseTimer.current);};
  },[]);
  useEffect(() => {
    const query = matchMedia('(min-width: 900px)');
    const update = () => { setNarrow(!query.matches); if (!query.matches) setPanelOpen(false); };
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(()=>{
    if(!active.remote)return;
    let cancelled=false;
    setLoadingHistory(true);
    void nav.get({conversationId:active.id}).then(response=>{
      if(cancelled||!live.current)return;
      if(response.ok){dispatch({type:'loaded',detail:response.data});setNotice(null);}
      else setNotice(failure(response.code));
    }).finally(()=>{if(!cancelled&&live.current)setLoadingHistory(false);});
    return ()=>{cancelled=true;};
  },[active.id,active.remote,historyRequest]);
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
        while(live.current&&latest.current.conversations.some(item=>item.id===id&&item.pending===requestId&&item.status==='active')){
          if(submitting.current.has(id)){await new Promise(resolve=>setTimeout(resolve,100));continue;}
          const response=await nav.status({conversationId:id,requestId});
          if(!live.current||latest.current.conversations.find(item=>item.id===id)?.pending!==requestId)return;
          if(response.ok){
            receive(id,response.data);
            if(response.data.status==='completed'||response.data.status==='failed')return;
          }else{dispatch({type:'error',id,error:failure(response.code)});setConnection('Indisponível');if(feedback.current.connectionFailure(id,requestId))signal(id,requestId,'error');}
          await new Promise(resolve=>setTimeout(resolve,response.ok?150:1200));
        }
      })().finally(()=>watching.current.delete(key));
    }
  },[pendingKey]);

  useEffect(() => {
    if (visible) history.current?.scrollTo({ top: history.current.scrollHeight,behavior:'smooth' });
  }, [active.id, active.messages.length]);
  const closePanel = () => { setPanelOpen(false); requestAnimationFrame(() => panelTrigger.current?.focus()); };
  const newConversation = () => { dispatch({ type: 'create-conversation', id: crypto.randomUUID() }); if (narrow) setPanelOpen(false); setFocusRequest(current => current + 1); play('tap'); };
  const submit = async(id:string,requestId:string,message:string)=>{
    if(submitting.current.has(id))return;
    submitting.current.add(id);
    feedback.current.retry(id,requestId);setPulse(null);
    setPhases(previous=>({...previous,[id]:{requestId,phase:'sending'}}));
    dispatch({type:'error',id,error:null});
    const response=await nav.submit({conversationId:id,requestId,message});
    submitting.current.delete(id);
    if(!live.current)return;
    if(response.ok){setConnection('Conectado');setNotice(null);receive(id,response.data);}
    else {
      dispatch({type:'error',id,error:failure(response.code)});setConnection('Indisponível');if(feedback.current.connectionFailure(id,requestId))signal(id,requestId,'error');
      // The request keeps its ID: retries recover a committed response instead of generating twice.
    }
  };
  const send = () => {
    if(!active.draft.trim()||active.pending||submitting.current.has(active.id)||loadingHistory)return;
    const requestId=crypto.randomUUID(),message=active.draft.trim();
    dispatch({type:'send',messageId:requestId});dispatch({type:'pending',id:active.id,requestId});
    play('submit');void submit(active.id,requestId,message);
  };
  const listDispatch = (action:NavAction)=>{
    if(action.type!=='inactivate'){dispatch(action);return;}
    const target=session.conversations.find(chat=>chat.id===action.id);
    if(target?.pending){setNotice('Aguarde a resposta antes de excluir esta conversa.');return;}
    if(!target?.remote && !target?.messages.length){dispatch(action);return;}
    void nav.inactivate({conversationId:action.id}).then(response=>{
      if(!live.current)return;
      if(response.ok)dispatch(action);else {setNotice(failure(response.code));play('error');}
    });
  };
  const older = async()=>{
    if(!active.beforeTurn||loadingHistory)return;
    const previousHeight=history.current?.scrollHeight??0;setLoadingHistory(true);
    const response=await nav.get({conversationId:active.id,beforeTurn:active.beforeTurn});
    if(!live.current)return;
    if(response.ok){dispatch({type:'loaded',detail:response.data,older:true});requestAnimationFrame(()=>{if(history.current)history.current.scrollTop=history.current.scrollHeight-previousHeight;});}
    else setNotice(failure(response.code));
    setLoadingHistory(false);
  };
  const deleteFolder=async(id:string):Promise<string|null>=>{
    const members=latest.current.conversations.filter(chat=>chat.folderId===id&&chat.status==='active');
    if(members.some(chat=>chat.pending))return 'Aguarde as respostas em andamento antes de excluir a pasta.';
    const conversationIds=members.filter(chat=>chat.remote||chat.messages.length>0).map(chat=>chat.id);
    if(conversationIds.length){
      const response=await nav.inactivate({conversationIds});
      if(!live.current)return 'A sessão foi encerrada.';
      if(!response.ok){play('error');return failure(response.code);}
    }
    dispatch({type:'delete-folder',id,fallbackId:crypto.randomUUID()});play('success');return null;
  };
  const phase=phases[active.id]?.requestId===active.pending?phases[active.id]?.phase:undefined;
  const currentPulse=pulse?.id===active.id?pulse:null;
  const cubeState=currentPulse?.state??(active.pending&&!active.error?(phase==='active'?'thinking':'attentive'):composerFocused?'attentive':'idle');
  const panelToggle=<IconButton ref={panelTrigger} label={panelOpen?'Recolher painel de conversas':'Mostrar conversas'} icon="panel-open" aria-expanded={panelOpen} aria-controls="nav-conversations-panel" onClick={()=>setPanelOpen(current=>!current)} />;
  return <section className={`nav-workspace ${panelOpen ? 'has-conversations' : ''}`} hidden={!visible} aria-label="Nav">
    <div className="nav-atmosphere" aria-hidden="true"><div className="nav-background-cube"><NeuralField state={cubeState} /><div className="nav-black-veil" /></div></div>
    <div className="nav-main" inert={narrow && panelOpen}>
      <header className="nav-heading"><div className="nav-identity"><h1>Nav</h1><span className="nav-connection">{connection}</span></div><div className="nav-view-actions">{children}{!(narrow&&panelOpen)&&panelToggle}</div></header>
      <div className="nav-conversation-body" ref={history} role="region" aria-label="Histórico da conversa" tabIndex={0} aria-busy={loadingHistory}>
        {active.beforeTurn && <button type="button" className="nav-text-action" disabled={loadingHistory} onClick={()=>void older()}>Mensagens anteriores</button>}
        {active.messages.length ? <NavMessages messages={active.messages} pending={!!active.pending&&!active.error} phase={phase} freshRequestId={currentPulse?.requestId} /> : <div className="nav-empty"><h2>Olá, {firstName(profile.name)}.</h2><p>Por onde começamos?</p></div>}
      </div>
      <div className="nav-writing-area"><NavComposer value={active.draft} onChange={text => dispatch({ type: 'draft', text })} onSend={send} focusRequest={focusRequest} busy={!!active.pending||loadingHistory} onFocus={()=>setComposerFocused(true)} onBlur={()=>setComposerFocused(false)} />
        {(active.error||notice) && <p className="nav-session-notice" role="alert">{active.error||notice} {active.error&&active.pending&&<button type="button" className="nav-text-action" onClick={()=>{const message=active.messages.find(item=>item.requestId===active.pending&&item.role==='user');if(message)void submit(active.id,active.pending!,message.text);}}>Tentar novamente</button>}{!active.pending&&<button type="button" className="nav-text-action" onClick={()=>{void loadList();setHistoryRequest(current=>current+1);}}>Reconectar</button>}</p>}
      </div>
    </div>
    <div id="nav-conversations-panel" className={`nav-conversations-panel ${panelOpen ? 'is-open' : ''}`} aria-hidden={!panelOpen} inert={!panelOpen}>
      <NavConversationList deleteFolder={deleteFolder} navigationControl={narrow&&panelOpen?panelToggle:undefined} active={panelOpen && visible} modal={narrow} onSelectConversation={() => { if (narrow) closePanel(); }} session={session} dispatch={listDispatch} onNewConversation={newConversation} onClose={closePanel} />
      {panelOpen&&nextCursor&&<button type="button" className="nav-text-action" onClick={()=>void loadList(nextCursor)}>Mais conversas</button>}
    </div>
  </section>;
}
