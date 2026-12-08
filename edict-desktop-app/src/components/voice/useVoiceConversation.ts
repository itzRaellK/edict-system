import {useCallback,useEffect,useRef,useState} from 'react';
import {afterWakePhrase,farewellKind,isEcho,withoutWakePhrase,type VoiceEvent} from '../../../shared/voice';
import type {VoiceFileRequest} from '../../../shared/sophia';
import {toast} from '../toast';
import {uploads} from '../clients/upload-queue';
import type {ViewerItem} from '../viewer/FileViewer';
import {playSpeech,speechParts,speechText,startMicrophone,type Microphone,type SpeechPlayback} from './audio';

export type VoicePhase='off'|'connecting'|'listening'|'thinking'|'speaking';
const failures:Record<string,string>={
 denied:'Sua sessão não permite usar a voz. Entre de novo.',microphone:'Permita o uso do microfone para conversar por voz.',
 quota_exceeded:'O limite de uso da voz acabou. Tente mais tarde.',auth_error:'Não consegui autorizar a voz. Tente novamente.',
 connection:'A conexão da voz caiu. Chame a Sophia de novo.',
};
/** Errors that a new connection does not fix: the voice ends. Others (a dropped connection) reconnect by themselves. */
const FATAL=new Set(['denied','quota_exceeded','auth_error','unaccepted_terms','insufficient_audio_activity_permanent']);
const failure=(code:string)=>failures[code]??'Não consegui iniciar a conversa por voz. Tente novamente.';

/** Short answers when the Sophia is called by name: she says she is listening instead of treating it as a request. */
const READY=['Oi! Pode falar.','Oi, tô te ouvindo.','Sim? Pode falar.','Oi! Diga.'];
/**
 * Said right after a request, while the Sophia works on it, so the person knows she heard. Requests about documents get
 * phrases about looking for them; the rest, about checking.
 */
const WAITING={
 documents:['Um segundo, vou olhar os documentos.','Só um instante, vou procurar na pasta.','Deixa eu achar aqui, um segundo.','Um segundo, já vou trazer.'],
 general:['Um segundo, vou conferir.','Só um instante, já te digo.','Deixa eu ver aqui, um segundo.','Conferindo aqui, só um instante.'],
};
/** Said when the person says goodbye, before the voice conversation ends. */
const FAREWELL={thanks:['Por nada! Até mais.','Imagina! Até logo.'],goodbye:['Tchau! Até mais.','Até logo!']};
/** Wanting to send, treat or store files: the waiting phrase must not promise to look for anything. */
const SENDING_FILES=/\b(envi|mand|anex|trat|guard|salv|subi|sobe)/i;
/**
 * Said when the work moves to a new real stage (from the run's progress), so the person knows what she is doing on long
 * tasks; at most one every few seconds, never over another phrase.
 */
const STAGES:Partial<Record<string,readonly string[]>>={
 reading_document:['Estou lendo os arquivos.','Lendo os documentos agora.'],
 checking_document:['Agora estou tratando os documentos.','Tratando os arquivos, só um instante.'],
 consolidating:['Estou organizando tudo.','Quase lá, organizando os documentos.'],
 saving_documents:['Agora estou guardando na pasta do cliente.','Guardando os documentos na pasta.'],
};
/** Said when the files of the window arrive: she confirms she received them and what comes next. */
const RECEIVED={treat:['Recebi os arquivos, vou tratar agora.','Recebi, já vou começar o tratamento.'],store:['Recebi os arquivos, vou guardar na pasta.','Recebi, já vou guardar.']};
const STILL=['Ainda estou nisso, só mais um pouco.','Continuo trabalhando, já termino.'];
/** Only asking her to stop talking: the speech stops and nothing is sent as a request. */
const HUSH=/^\s*(?:(?:ok|tá|ta|tudo bem)[\s,.!]*)?(?:para|pare|parar|pode parar|chega|espera|espere|peraí|pera aí|pera|silêncio|silencio|calma|shh+)[\s,.!]*(?:sophia|sofia|por favor)?[\s,.!]*$/i;
/** Said when a request goes on in the background: she keeps working and listens again. */
const BACKGROUND=['Vou continuando aqui. Pode falar se precisar de mais alguma coisa.','Sigo trabalhando nisso e te aviso. Pode falar.'];
const ABOUT_DOCUMENTS=/document|arquivo|pasta|\b(rg|cnh|cpf|cnpj)\b|identidade|certid|contrato|comprovante|procura[çc]|holerite|extrato|laudo|peti[çc]/i;
const pick=(list:readonly string[])=>list[Math.floor(Math.random()*list.length)]!;
/**
 * The short answers are made once per session with the most expressive voice model and played from this computer,
 * so they sound natural and start without waiting for the voice service.
 */
