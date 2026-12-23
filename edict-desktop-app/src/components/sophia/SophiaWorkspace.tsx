import { SophiaDocumentCards } from './SophiaDocumentCards';
import { clientFileProblem } from '../../../shared/client-documents';
import { Fragment, useCallback, useMemo, useEffect, useLayoutEffect, useReducer, useRef, useState, lazy, Suspense, type ReactNode } from 'react';
import { firstName, type UserProfile } from '../../../shared/profile';
import type { SophiaBridge, SophiaRun, SophiaProgress, MemoryRecord, SophiaDocument, RecordChangeDecision, SophiaProviders } from '../../../shared/sophia';
import { SophiaFeedbackTracker } from '../../../shared/sophia-feedback';
import { createSophiaSession, elapsedTime, messagesInTimeline, sophiaReducer, type SophiaAction, type SophiaMessage } from '../../../shared/sophia-workspace';
import { OrbBackdrop } from '../OrbBackdrop';
import { orbStateByProgress } from '../../ambient/sophiaOrbState';
import { Skeleton, SkeletonGroup } from '../Skeleton';
import { SophiaHistorySkeleton } from './SophiaHistorySkeleton';
import { PleadingNoticeCard } from './PleadingNoticeCard';
import { NOTIFICATIONS_EVENT } from '../notifications/useNotifications';
import { Icon } from '../Icon';
import { Button} from '../../design-system/primitives';
import { SophiaMemories } from './SophiaMemories';
import { useSessionCache } from '../data/session-cache';
import { PreparedFiles } from './PreparedFiles';
import { downloadFile } from '../documents/download';
import { SophiaComposer } from './SophiaComposer';
import { SophiaMessageText } from './SophiaMessageText';
import { RecordChangeCard } from './RecordChangeCard';
import { SophiaConversationList } from './SophiaConversationList';
import { useExperience } from '../../feedback/ExperienceProvider';
import './sophia.css';
import { saveClientDownload, uploads } from '../clients/upload-queue';
import { toast } from '../toast';
import { useVoiceConversation, warmVoice } from '../voice/useVoiceConversation';
import { VoiceOrb } from '../voice/VoiceOrb';
import { VoiceFiles } from '../voice/VoiceFiles';
import { temporaryConversationIds } from './temporary-conversations';
import type { ViewerItem } from '../viewer/FileViewer';
import { VoiceProposalModal } from '../voice/VoiceProposalModal';
import { WakeConsentModal } from '../voice/WakeConsentModal';
import { releaseWakeModel, useWakeWord } from '../voice/wakeWord';

const MESSAGE_FAILURE='Não consegui enviar sua mensagem.';
// Each failure says what did not work; MESSAGE_FAILURE is only for a message the person actually sent.
const failed = (what:string) => (_code:string) => 'Não consegui '+what+'. Tente novamente.';

type RunPhase='sending'|'waiting'|'active'|'background';
const progressLabels:Record<SophiaProgress['stage'],string>={
  preparing:'Analisando o pedido…',
  opening_document:'Abrindo documento…',
  reading_document:'Lendo documento…',
  checking_document:'Conferindo a qualidade…',
  consolidating:'Organizando o que foi encontrado…',
  saving_documents:'Guardando na pasta do cliente…',
  consulting:'Consultando informações…',
  responding:'Preparando a resposta…',
  finishing:'Finalizando a resposta…',
  retrying:'Tentando de novo…',
};
/** The new attempt of a request is silent at first; past 5 s of extra wait in all (fase 3), the person is told once. */
const RETRY_NOTICE_MS=5000;

function SophiaPendingStatus({phase,progress}:{phase?:RunPhase;progress?:SophiaProgress}){
  const label=(progress?.stage==='consulting'&&progress.activity==='record_management'?'Registros do sistema · preparando proposta…':progress&&progressLabels[progress.stage])||
    (phase==='sending'?'Enviando mensagem…':phase==='waiting'?'Na fila…':phase==='active'?'Preparando a resposta…':'Aguardando resposta…');
  const pages=progress?.pages,files=progress?.files;
  const pageStatus=pages&&pages.total>0
    ?(pages.total===1?(pages.completed?'Página concluída':'Página 1 de 1')
      :pages.completed+' de '+pages.total+' páginas '+(progress?.stage==='checking_document'?'conferidas':'lidas'))
    :null;
  return <div className="sophia-run-status" role="status" aria-atomic="true">
    <Icon name="refresh" className="sophia-deleting-spinner" aria-hidden="true"/>
    <span>{label}</span>
    {files&&files.total>1&&<small>Arquivo {files.completed+1} de {files.total}</small>}
    {pageStatus&&<small>{pageStatus}</small>}
  </div>;
}

function RetrievedFiles({files}:{files:SophiaDocument[]}) {
  const {play}=useExperience();
  const [busy,setBusy]=useState<string|null>(null);
  async function download(file:SophiaDocument){
    if(busy)return;
    setBusy(file.id);
    const session=uploads.currentSession();
    const movement=uploads.track({token:crypto.randomUUID(),kind:'download',name:file.name,size:file.bytes});
    try{
      const result=await window.edict?.documents?.download({id:file.id});
      if(session!==uploads.currentSession())return;
      if(!result?.ok)throw new Error(result?.code??'unavailable');
      downloadFile(result.data);
      movement.done();
      play('success');
    }catch{
      if(session!==uploads.currentSession())return;
      movement.fail();
      toast.error('Não consegui baixar o arquivo. Tente novamente.');
      play('error');
    }finally{setBusy(null);}
  }
  return <>
    <ul className="sophia-prepared-files sophia-retrieved-files" aria-label="Documentos encontrados">
      {files.map(file=><li key={file.id}><span>{file.name}</span>
        <Button iconOnly label={'Baixar '+file.name} icon={busy===file.id?'refresh':'download'} size="xs"
          className={busy===file.id?'sophia-download-pending':''} disabled={busy!==null} onClick={()=>void download(file)}/>
      </li>)}
    </ul>
  </>;
}

function CopyMessage({text,duration}: {text: string; duration?: string|null}) {
  const [feedback, setFeedback] = useState('');
  const reset = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(reset.current), []);

  async function copy() {
    let message: string;
    try {
      if (!window.edict?.clipboard) throw new Error();
      await window.edict.clipboard.writeText(text);
      message = 'Mensagem copiada';
    } catch {
      message = 'Não consegui copiar a mensagem';
    }
    setFeedback(message);
    window.clearTimeout(reset.current);
    reset.current = window.setTimeout(() => setFeedback(''), 1800);
  }

  const copied = feedback === 'Mensagem copiada';
  return <div className="sophia-message-actions">
    <Button iconOnly label="Copiar mensagem" title={feedback || 'Copiar mensagem'}
      icon={copied ? 'check' : 'copy'} size="xs" variant="blue-hover"
      onClick={() => void copy()} />
    {duration && <span className="sophia-message-duration" aria-label={'Respondida em '+duration}>{duration}</span>}
    <span className="sr-only" role="status">{feedback}</span>
  </div>;
}

/**
 * The conversation. Requests may run in parallel: a reply that arrives after newer messages shows the request it answers,
 * and each request still in progress has its own waiting line at the end.
 */
export function SophiaMessages({ messages, pendingRuns=[], freshRequestId, memoryStates={}, onMemory, onDocument, failedRequestId, onRetry,onRecordDecision }: {failedRequestId?:string|null;onRetry?(message:SophiaMessage):void;onDocument?(document:SophiaDocument):void; messages: readonly SophiaMessage[]; pendingRuns?:readonly {requestId:string;phase?:RunPhase;progress?:SophiaProgress}[];freshRequestId?:string;memoryStates?:Record<string,{status:string;confirmed:boolean}>;onMemory?(id:string,action:'confirm'|'forget'):Promise<void>;onRecordDecision?(input:RecordChangeDecision):Promise<string|null> }) {
  const timeline=useMemo(()=>messagesInTimeline(messages),[messages]);
  const asked=(requestId?:string)=>messages.find(item=>item.role==='user'&&item.requestId===requestId);
  const quote=(text:string)=>'“'+(text.length>80?text.slice(0,77)+'…':text)+'”';
  return <div className="sophia-message-list">{timeline.map((message,index) => <Fragment key={message.requestId?`${message.role}:${message.requestId}`:message.id}><article className={`sophia-message sophia-message-${message.role}${message.role==='assistant'&&message.requestId===freshRequestId?' is-new-reply':''}`}>
    <h3>{message.role === 'user' ? 'Você' : 'Sophia'}</h3>{message.role==='assistant'&&timeline[index-1]?.requestId!==message.requestId&&asked(message.requestId)?.text&&<p className="sophia-message-answers">Sobre {quote(asked(message.requestId)!.text)}</p>}<div className="sophia-attachments">{message.documents?.map(document=><Button variant="bare" type="button" className="sophia-attachment" key={document.id} disabled={document.retention==='chat'||document.state==='uploading'} onClick={()=>onDocument?.(document)} aria-label={(document.state==='uploading'&&message.requestId!==failedRequestId?'Enviando ':document.retention==='chat'?'Anexo: ':'Baixar ')+document.name}><Icon name={document.state==='uploading'&&message.requestId!==failedRequestId?'refresh':'document'} className={document.state==='uploading'&&message.requestId!==failedRequestId?'sophia-deleting-spinner':''}/><span>{document.name}</span></Button>)}</div>{message.reply?.knowledgePreview&&<details className="sophia-handoff"><summary>Ver proposta completa</summary><SophiaMessageText text={message.reply.knowledgePreview} formatted /></details>}<SophiaMessageText text={message.text} formatted={message.role === 'assistant'} />
    {message.reply?.preparedDocuments?.length ? <PreparedFiles files={message.reply.preparedDocuments} /> : null}
    {message.reply?.pleading ? <PleadingNoticeCard notice={message.reply.pleading} /> : null}
    {message.reply?.retrievedDocuments?.some(file=>file.area==='client') ? <SophiaDocumentCards files={message.reply.retrievedDocuments.filter(file=>file.area==='client')} /> : null}
    {message.reply?.retrievedDocuments?.some(file=>file.area!=='client') ? <RetrievedFiles files={message.reply.retrievedDocuments.filter(file=>file.area!=='client')} /> : null}
    {message.text.trim() && <CopyMessage text={message.text} duration={message.role==='assistant'?elapsedTime(asked(message.requestId)?.createdAt,message.createdAt):null} />}
    {message.role==='user'&&message.requestId===failedRequestId&&<div className="sophia-message-error" role="alert"><span>{MESSAGE_FAILURE}</span><Button variant="text" onClick={()=>onRetry?.(message)}>Tente novamente</Button></div>}
    {message.reply?.handoff && <details className="sophia-handoff"><summary>Rascunho para {message.reply.handoff.recipientName} · não enviado</summary><SophiaMessageText text={message.reply.handoff.summary} formatted /></details>}
    {message.reply?.memorySuggestions?.map(item=><MemorySuggestion key={item.id} item={item} state={memoryStates[item.id]} onAction={onMemory}/>)}
    {message.reply?.recordChange&&onRecordDecision&&<RecordChangeCard change={message.reply.recordChange} onDecision={(decision,skip)=>onRecordDecision({conversationId:message.reply!.conversationId,requestId:message.reply!.requestId,decision,...(skip?.length?{skip}:{})})}/>}
  </article>{message.role==='user'&&message.backgroundProcessing&&<article className="sophia-message sophia-message-assistant sophia-message-acknowledgement" role="status"><h3>Sophia</h3><p>Recebi os documentos. Vou avisar aqui quando terminar.</p></article>}</Fragment>)}
  {pendingRuns.length===1&&<article className="sophia-message sophia-message-assistant sophia-message-pending"><h3>Sophia</h3><SophiaPendingStatus phase={pendingRuns[0]!.phase} progress={pendingRuns[0]!.progress}/></article>}
  {pendingRuns.length>1&&<article className="sophia-message sophia-message-assistant sophia-message-pending"><h3>Sophia</h3>
   {/* Several requests at once: one block, one short line per request with its real stage. */}
   <ul className="sophia-pending-list">{pendingRuns.map(run=><li key={run.requestId}><span className="sophia-pending-request">{asked(run.requestId)?.text?quote(asked(run.requestId)!.text):'Pedido'}</span><SophiaPendingStatus phase={run.phase} progress={run.progress}/></li>)}</ul>
  </article>}</div>;
}