const readyAudio=new Map<string,Promise<Uint8Array|null>>();
const KEPT=[...READY,...RECEIVED.treat,...RECEIVED.store,...WAITING.documents,...WAITING.general,...FAREWELL.thanks,...FAREWELL.goodbye,...Object.values(STAGES).flat() as string[],...STILL,...BACKGROUND];
/**
 * Audio of one phrase with the single voice model (Eleven v3). A refusal (the voice service accepts few requests at
 * once) is tried again after a pause: the voice never switches to another model, which would change how she sounds.
 */
async function speech(text:string,keep=false):Promise<Uint8Array|null>{
 const bridge=window.edict?.voice;if(!bridge)return null;
 for(let attempt=0;attempt<3;attempt++){
  const result=await bridge.speak({text,expressive:true,...(keep?{keep:true}:{})}).catch(()=>null);
  if(result?.ok)return result.data;
  await new Promise(resolve=>setTimeout(resolve,700*(attempt+1)));
 }
 return null;
}
/** One phrase at a time (most come from this computer's cache), so the replies are never refused for lack of room. */
let warming:Promise<void>|null=null;
export function warmVoice(){
 if(warming||!window.edict?.voice)return;
 warming=(async()=>{
  for(const text of KEPT)if(!readyAudio.has(text)){const audio=speech(text,true);readyAudio.set(text,audio);await audio;}
 })().finally(()=>{warming=null;for(const [text,audio] of readyAudio)void audio.then(bytes=>{if(!bytes&&readyAudio.get(text)===audio)readyAudio.delete(text);});});
}

/**
 * Temporary voice conversations not deleted yet (app closed, or the deletion refused while a reply was pending), kept
 * here and deleted on the next start.
 */
const PENDING_KEY='edict.voice.conversations';
const pendingIds=():string[]=>{try{const value=JSON.parse(localStorage.getItem(PENDING_KEY)??'[]');return Array.isArray(value)?value.filter(item=>typeof item==='string'):[];}catch{return [];}};
/** Temporary voice conversations, kept out of the chat list. */
export const voiceConversationIds=():ReadonlySet<string>=>new Set(pendingIds());
const setPending=(ids:string[])=>{if(ids.length)localStorage.setItem(PENDING_KEY,JSON.stringify([...new Set(ids)].slice(-20)));else localStorage.removeItem(PENDING_KEY);};

/** How long a request stays in the foreground (she waits in silence, narrating) before it goes on in the background. */
const FOREGROUND_MS=8000;
/** Silence of the person before a reply that arrived later is spoken, so she never talks over them. */
const QUIET_MS=1500;
/** A reply ready while the person may be talking: spoken at the next quiet moment, in order. */
interface QueuedReply {text:string;requestFiles:VoiceFileRequest|null}

/**
 * Voice conversation with the Sophia. It is temporary: it does not enter the chat list, keeps the context of what was
 * said while it lasts (a server conversation is needed for that) and is permanently deleted when it ends, so no history
 * is left. The speech is transcribed in real time; when the person stops talking, the text goes to the Sophia as a
 * voice request (short, spoken answers).
 *
 * Requests run in parallel (up to three per conversation): a request stays in the foreground for a few seconds, with the
 * waiting phrase and the narration of its stages; if it takes longer (or it is the treatment of files), she says she goes
 * on working and listens again. Replies that arrive later are spoken at the next quiet moment, one at a time. The
 * microphone stays open while she speaks: what is not her own voice (echo) interrupts her, and "para" only silences her.
 */