function MemorySuggestion({item,state,onAction}:{item:{id:string;content:string;scope?:'personal'|'organization'};state?:{status:string;confirmed:boolean};onAction?(id:string,action:'confirm'|'forget'):Promise<void>}){
 const [busy,setBusy]=useState(false);if(state?.status==='inactive')return null;
 return <div className="sophia-memory-suggestion"><p>{item.content}</p>{state?.confirmed?<small>Memória guardada</small>:<div><Button className="w-auto whitespace-nowrap" disabled={busy} onClick={()=>{setBusy(true);void onAction?.(item.id,'confirm').finally(()=>setBusy(false));}}>{item.scope==='organization'?'Publicar':'Guardar na memória'}</Button><Button className="w-auto whitespace-nowrap" variant="text" disabled={busy} onClick={()=>{setBusy(true);void onAction?.(item.id,'forget').finally(()=>setBusy(false));}}>Descartar</Button></div>}</div>;
}

const FileViewer=lazy(async()=>({default:(await import('../viewer/FileViewer')).FileViewer}));
/** Documents the Sophia brought in a voice conversation, in the global viewer (client folder preview and download). */
function VoiceDocuments({items,onClose}:{items:ViewerItem[];onClose():void}){
  const [index,setIndex]=useState(0);
  const folder=window.edict?.clientDocuments;
  return <FileViewer open items={items} index={Math.min(index,items.length-1)} onIndex={setIndex} onClose={onClose}
    onDownload={item=>{const session=uploads.currentSession();void saveClientDownload(item).then(result=>{
      if(session!==uploads.currentSession())return;
      if(result?.ok){if(result.data.saved)toast.success('Documento salvo no computador.');}
      else toast.error('Não consegui baixar o documento. Tente novamente.');
    });}}
    load={async item=>{const result=await folder?.preview({id:item.id});return result?.ok?result:{ok:false,message:result?.code==='too_large'?'Arquivo grande demais para visualizar no aplicativo. Baixe para abrir no computador.':'Não consegui abrir o documento.'};}}/>;
}