export function useVoiceConversation(){
 const bridge=window.edict?.voice,sophia=window.edict?.sophia;
 const [phase,setPhaseState]=useState<VoicePhase>('off'),[documents,setDocuments]=useState<ViewerItem[]>([]),[filesRequested,setFilesRequested]=useState<VoiceFileRequest|null>(null);
 const [working,setWorking]=useState(0);
 const phaseRef=useRef<VoicePhase>('off'),conversation=useRef<string|null>(null);
 const microphone=useRef<Microphone|null>(null),playback=useRef<SpeechPlayback|null>(null),greeting=useRef<SpeechPlayback|null>(null),restarts=useRef(0);
 const waiting=useRef<SpeechPlayback|null>(null);
 /** Requests of this conversation still being worked on, and the one in the foreground (if any). */
 const inflight=useRef(new Set<string>()),foreground=useRef<string|null>(null);
 const queue=useRef<QueuedReply[]>([]),lastHeard=useRef(0),pumpTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 /** After an activation by name, only what comes after the name counts (speech before it and noise are ignored). */
 const awaitingName=useRef(false);
 /** Whether the temporary conversation was created (it is created while the voice starts). */
 const created=useRef<Promise<boolean>>(Promise.resolve(false));
 const reconnecting=useRef(false);
 /** What she is saying (or just said, until `until`): what the microphone hears of it is echo, not the person. */
 const spoken=useRef({text:'',until:0});
 const setPhase=(next:VoicePhase)=>{phaseRef.current=next;setPhaseState(next);};
 const track=()=>setWorking(inflight.current.size);

 /** Permanently deletes the temporary conversation (and its messages); a failure is retried on the next start. */
 const discard=useCallback((id:string|null)=>{
  if(!id||!sophia)return;
  const attempt=(retry:boolean)=>void sophia.inactivate({conversationId:id}).then(result=>{
   if(result.ok)setPending(pendingIds().filter(item=>item!==id));
   // Refused while a reply is still being made: tried again shortly, then on the next start.
   else if(retry)setTimeout(()=>attempt(false),15000);
  }).catch(()=>{});
  attempt(true);
 },[sophia]);

 /**
  * Ending the voice with requests still in progress: they finish anyway; each result shows in a toast and the temporary
  * conversation is deleted after the last one.
  */
 const finishLater=useCallback((id:string,requestIds:string[])=>{
  if(!sophia){discard(id);return;}
  void Promise.all(requestIds.map(async requestId=>{
   const until=Date.now()+15*60*1000;
   let run=await sophia.status({conversationId:id,requestId}).catch(()=>null);
   while(Date.now()<until&&(!run?.ok||run.data.status!=='completed'&&run.data.status!=='failed')){
    if(!run?.ok)await new Promise(resolve=>setTimeout(resolve,3000));
    run=await sophia.status({conversationId:id,requestId,wait:true}).catch(()=>null);
   }
   const text=run?.ok&&run.data.status==='completed'?run.data.result?.text:null;
   if(text)toast.info('Sophia: '+(text.length>220?text.slice(0,217)+'…':text));
   else if(run?.ok)toast.error('A Sophia não conseguiu concluir um pedido da conversa por voz.');
  })).finally(()=>discard(id));
 },[sophia,discard]);

 const stop=useCallback(()=>{
  setPhase('off');setFilesRequested(null);reconnecting.current=false;
  microphone.current?.stop();microphone.current=null;playback.current?.stop();playback.current=null;greeting.current?.stop();greeting.current=null;
  waiting.current?.stop();waiting.current=null;queue.current=[];foreground.current=null;
  if(pumpTimer.current){clearTimeout(pumpTimer.current);pumpTimer.current=null;}
  void bridge?.stop();
  const id=conversation.current,left=[...inflight.current];conversation.current=null;inflight.current.clear();track();
  if(id&&left.length)finishLater(id,left);else discard(id);
 },[bridge,discard,finishLater]);

 // A voice conversation left by a closed app is deleted now.
 useEffect(()=>{
  const old=localStorage.getItem('edict.voice.conversation');if(old){localStorage.removeItem('edict.voice.conversation');setPending([...pendingIds(),old]);}
  for(const left of pendingIds())discard(left);
 },[discard]);

 /** A kept phrase (greeting, waiting, stage), played from this computer. */
 const playKept=(text:string)=>{if(!readyAudio.has(text))readyAudio.set(text,speech(text,true));return playSpeech([text],async()=>await readyAudio.get(text)??null);};

 /**
  * Speaks one reply now and listens again; the window to send files opens only after she finished saying what to send.
  * Voice replies are short and go whole to the most expressive model, so the intonation does not restart between parts.
  */
 const speakNow=useCallback(async(item:QueuedReply)=>{
  const parts=speechParts(speechText(item.text),1400);
  if(!parts.length||!bridge||phaseRef.current==='off'){if(phaseRef.current!=='off')setPhase('listening');return;}
  const audio=parts.map(part=>speech(part));
  setPhase('speaking');spoken.current={text:item.text,until:Infinity};
  const current=playSpeech(parts,async part=>await audio[parts.indexOf(part)]??null);
  playback.current=current;
  await current.done;
  // Her last words may still reach the transcription a moment after she stops.
  if(spoken.current.text===item.text)spoken.current={text:item.text,until:Date.now()+3000};
  if(playback.current!==current)return;
  playback.current=null;
  if((phaseRef.current as VoicePhase)!=='speaking')return;
  setPhase(foreground.current?'thinking':'listening');
  if(item.requestFiles)setFilesRequested(item.requestFiles);
  pump();
 },[bridge]);

 /** Speaks the next queued reply when she is listening, quiet, and the person has not spoken for a moment. */
 const pump=useCallback(()=>{
  if(pumpTimer.current){clearTimeout(pumpTimer.current);pumpTimer.current=null;}
  if(!queue.current.length||phaseRef.current==='off')return;
  const quiet=Date.now()-lastHeard.current;
  if(phaseRef.current!=='listening'||greeting.current||waiting.current||playback.current||quiet<QUIET_MS){
   pumpTimer.current=setTimeout(()=>pump(),Math.max(300,QUIET_MS-quiet));return;
  }
  void speakNow(queue.current.shift()!);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);

 /** The person interrupted her: the speech stops at once and she listens (the interrupted reply is not repeated). */
 const interrupt=()=>{
  const current=playback.current;if(!current)return;
  playback.current=null;current.stop();
  spoken.current={text:spoken.current.text,until:Date.now()+3000};
  setPhase(foreground.current?'thinking':'listening');
 };

 /** A reply that arrived: the foreground one right after the waiting phrase, the others at the next quiet moment. */
 const deliver=useCallback(async(requestId:string,item:QueuedReply)=>{
  if(foreground.current===requestId){
   await waiting.current?.done;waiting.current=null;
   if(foreground.current!==requestId||phaseRef.current!=='thinking'){queue.current.push(item);pump();return;}
   foreground.current=null;void speakNow(item);return;
  }
  queue.current.push(item);pump();
 },[speakNow,pump]);

 /** Leaves the foreground: she says she goes on working (unless told already) and listens again. */
 const toBackground=useCallback(async(requestId:string,phrase:boolean)=>{
  if(foreground.current!==requestId)return;
  await waiting.current?.done;
  if(foreground.current!==requestId||phaseRef.current!=='thinking')return;
  if(phrase){const current=playKept(pick(BACKGROUND));waiting.current=current;await current.done;if(waiting.current===current)waiting.current=null;}
  if(foreground.current!==requestId||phaseRef.current!=='thinking')return;
  foreground.current=null;setPhase('listening');pump();
 },[pump]);

 /**
  * Sends what was said (and the files chosen in the window, uploaded first as chat attachments, followed in the
  * movements panel) and follows the request until its reply, in the foreground for a few seconds and then in the
  * background, while the conversation goes on.
  */
 const ask=useCallback(async(text:string,files:readonly File[]=[],intent?:VoiceFileRequest)=>{
  const id=conversation.current;if(!id||!sophia)return;
  const requestId=crypto.randomUUID();
  const live=()=>inflight.current.has(requestId)&&phaseRef.current!=='off'&&conversation.current===id;
  inflight.current.add(requestId);track();foreground.current=requestId;setPhase('thinking');
  const end=()=>{inflight.current.delete(requestId);track();if(foreground.current===requestId){foreground.current=null;if(phaseRef.current==='thinking')setPhase('listening');}};
  // "Um segundo, vou conferir": she says she heard while the reply is made (the greeting, if still playing, ends first).
  greeting.current?.stop();greeting.current=null;
  waiting.current?.stop();waiting.current=playKept(pick(intent?RECEIVED[intent.action]:!SENDING_FILES.test(text)&&ABOUT_DOCUMENTS.test(text)?WAITING.documents:WAITING.general));
  // The temporary conversation was being created while she greeted; the request needs it.
  if(!await created.current){
   if(!live())return;
   waiting.current?.stop();waiting.current=null;toast.error(failure('unavailable'));stop();return;
  }
  if(!live())return;
  const documentIds:string[]=[];
  for(const file of files){
   const documentId=crypto.randomUUID(),movement=uploads.track({token:documentId,name:file.name,size:file.size,label:'Conversa por voz'});
   const result=await sophia.uploadDocument({documentId,file,conversationId:id,mode:'chat'}).catch(()=>null);
   if(result?.ok)movement.done();else movement.fail();
   if(!live())return;
   if(!result?.ok){waiting.current?.stop();waiting.current=null;end();toast.error('Não consegui enviar '+file.name+'. Tente novamente.');return;}
   documentIds.push(result.data.id);
  }
  let run=await sophia.submit({conversationId:id,requestId,message:text,purpose:'voice',...(documentIds.length?{documentIds}:{})}).catch(()=>null);
  if(!live())return;
  if(run&&!run.ok&&run.code==='conversation_busy'){
   waiting.current?.stop();waiting.current=null;end();
   toast.info('A Sophia já está com três pedidos em andamento. Peça de novo quando um terminar.');return;
  }
  // Files: after "Recebi os arquivos, vou tratar agora" the treatment goes on in the background right away.
  if(intent)void toBackground(requestId,false);
  const started=Date.now();
  // In the foreground she says what she is doing when the work reaches a new real stage.
  let lastStage='',lastSaid=Date.now();
  const narrate=(stage:string|undefined)=>{
   if(foreground.current!==requestId)return;
   if(Date.now()-started>FOREGROUND_MS){void toBackground(requestId,true);return;}
   if(waiting.current||Date.now()-lastSaid<6000)return;
   const phrases=stage&&stage!==lastStage?STAGES[stage]:undefined;
   if(stage)lastStage=stage;
   if(!phrases)return;
   lastSaid=Date.now();const current=playKept(pick(phrases));waiting.current=current;
   void current.done.then(()=>{if(waiting.current===current)waiting.current=null;});
  };
  void waiting.current?.done.then(()=>{lastSaid=Date.now();});
  while(live()&&run?.ok&&run.data.status!=='completed'&&run.data.status!=='failed'){
   narrate(run.data.progress?.stage);
   run=await sophia.status({conversationId:id,requestId,wait:true}).catch(()=>null);
   // A connection hiccup is retried; only a refusal of the request ends it.
   if(!run?.ok&&live()){await new Promise(resolve=>setTimeout(resolve,1500));run=await sophia.status({conversationId:id,requestId}).catch(()=>null);}
  }
  if(!live())return;
  const reply=run?.ok&&run.data.status==='completed'?run.data.result:null;
  if(reply?.text){
   // Documents found in a client folder open in the global viewer, over whatever page is on screen.
   const found=(reply.reply?.retrievedDocuments??[]).filter(item=>item.area==='client').map(item=>({id:item.id,name:item.name,mime_type:item.mimeType,byte_size:item.bytes}));
   if(found.length)setDocuments(found);
   const item={text:reply.text,requestFiles:reply.reply?.requestFiles??null};
   inflight.current.delete(requestId);track();
   void deliver(requestId,item);return;
  }
  if(foreground.current===requestId){waiting.current?.stop();waiting.current=null;}
  end();
  toast.error(text?'Não consegui concluir o pedido "'+(text.length>60?text.slice(0,57)+'…':text)+'".':'Não consegui concluir o pedido. Pode repetir?');
 },[sophia,stop,deliver,toBackground]);

 /** `recent` is the audio heard just before an activation phrase, sent first so the request said with it is kept. */
 const start=useCallback(async(recent:ArrayBuffer[]=[])=>{
  if(!bridge||!sophia){toast.error('Reabra o Edict para usar a conversa por voz.');return;}
  if(phaseRef.current!=='off')return;
  setPhase('connecting');restarts.current=0;
  const calledByName=recent.length>0,id=crypto.randomUUID();
  conversation.current=id;setPending([...pendingIds(),id]);awaitingName.current=calledByName;
  // Called by name: "Oi! Pode falar" right away, from this computer, while the rest starts.
  if(calledByName){
   const current=playKept(pick(READY));
   greeting.current=current;void current.done.then(()=>{if(greeting.current===current)greeting.current=null;});
  }
  // The temporary conversation is created meanwhile; only the first request waits for it.
  created.current=sophia.saveWorkspace({conversationId:id}).then(result=>result.ok).catch(()=>false);
  // The transcription and the microphone start together (audio is sent once listening).
  const [session,started]=await Promise.all([
   bridge.start(),
   // Not while the greeting plays or she thinks or speaks: her own audio would be transcribed as a request. Silence goes
   // instead, so the transcription keeps its connection open during long tasks.
   // While she speaks the microphone stays open (with echo cancellation), so the person can interrupt her.
   startMicrophone(chunk=>{
    if(phaseRef.current==='listening'&&!greeting.current||phaseRef.current==='speaking')bridge.audio(chunk);
    else if(phaseRef.current!=='off'&&phaseRef.current!=='connecting')bridge.audio(new ArrayBuffer(chunk.byteLength));
   }).catch(()=>null),
  ]);
  // The person may have closed the voice while it was starting.
  if((phaseRef.current as VoicePhase)!=='connecting'){started?.stop();return;}
  if(!session.ok){started?.stop();toast.error(failure(session.code));stop();return;}
  if(!started){toast.error(failure('microphone'));stop();return;}
  microphone.current=started;
  // A request said together with the name is kept (only what follows the name counts).
  for(const chunk of recent)bridge.audio(chunk);
  setPhase('listening');
 },[bridge,sophia,stop]);

 // Transcription events from the main process.
 useEffect(()=>bridge?.onEvent((event:VoiceEvent)=>{
  if(phaseRef.current==='off')return;
  // The person is talking: replies that arrived meanwhile wait for a quiet moment.
  const echo=(text:string)=>(phaseRef.current==='speaking'||Date.now()<spoken.current.until)&&isEcho(text,spoken.current.text);
  if(event.type==='partial'){
   if(!event.text.trim()||echo(event.text))return;
   lastHeard.current=Date.now();
   // The person started talking over her (a few words that are not her own): she stops and listens.
   if(phaseRef.current==='speaking'&&event.text.trim().split(/\s+/).length>=2)interrupt();
   return;
  }
  if(event.type==='committed'){
   if(echo(event.text))return;
   lastHeard.current=Date.now();
   if(phaseRef.current==='speaking')interrupt();
   // "Para", "espera": only to stop her talking.
   if(HUSH.test(event.text))return;
   if(phaseRef.current!=='listening')return;
   // Right after the activation, the audio heard around the name may carry earlier speech: only what follows the name
   // counts, until the name itself is transcribed or the person speaks after the greeting.
   let text:string|null;
   if(awaitingName.current){
    text=afterWakePhrase(event.text);
    // Without the name: during the greeting, or a loose word or two (a misheard call, an "oi"), it is not a request.
    if(text===null){if(greeting.current||event.text.trim().split(/\s+/).length<=2)return;text=withoutWakePhrase(event.text);}
    // Only the name: she already said "pode falar" and keeps waiting.
    if(!text)return;
    awaitingName.current=false;
   }else text=withoutWakePhrase(event.text);
   // A goodbye ("tchau", "ok, obrigado", "até mais") ends the conversation after a short farewell.
   const farewell=text?farewellKind(text):null;
   if(farewell){
    setPhase('speaking');
    const current=playKept(pick(FAREWELL[farewell]));playback.current=current;
    void current.done.then(()=>{if(playback.current===current)stop();});
    return;
   }
   restarts.current=0;
   if(text)void ask(text);
   return;
  }
  if(event.type==='error'&&FATAL.has(event.code)){toast.error(failure(event.code));stop();return;}
  // A dropped connection or the session's time limit: a new one keeps the conversation going, without ending it (a few
  // tries in a row at most; a transcription in between resets the count).
  if(event.type==='error'||event.type==='closed'){
   if(reconnecting.current)return;
   if(restarts.current>=3){toast.error(failure('connection'));stop();return;}
   restarts.current++;reconnecting.current=true;
   void bridge.start().then(result=>{reconnecting.current=false;if(!result.ok&&phaseRef.current!=='off'){toast.error(failure(result.code));stop();}});
  }
 }),[bridge,ask,stop]);

 useEffect(()=>()=>{if(pumpTimer.current)clearTimeout(pumpTimer.current);microphone.current?.stop();playback.current?.stop();greeting.current?.stop();waiting.current?.stop();void bridge?.stop();discard(conversation.current);},[bridge,discard]);
 /**
  * Files chosen or dropped in the window: they go to the Sophia as the next request, with the client and the action
  * confirmed before the window opened, so she goes straight to the work.
  */
 const sendFiles=useCallback((files:File[])=>{
  const intent=filesRequested;setFilesRequested(null);
  if(phaseRef.current==='off'||!files.length||!intent)return;
  const action=intent.action==='treat'?'tratar e guardar':'guardar como estão';
  void ask(`Enviei ${files.length===1?'o arquivo':`os ${files.length} arquivos`} pela janela para ${action} na pasta do cliente ${intent.client}, como combinamos.`,files,intent);
 },[ask,filesRequested]);
 return {phase,working,start,stop,available:!!bridge&&!!sophia,documents,closeDocuments:()=>setDocuments([]),
  filesRequested,sendFiles,closeFiles:()=>setFilesRequested(null)};
}