export function SophiaWorkspace({ profile, visible, children }: { profile: UserProfile; visible: boolean; children: ReactNode }) {
  const cache=useSessionCache();
  const sophia=useMemo<SophiaBridge>(()=>{const unavailable=async()=>({ok:false as const,code:window.edict?.sophia?'update_required':'unavailable'});return {uploadDocument:unavailable,downloadDocument:unavailable,list:unavailable,get:unavailable,submit:unavailable,status:unavailable,decideRecordChange:unavailable,inactivate:unavailable,folders:unavailable,saveFolder:unavailable,deleteFolder:unavailable,saveWorkspace:unavailable,memories:unavailable,saveMemory:unavailable,setMemory:unavailable,getMemory:unavailable,trainings:unavailable,getTraining:unavailable,saveTraining:unavailable,createTraining:unavailable,deleteTraining:unavailable,providers:unavailable,...window.edict?.sophia};},[]);
  // Model provider of the chat: the backend lists the options; the choice stays on this computer and goes with each message.
  const [providers,setProviders]=useState<SophiaProviders|null>(null);
  const [providerChoice,setProviderChoice]=useState<string|null>(()=>localStorage.getItem('edict.sophia.provider'));
  useEffect(()=>{let current=true;void sophia.providers().then(result=>{if(current&&result.ok)setProviders(result.data);}).catch(()=>{});return()=>{current=false;};},[sophia]);
  const provider=providers?(providers.providers.some(item=>item.id===providerChoice)?providerChoice!:providers.default):null;
  const providerRef=useRef(provider);providerRef.current=provider;
  // Requests already told about their new attempt, and the notices still waiting for the 5 s.
  const retryNotices=useRef(new Map<string,number|undefined>());
  useEffect(()=>()=>{for(const timer of retryNotices.current.values())window.clearTimeout(timer);},[]);
  const chooseProvider=(id:string)=>{setProviderChoice(id);localStorage.setItem('edict.sophia.provider',id);};
  type PendingDocument={id:string;file:File;stored?:SophiaDocument};
  const outgoing=useRef(new Map<string,{files:PendingDocument[];submitted:boolean}>());
  const [selectedFiles,setSelectedFiles]=useState<Record<string,PendingDocument[]>>({});
  const [uploading,setUploading]=useState<ReadonlySet<string>>(new Set());
  const uploadingRef=useRef(new Set<string>());
  const [session, dispatch] = useReducer(sophiaReducer, undefined, () => createSophiaSession(crypto.randomUUID()));
  // Until the first list answers, the open conversation may still be replaced by the last saved one: no greeting yet.
  const [listSettled,setListSettled]=useState(false);
  const [memoriesOpen,setMemoriesOpen]=useState(()=>location.hash.startsWith('#/inicio/memorias')),[memoryStates,setMemoryStates]=useState<Record<string,{status:string;confirmed:boolean}>>({});
  const [foldersCursor,setFoldersCursor]=useState<string|null>(null);
  const deleting=useRef(new Set<string>());
  const [deletingChats,setDeletingChats]=useState<ReadonlySet<string>>(new Set());
  const [deletingFolders,setDeletingFolders]=useState<ReadonlySet<string>>(new Set());
  const writes=useRef(new Map<string,Promise<unknown>>());
  const [narrow, setNarrow] = useState(() => !matchMedia('(min-width: 900px)').matches);
  const [panelOpen, setPanelOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const [connection, setConnection] = useState('Conectando');
  // Attachment validation is shown by the composer and disappears by itself; it is not a loading failure.
  const setAttachNotice=(text:string)=>{if(text)toast.error(text);};
  const [nextCursor, setNextCursor] = useState<string|null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyRequest, setHistoryRequest] = useState(0);
  const historyRetry=useRef(0);
  const { play } = useExperience();
  const [phases,setPhases]=useState<Record<string,{requestId:string;phase:RunPhase;progress?:SophiaProgress}>>({});
  const [pulse,setPulse]=useState<{id:string;requestId:string;state:'success'|'error'}|null>(null);
  const [composerFocused,setComposerFocused]=useState(false);
  const feedback=useRef(new SophiaFeedbackTracker());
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
  /** Conversation → request being sent now (upload and submission); one send at a time per conversation. */
  const submitting = useRef(new Map<string,string>());
  const watching = useRef(new Set<string>());
  useEffect(()=>{const update=()=>setMemoriesOpen(location.hash.startsWith('#/inicio/memorias'));window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
  const active = session.conversations.find(chat => chat.id === session.activeId)!;
  async function persistWorkspace(id:string,input:{folderId?:string|null}){
    const previous=writes.current.get(id)??Promise.resolve();
    const operation=previous.catch(()=>{}).then(()=>sophia.saveWorkspace({conversationId:id,...input}));
    writes.current.set(id,operation);const response=await operation;
    if(live.current&&response.ok){dispatch({type:'workspace-saved',id,folderId:response.data.folderId});}
    if(writes.current.get(id)===operation)writes.current.delete(id);return response;
  }
  const loadFolders=async(after?:string)=>{const response=await sophia.folders(after?{after}:undefined);if(!live.current)return;if(response.ok){dispatch({type:'folders-loaded',items:response.data.items});setFoldersCursor(response.data.nextCursor);}else toast.error(failed('carregar as pastas')(response.code));};
  const loadFolderOptions=useCallback(async(search:string,offset:number)=>{const response=await sophia.folders({search,offset});if(!response.ok)throw new Error('Não foi possível carregar as pastas.');if(live.current)dispatch({type:'folders-loaded',items:response.data.items});return {options:response.data.items.map(item=>({value:item.id,label:item.name})),nextOffset:response.data.nextOffset??null};},[sophia]);
  const rememberState=(record:MemoryRecord)=>setMemoryStates(previous=>({...previous,[record.id]:{status:record.status,confirmed:record.confirmed}}));
  const memoryAction=async(id:string,action:'confirm'|'forget')=>{const response=await sophia.setMemory({id,action});if(!live.current)return;if(response.ok){cache?.invalidateQueries();rememberState(response.data);play('success');}else{toast.error(failed('atualizar a memória')(response.code));play('error');}};
  const decideRecord=async(input:RecordChangeDecision)=>{
    const response=await sophia.decideRecordChange(input);
    if(!live.current)return null;
    if(response.ok){
      const {change}=response.data;
      if(change.state==='applied')cache?.invalidateQueries();
      dispatch({type:'record-decided',id:input.conversationId,requestId:input.requestId,change});
      // A batch where nothing was written sounds as an error; the card shows the reason of each item.
      play(change.items&&change.state==='applied'&&!change.items.some(item=>item.result==='applied')?'error':'success');
      return null;
    }
    play('error');
    switch(response.code){
      case 'record_in_use':return 'O cadastro está vinculado a outros registros. Confira os vínculos na página Clientes.';
      case 'record_changed':return 'O cadastro foi alterado ou excluído. Peça uma nova proposta para conferir o estado atual.';
      case 'invalid_record_reference':return 'Uma referência do cadastro já não está disponível. Peça uma nova proposta.';
      case 'invalid_record_data':return 'Confira os dados do cadastro e peça a correção da proposta.';
      case 'access_denied':case 'unauthorized':return 'A sessão não pôde ser validada.';
      case 'record_proposal_not_found':return 'Essa proposta não está mais disponível.';
      case 'invalid_request':return 'Escolha ao menos um item para criar.';
      case 'update_required':return 'Reabra o Edict para carregar a nova versão.';
      default:return 'Não consegui conferir o resultado da operação. Você pode tentar novamente.';
    }
  };
  const saveFolder=async(id:string,name:string)=>{const response=await sophia.saveFolder({id,name});if(!live.current)return 'A sessão foi encerrada.';if(!response.ok){play('error');return failed('salvar a pasta')(response.code);}dispatch({type:'create-folder',id:response.data.id,name:response.data.name});play('success');return null;};
  const moveConversation=async(id:string,folderId:string|null)=>{const response=await persistWorkspace(id,{folderId});if(!response.ok){play('error');return failed('mover a conversa')(response.code);}play('success');return null;};
  const loadList = async (after?:string) => {
    const response=await sophia.list(after?{after}:undefined);
    if(!live.current)return;
    setListSettled(true);
    if(response.ok){
      // The temporary voice conversations exist on the server while they last, but are not chats of the list.
      const voice=temporaryConversationIds();
      dispatch({type:'hydrate',page:{...response.data,items:response.data.items.filter(item=>!voice.has(item.id))}});setNextCursor(response.data.nextCursor);setConnection('Conectado');}
    else {setConnection('Indisponível');toast.error('Não consegui carregar as conversas.',{label:'Tentar de novo',run:()=>{void loadList();setHistoryRequest(current=>current+1);}});}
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
    void sophia.get({conversationId:active.id}).then(response=>{
      if(cancelled||!live.current)return;
      if(response.ok){setMemoryStates(previous=>({...previous,...Object.fromEntries((response.data.memoryStates??[]).map(item=>[item.id,{status:item.status,confirmed:item.confirmed}]))}));dispatch({type:'loaded',detail:response.data});}
      // Deleted meanwhile (another window, or a voice conversation): it leaves the list without an error.
      else if(response.code==='not_found'||response.code==='conversation_not_found')dispatch({type:'inactivate',id:active.id,fallbackId:crypto.randomUUID()});
      else toast.error('Não consegui carregar esta conversa.',{label:'Tentar de novo',run:()=>setHistoryRequest(current=>current+1)});
    }).finally(()=>{if(!cancelled&&live.current)setLoadingHistory(false);});
    return ()=>{cancelled=true;};
  },[active.id,active.remote,active.loaded,historyRequest]);
  // A notice arrived (a pleading asked here is ready): the open conversation is read again to show what the Sophia wrote,
  // unless a request of it is still running.
  useEffect(()=>{
    const reload=()=>{if(active.remote&&!(active.running??[]).length)setHistoryRequest(current=>current+1);};
    window.addEventListener(NOTIFICATIONS_EVENT,reload);return()=>window.removeEventListener(NOTIFICATIONS_EVENT,reload);
  },[active.remote,active.running]);
  const signal=(id:string,requestId:string,cue:'reply'|'error')=>{
    play(cue);
    if(id!==latest.current.activeId||!visibleNow.current)return;
    if(pulseTimer.current)clearTimeout(pulseTimer.current);
    setPulse({id,requestId,state:cue==='reply'?'success':'error'});
    pulseTimer.current=setTimeout(()=>{if(live.current)setPulse(null);},1400);
  };
  useEffect(()=>{setPulse(null);if(pulseTimer.current)clearTimeout(pulseTimer.current);},[active.id,visible]);
  const latestPhases=useRef(phases);latestPhases.current=phases;
  const receive = (id:string,run:SophiaRun) => {
    const chat=latest.current.conversations.find(item=>item.id===id);
    if(!chat||chat.status!=='active'||!(chat.running??[]).includes(run.requestId))return;
    const acknowledged=chat.messages.some(message=>message.role==='user'&&message.requestId===run.requestId&&message.backgroundProcessing);
    if(run.background&&!acknowledged)dispatch({type:'background-accepted',id,requestId:run.requestId});
    if(run.status==='completed'||run.status==='failed'){const timer=retryNotices.current.get(run.requestId);if(timer)window.clearTimeout(timer);}
    if(run.status!=='completed'&&run.status!=='failed'&&run.progress?.stage==='retrying'&&run.progress.extraSince&&!retryNotices.current.has(run.requestId)){
      const extra=Date.now()-Date.parse(run.progress.extraSince),requestId=run.requestId;
      retryNotices.current.set(requestId,window.setTimeout(()=>{retryNotices.current.set(requestId,undefined);toast.info('Está demorando mais que o normal. Já estou tentando de novo.');},Math.max(0,RETRY_NOTICE_MS-extra)));
    }
    if(run.status!=='completed'&&run.status!=='failed'){
      // Phases are kept per request: several requests of one conversation may run at once.
      if(run.status==='waiting'||run.status==='active')setPhases(previous=>{
        const current=previous[run.requestId];
        const phase=run.background||current?.phase==='background'?'background':run.status==='active'||current?.phase==='active'?'active':'waiting';
        const progress=phase==='background'?undefined:run.progress&&(run.progress.sequence>(current?.progress?.sequence??0))?run.progress:current?.progress;
        return current?.phase===phase&&current?.progress===progress?previous:{...previous,[run.requestId]:{requestId:run.requestId,phase,progress}};
      });
      if(chat.pending===run.requestId)dispatch({type:'error',id,error:null});return;
    }
    const cue=feedback.current.completion({...chat,pending:run.requestId},run);
    const background=acknowledged||latestPhases.current[run.requestId]?.phase==='background';
    if(background)uploads.refreshTasks();
    setPhases(previous=>{const next={...previous};delete next[run.requestId];return next;});
    if(run.result)dispatch({type:'received',id,requestId:run.requestId,text:run.result.text,reply:run.result.reply});
    else{dispatch({type:'settled',id,requestId:run.requestId});toast.error('Não consegui concluir uma resposta. Você pode enviar a mensagem de novo.');}
    if(background&&cue==='reply'&&(id!==latest.current.activeId||!visibleNow.current))toast.info('O resultado dos documentos chegou na conversa de origem.');
    setConnection('Conectado');if(cue)signal(id,run.requestId,cue);
  };
  const pendingKey=session.conversations.filter(chat=>chat.running?.length&&chat.status==='active').flatMap(chat=>chat.running!.map(requestId=>chat.id+':'+requestId)).join('|');
  useEffect(()=>{
    // Each request in progress is followed on its own: a conversation may have several at once.
    for(const [id,requestId] of latest.current.conversations.filter(item=>item.status==='active').flatMap(chat=>(chat.running??[]).map(requestId=>[chat.id,requestId] as const))){
      const key=id+':'+requestId;
      if(watching.current.has(key))continue;
      watching.current.add(key);
      void (async()=>{
        // Read a real active snapshot before switching to the completion wait.
        let processing=false,sequence:number|undefined;
        const still=()=>latest.current.conversations.some(item=>item.id===id&&item.status==='active'&&(item.running??[]).includes(requestId));
        while(live.current&&still()){
          if(submitting.current.get(id)===requestId){await new Promise(resolve=>setTimeout(resolve,100));continue;}
          const chat=latest.current.conversations.find(item=>item.id===id);
          if(chat?.error&&chat.pending===requestId){await new Promise(resolve=>setTimeout(resolve,500));continue;}
          const response=await sophia.status({conversationId:id,requestId,wait:processing,...(processing&&sequence!==undefined?{after:sequence}:{})});
          if(!live.current||!still())return;
          if(response.ok){
            receive(id,response.data);processing=response.data.status==='active'||response.data.background===true;
            if(response.data.progress)sequence=Math.max(sequence??0,response.data.progress.sequence);
            if(response.data.status==='completed'||response.data.status==='failed')return;
          // The message was sent: a failure to follow it is a connection problem, retried here (not "could not send").
          }else{setConnection('Indisponível');if(feedback.current.connectionFailure(id,requestId))signal(id,requestId,'error');}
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
  const newConversation = () => { if(!active.messages.length&&!active.draft.trim())return;const id=crypto.randomUUID();dispatch({ type: 'create-conversation', id });void persistWorkspace(id,{}).then(response=>{if(live.current&&!response.ok)toast.error(failed('criar a conversa')(response.code));}); if (narrow) setPanelOpen(false); setFocusRequest(current => current + 1); play('tap'); };
  const submit = async(id:string,requestId:string,message:string,documents?:SophiaDocument[],intent?:'training'|'voice')=>{
    if(submitting.current.has(id))return;
    submitting.current.set(id,requestId);feedback.current.retry(id,requestId);setPulse(null);
    setPhases(previous=>({...previous,[requestId]:{requestId,phase:'sending'}}));dispatch({type:'error',id,error:null});
    try{
      const pending=outgoing.current.get(requestId);
      if(pending?.files.length){
        uploadingRef.current.add(id);setUploading(new Set(uploadingRef.current));const stored:SophiaDocument[]=[];
        for(const file of pending.files){
          if(!file.stored){
            // The movements panel follows each attachment, as in the client folder.
            const movement=uploads.track({token:file.id,name:file.file.name,size:file.file.size});
            const result=await sophia.uploadDocument({documentId:file.id,file:file.file,conversationId:id,mode:'chat'}).catch(()=>null);
            if(result?.ok)movement.done();else movement.fail();
            if(!live.current)return;if(!result?.ok)throw new Error(result?.code??'unavailable');file.stored=result.data;
          }
          stored.push(file.stored);
          dispatch({type:'documents-stored',id,requestId,documents:pending.files.map(item=>item.stored??{id:item.id,name:item.file.name,mimeType:item.file.type,bytes:item.file.size,state:'uploading',coverage:'pending',retention:'chat'})});
        }
        documents=stored;
      }
      await writes.current.get(id)?.catch(()=>{});if(pending)pending.submitted=true;
      if(!live.current)return;
      const response=await sophia.submit({conversationId:id,requestId,message,...(intent?{purpose:intent}:{}),...(providerRef.current?{provider:providerRef.current}:{}),...(documents?.length?{documentIds:documents.map(item=>item.id)}:{})});
      if(!live.current)return;
      if(response.ok){if(response.data.background)uploads.refreshTasks();outgoing.current.delete(requestId);setConnection('Conectado');receive(id,response.data);}
      else throw new Error(response.code);
    }catch{if(live.current){dispatch({type:'error',id,error:MESSAGE_FAILURE});setConnection('Indisponível');if(feedback.current.connectionFailure(id,requestId))signal(id,requestId,'error');}}
    finally{submitting.current.delete(id);uploadingRef.current.delete(id);if(live.current)setUploading(new Set(uploadingRef.current));}
  };
  const selectFiles=(files:File[])=>{
    const existing=selectedFiles[active.id]??[];
    if(existing.length+files.length>20){setAttachNotice('Você pode anexar até 20 documentos por mensagem.');play('error');return;}
    const problem=files.map(file=>clientFileProblem(file.name,file.size)).find(Boolean);
    if(problem){setAttachNotice(problem);play('error');return;}
    setAttachNotice('');setSelectedFiles(current=>({...current,[active.id]:[...existing,...files.map(file=>({id:crypto.randomUUID(),file}))]}));play('tap');
  };
  const downloadDocument=async(attachment:SophiaDocument)=>{
    const movement=uploads.track({token:crypto.randomUUID(),kind:'download',name:attachment.name,size:attachment.bytes});
    const response=await sophia.downloadDocument({id:attachment.id}).catch(()=>null);
    if(!live.current)return;
    if(!response?.ok){movement.fail();toast.error(failed('baixar o documento')(response?.code??'unavailable'));play('error');return;}
    downloadFile(response.data);movement.done();
  };
  const send = () => {
    const id=active.id,files=selectedFiles[id]??[];
    // Up to three requests run at once in a conversation; a failed send waits for its retry first.
    if(!active.draft.trim()&&!files.length||(active.running??[]).filter(id=>phases[id]?.phase!=='background'&&!active.messages.some(message=>message.requestId===id&&message.backgroundProcessing)).length>=3||active.error&&active.pending||submitting.current.has(id)||loadingHistory||deleting.current.has(id))return;
    const requestId=crypto.randomUUID(),message=active.draft.trim(),documents:SophiaDocument[]=files.map(file=>file.stored??{id:file.id,name:file.file.name,mimeType:file.file.type,bytes:file.file.size,state:'uploading',coverage:'pending',retention:'chat'});
    outgoing.current.set(requestId,{files,submitted:false});
    dispatch({type:'send',conversationId:id,messageId:requestId,documents,text:message});dispatch({type:'pending',id,requestId});
    setSelectedFiles(current=>{const next={...current};delete next[id];return next;});play('submit');void submit(id,requestId,message,documents);
  };
  const listDispatch = (action:SophiaAction)=>{
    if(action.type!=='inactivate'){dispatch(action);return;}
    if(deleting.current.has(action.id))return;
    const target=session.conversations.find(chat=>chat.id===action.id);
    // A failed send keeps its message for retry but is no longer waiting for an answer, so the chat can be deleted.
    if(target?.pending&&!target.error||uploadingRef.current.has(action.id)){toast.info('Aguarde a resposta antes de excluir esta conversa.');return;}
    if(!target?.remote && !target?.messages.length){dispatch(action);return;}
    deleting.current.add(action.id);setDeletingChats(new Set(deleting.current));play('submit');
    void (async()=>{await writes.current.get(action.id)?.catch(()=>{});return sophia.inactivate({conversationId:action.id});})().then(response=>{
      if(!live.current)return;
      if(response.ok){dispatch(action);play('success');}else {toast.error(failed('excluir a conversa')(response.code));play('error');}
    }).catch(()=>{if(live.current){toast.error('Não consegui excluir a conversa. Tente novamente.');play('error');}}).finally(()=>{deleting.current.delete(action.id);if(live.current)setDeletingChats(new Set(deleting.current));});
  };
  const older = async()=>{
    if(!active.beforeTurn||loadingHistory||olderRequest.current||deleting.current.has(active.id))return;
    const token={},id=active.id,generation=historyGeneration.current;
    olderRequest.current=token;setLoadingHistory(true);
    try{
      const response=await sophia.get({conversationId:id,beforeTurn:active.beforeTurn});
      if(!live.current||historyGeneration.current!==generation||latest.current.activeId!==id)return;
      if(response.ok){
        const element=history.current;
        if(element)restoreHistory.current={id,height:element.scrollHeight,top:element.scrollTop};
        setMemoryStates(previous=>({...previous,...Object.fromEntries((response.data.memoryStates??[]).map(item=>[item.id,{status:item.status,confirmed:item.confirmed}]))}));
        dispatch({type:'loaded',detail:response.data,older:true});
      }else toast.error('Não consegui carregar as mensagens anteriores.',{label:'Tentar de novo',run:()=>setHistoryRequest(current=>current+1)});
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
      const response=await sophia.deleteFolder({id});
      if(!live.current)return 'A sessão foi encerrada.';
      if(!response.ok){play('error');return failed('excluir a pasta')(response.code);}
      dispatch({type:'delete-folder',id,fallbackId:crypto.randomUUID()});play('success');return null;
    }catch{if(live.current)play('error');return 'Não foi possível excluir a pasta.';}
    finally{for(const chat of members)deleting.current.delete(chat.id);if(live.current){setDeletingChats(new Set(deleting.current));setDeletingFolders(previous=>new Set([...previous].filter(value=>value!==id)));}}
  };

  const pendingRuns=(active.running??[]).filter(id=>phases[id]?.phase!=='background'&&!active.messages.some(message=>message.requestId===id&&message.backgroundProcessing)&&(!active.error||id!==active.pending)).map(requestId=>({requestId,phase:phases[requestId]?.phase,progress:phases[requestId]?.progress}));
  const activeRun=[...pendingRuns].reverse().find(run=>run.phase==='active');
  const currentPulse=pulse?.id===active.id?pulse:null;
  // Voice conversation: temporary, outside the chat list, and deleted when it ends (see useVoiceConversation).
  const voice=useVoiceConversation();
  // Activation by voice ("Sophia", "Ei Sophia"...): a local preference of this computer; listens only while no voice
  // conversation is open and the Início is visible.
  // Activation by voice ("Sophia", "Ei Sophia"...): asked on the Início after each login until it is allowed; once
  // allowed it stays on for this computer. "Agora não" lasts until the next login (this workspace remounts per login).
  // The composer button only silences it for this session, like muting a call.
  const [wakeConsent,setWakeConsent]=useState<'on'|'off'|null>(()=>localStorage.getItem('edict.voice.wake')==='on'?'on':null);
  const [wakeMuted,setWakeMuted]=useState(false);
  const decideWake=(value:'on'|'off')=>{setWakeConsent(value);if(value==='on')localStorage.setItem('edict.voice.wake','on');else localStorage.removeItem('edict.voice.wake');setWakeMuted(false);if(value==='off')releaseWakeModel();play('tap');};
  const toggleWake=()=>{
    if(wakeConsent!=='on'){decideWake('on');return;}
    const next=!wakeMuted;setWakeMuted(next);if(next)releaseWakeModel();play('tap');
  };
  const wakeOn=wakeConsent==='on'&&!wakeMuted;
  // The voice conversation opens and closes with a sound (by name or by the microphone button alike), and its orb stays
  // a moment after it ends, to leave smoothly.
  const [orbShown,setOrbShown]=useState(false),voicePhase=useRef(voice.phase);
  useEffect(()=>{
   const previous=voicePhase.current;voicePhase.current=voice.phase;
   if(previous==='off'&&voice.phase!=='off'){play('wake');setOrbShown(true);}
   if(previous!=='off'&&voice.phase==='off'){play('voiceEnd');const timer=setTimeout(()=>setOrbShown(false),340);return()=>clearTimeout(timer);}
   return undefined;
  },[voice.phase]);
  // The voice conversation and its orb can stay active on every page.
  useEffect(()=>{if(wakeOn&&voice.available)warmVoice();},[wakeOn,voice.available]);
  useWakeWord({enabled:wakeOn&&voice.available&&voice.phase==='off',onWake:recent=>{void voice.start(recent);},
    onUnavailable:code=>{
      if(code==='NotAllowedError'){decideWake('off');toast.error('Permita o uso do microfone nas configurações de privacidade do Windows para a ativação por voz.');return;}
      setWakeMuted(true);
      if(code==='NotFoundError'){toast.error('Nenhum microfone encontrado. Conecte um microfone e tente de novo.');return;}
      toast.error(code==='model_unavailable'?'Não consegui baixar o modelo de ativação por voz. Confira a internet e tente de novo.':'Não consegui ligar a ativação por voz.');
    }});
  const orbState=currentPulse?.state??(activeRun
    ?activeRun.progress?orbStateByProgress[activeRun.progress.stage]:'thinking'
    :pendingRuns.length||composerFocused?'attentive':'idle');
  const panelToggle=<Button iconOnly ref={panelTrigger} label={panelOpen?'Recolher painel de conversas':'Mostrar conversas'} icon="panel-open" aria-expanded={panelOpen} aria-controls="sophia-conversations-panel" onClick={()=>setPanelOpen(current=>!current)} />;
  return <><section className={`sophia-workspace ${panelOpen ? 'has-conversations' : ''}`} hidden={!visible||memoriesOpen} aria-label="Sophia">
    <OrbBackdrop state={orbState} />
    <div className="sophia-main" inert={narrow && panelOpen}>
      <header className="sophia-heading"><div className="sophia-identity"><h1>Sophia</h1><span className="sophia-connection">{connection}</span></div><div className="sophia-view-actions">{children}{!(narrow&&panelOpen)&&panelToggle}</div></header>
      <div className="sophia-history-region">
      <div className="sophia-conversation-body" ref={history} onScroll={historyScroll} role="region" aria-label="Histórico da conversa" tabIndex={0} aria-busy={loadingHistory||deletingChats.has(active.id)} data-deleting={deletingChats.has(active.id)||undefined}>
        <div className="sophia-history-content" inert={deletingChats.has(active.id)}>
        {loadingHistory&&active.messages.length>0&&<div className="sophia-history-loading"><SkeletonGroup label="Carregando mensagens anteriores"><Skeleton width="28%"/><Skeleton width="42%"/></SkeletonGroup></div>}
        {active.messages.length ? <SophiaMessages key={active.id} messages={active.messages} pendingRuns={pendingRuns} freshRequestId={currentPulse?.requestId} memoryStates={memoryStates} onMemory={memoryAction} onDocument={downloadDocument} onRecordDecision={decideRecord} failedRequestId={active.error?active.pending:null} onRetry={message=>{if(message.requestId)void submit(active.id,message.requestId,message.text,message.documents);}} /> : !(active.remote?active.loaded:listSettled) ? <SophiaHistorySkeleton/> : <div className="sophia-empty" key={'empty:'+active.id}><h2>Olá, {firstName(profile.name)}.</h2><p>Por onde começamos?</p></div>}
        </div>
      </div>
        {deletingChats.has(active.id)&&<div className="sophia-deleting-overlay" role="status"><span>Excluindo… <Icon name="refresh" className="sophia-deleting-spinner"/></span></div>}
      </div>
      {orbShown&&<VoiceOrb state={voice.phase==='off'?'idle':voice.orbState} connecting={voice.phase==='connecting'} working={voice.working} readLevel={voice.readLevel} onStop={voice.stop} closing={voice.phase==='off'}/>}
      {voice.documents.length>0&&<Suspense fallback={null}><VoiceDocuments items={voice.documents} onClose={voice.closeDocuments}/></Suspense>}
      <VoiceFiles request={voice.filesRequested} onFiles={voice.sendFiles} onClose={voice.closeFiles}/>
      <VoiceProposalModal review={voice.recordReview} busy={voice.recordBusy} onClose={voice.closeRecord}
        onSkipChange={voice.setRecordSkip} onDecision={voice.decideRecord}/>
      <WakeConsentModal open={visible&&voice.available&&wakeConsent===null} onDecision={decideWake}/>
      <div className="sophia-writing-area"><SophiaComposer providers={providers?.providers??[]} provider={provider} onProvider={chooseProvider} wakeOn={wakeOn} onWakeToggle={voice.available?toggleWake:undefined} voiceActive={voice.phase!=='off'} onVoice={voice.available?()=>{if(voice.phase==='off')void voice.start();else voice.stop();}:undefined} attachments={(selectedFiles[active.id]??[]).map(file=>({id:file.id,name:file.file.name,uploading:uploading.has(active.id)&&!file.stored}))} onAttach={selectFiles} onRemove={id=>setSelectedFiles(current=>({...current,[active.id]:(current[active.id]??[]).filter(file=>file.id!==id)}))} value={active.draft} onChange={text => dispatch({ type: 'draft', text })} onSend={send} focusRequest={focusRequest} busy={pendingRuns.length>=3||!!(active.error&&active.pending)||loadingHistory||deletingChats.has(active.id)||uploading.has(active.id)} onFocus={()=>setComposerFocused(true)} onBlur={()=>setComposerFocused(false)} />

      </div>
    </div>
    <div id="sophia-conversations-panel" className={`sophia-conversations-panel ${panelOpen ? 'is-open' : ''}`} aria-hidden={!panelOpen} inert={!panelOpen}>
      <SophiaConversationList loading={!listSettled} deletingChats={deletingChats} deletingFolders={deletingFolders} loadFolderOptions={loadFolderOptions} saveFolder={saveFolder} moveConversation={moveConversation} onMemories={()=>{setMemoriesOpen(true);location.hash='#/inicio/memorias';play('tap');}} moreFolders={foldersCursor?<Button variant="text" onClick={()=>void loadFolders(foldersCursor)}>Mais pastas</Button>:undefined} deleteFolder={deleteFolder} navigationControl={narrow&&panelOpen?panelToggle:undefined} active={panelOpen && visible} modal={narrow} onSelectConversation={() => { if (narrow) closePanel(); }} session={session} dispatch={listDispatch} onNewConversation={newConversation} onClose={closePanel} />
      {panelOpen&&nextCursor&&<Button variant="bare" type="button" className="sophia-text-action" onClick={()=>void loadList(nextCursor)}>Mais conversas</Button>}
    </div>
  </section>
    <SophiaMemories open={memoriesOpen&&visible} profile={profile} onClose={()=>{setMemoriesOpen(false);location.hash='#/inicio';}} sophia={sophia} onChange={rememberState}/>
  </>;
}
