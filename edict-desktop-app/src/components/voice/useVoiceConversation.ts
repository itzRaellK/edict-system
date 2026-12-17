import {useCallback,useEffect,useRef,useState} from 'react';
import {afterWakePhrase,farewellKind,isEcho,voiceRecordDecision,withoutWakePhrase,type VoiceEvent} from '../../../shared/voice';
import type {RecordChange,RecordChangeDecision,SophiaProgress,VoiceFileRequest} from '../../../shared/sophia';
import type {NeuralState} from '../../ambient/OrbMotion';
import {orbStateByProgress} from '../../ambient/sophiaOrbState';
import {toast} from '../toast';
import {discardLeftTemporary,discardTemporary,keepTemporary} from '../sophia/temporary-conversations';
import {uploads} from '../clients/upload-queue';
import {useSessionCache} from '../data/session-cache';
import type {ViewerItem} from '../viewer/FileViewer';
import {playSpeech,speechParts,speechText,startMicrophone,type Microphone,type SpeechPlayback} from './audio';
import {KEPT_PHRASES,VOICE_SCOPES,pickPhrase,scopeOf,type VoiceScope} from '../../../shared/voice-scopes';

export type VoicePhase='off'|'connecting'|'listening'|'thinking'|'speaking';
const failures:Record<string,string>={
 denied:'Sua sessão não permite usar a voz. Entre de novo.',microphone:'Permita o uso do microfone para conversar por voz.',
 quota_exceeded:'O limite de uso da voz acabou. Tente mais tarde.',auth_error:'Não consegui autorizar a voz. Tente novamente.',
 connection:'A conexão da voz caiu. Chame a Sophia de novo.',
};
/** Errors that a new connection does not fix: the voice ends. Others (a dropped connection) reconnect by themselves. */
const FATAL=new Set(['denied','quota_exceeded','auth_error','unaccepted_terms','insufficient_audio_activity_permanent']);
const failure=(code:string)=>failures[code]??'Não consegui iniciar a conversa por voz. Tente novamente.';

/** Only asking her to stop talking: the speech stops and nothing is sent as a request. */
const HUSH=/^\s*(?:(?:ok|tá|ta|tudo bem)[\s,.!]*)?(?:para|pare|parar|pode parar|chega|espera|espere|peraí|pera aí|pera|silêncio|silencio|calma|shh+)[\s,.!]*(?:sophia|sofia|por favor)?[\s,.!]*$/i;
/** The phrases of the catalog (voice-scopes.ts), made once and played from this computer, so they start at once. */
const readyAudio=new Map<string,Promise<Uint8Array|null>>();
/**
 * Audio of one phrase or reply, always with the same voice model (chosen in the backend, with a fixed seed). A refusal
 * (the voice service accepts few requests at once) is tried again after a pause: the voice never switches models.
 */
async function speech(text:string,keep=false):Promise<Uint8Array|null>{
 const bridge=window.edict?.voice;if(!bridge)return null;
 for(let attempt=0;attempt<3;attempt++){
  const result=await bridge.speak({text,...(keep?{keep:true}:{})}).catch(()=>null);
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
  for(const text of KEPT_PHRASES)if(!readyAudio.has(text)){const audio=speech(text,true);readyAudio.set(text,audio);await audio;}
 })().finally(()=>{warming=null;for(const [text,audio] of readyAudio)void audio.then(bytes=>{if(!bytes&&readyAudio.get(text)===audio)readyAudio.delete(text);});});
}


/** Silence of the person (no words being transcribed) before something that arrived meanwhile is spoken. */
const QUIET_MS=1200;
/** Words of the person needed to interrupt her (fewer may be a piece of her own voice transcribed wrong). */
const INTERRUPT_WORDS=3;
/** A reply ready while the person may be talking: spoken at the next quiet moment, in order. */
interface RecordReview {requestId:string;change:RecordChange}
interface QueuedReply {text:string;requestFiles:VoiceFileRequest|null;end?:boolean;record?:RecordReview}

function recordReceipt(change:RecordChange){
 if(change.state==='discarded')return 'A proposta foi descartada.';
 const applied=change.items?.filter(item=>item.result==='applied').length??1;
 const failed=change.items?.filter(item=>item.result==='failed').length??0;
 if(!applied)return 'Nenhum registro foi alterado. Confira o resultado na tela.';
 return `${applied===1?'Um registro foi processado conforme a proposta.':`${applied} registros foram processados conforme a proposta.`}${failed?' Confira na tela os itens recusados.':''}`;
}

/**
 * Voice conversation with the Sophia. It is temporary: it does not enter the chat list, keeps the context of what was
 * said while it lasts (a server conversation is needed for that) and is permanently deleted when it ends, so no history
 * is left. The speech is transcribed in real time; when the person stops talking, the text goes to the Sophia as a
 * voice request (short, spoken answers).
 *
 * Requests run in parallel (up to three per conversation). While a request runs she says what is really being done,
 * with phrases of the scope the backend reports (voice-scopes.ts): searching a folder, reading, treating, saving... When a
 * long task starts she says so and listens again, and that task goes on in the background; its next stages and its reply
 * are spoken at the next quiet moment, one at a time (replies first; an old stage is replaced by a newer one). The
 * microphone stays open while she speaks: clear words of the person interrupt her, and "para" only silences her.
 */
export function useVoiceConversation(){
 const bridge=window.edict?.voice,sophia=window.edict?.sophia;
 const cache=useSessionCache();
 const [phase,setPhaseState]=useState<VoicePhase>('off'),[documents,setDocuments]=useState<ViewerItem[]>([]),[filesRequested,setFilesRequested]=useState<VoiceFileRequest|null>(null);
 const [working,setWorking]=useState(0);
 const [foregroundProgress,setForegroundProgress]=useState<SophiaProgress>();
 const [audible,setAudible]=useState(false);
 const [recordReview,setRecordReview]=useState<RecordReview|null>(null),[recordBusy,setRecordBusy]=useState(false);
 const reviewing=useRef<RecordReview|null>(null),spokenProposal=useRef<string|null>(null),recordSkip=useRef<string[]>([]);
 const deciding=useRef<Promise<string|null>|null>(null);
 const soundSources=useRef(new Map<symbol,()=>number>()),microphoneLevel=useRef(0);
 const phaseRef=useRef<VoicePhase>('off'),conversation=useRef<string|null>(null);
 const microphone=useRef<Microphone|null>(null),playback=useRef<SpeechPlayback|null>(null),greeting=useRef<SpeechPlayback|null>(null),restarts=useRef(0);
 const waiting=useRef<SpeechPlayback|null>(null);
 /** Requests of this conversation still being worked on, and the one in the foreground (if any). */
 const inflight=useRef(new Set<string>()),foreground=useRef<string|null>(null);
 const queue=useRef<QueuedReply[]>([]),lastHeard=useRef(0),pumpTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 /** The newest stage of a background task, said at the next quiet moment (replaced by a newer one, dropped by its reply). */
 const status=useRef<{requestId:string;text:string}|null>(null);
 /** After an activation by name, only what comes after the name counts (speech before it and noise are ignored). */
 const awaitingName=useRef(false);
 /** Whether the temporary conversation was created (it is created while the voice starts). */
 const created=useRef<Promise<boolean>>(Promise.resolve(false));
 const reconnecting=useRef(false);
 /** What she is saying (or just said, until `until`): what the microphone hears of it is echo, not the person. */
 const spoken=useRef({text:'',until:0});
 const setPhase=(next:VoicePhase)=>{phaseRef.current=next;setPhaseState(next);};
 const stopWaiting=()=>{waiting.current?.stop();waiting.current=null;};
 /** Saying goodbye: what is heard from now on is ignored, and the voice ends after her last words. */
 const closing=useRef(false),stopRef=useRef<()=>void>(()=>{});
 const track=()=>setWorking(inflight.current.size);
 const readLevel=()=>{
  let volume=0;
  for(const read of soundSources.current.values())volume=Math.max(volume,read());
  return soundSources.current.size?volume:phaseRef.current==='listening'?microphoneLevel.current:0;
 };
 const playWithFeedback=(parts:string[],fetchAudio:Parameters<typeof playSpeech>[1])=>{
  const key=Symbol();
  return playSpeech(parts,fetchAudio,source=>{
   if(source)soundSources.current.set(key,source);else soundSources.current.delete(key);
   setAudible(soundSources.current.size>0);
  });
 };

 /** Permanently deletes the temporary conversation (and its messages); a refusal is retried, then on the next start. */
 const discard=useCallback((id:string|null)=>discardTemporary(id),[]);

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
   const result=run?.ok&&run.data.status==='completed'?run.data.result:null;
   const text=result?.reply?.recordChange?.state==='pending'?'A proposta ficou sem confirmação porque a conversa por voz foi encerrada.':result?.text;
   if(text)toast.info('Sophia: '+(text.length>220?text.slice(0,217)+'…':text));
   else if(run?.ok)toast.error('A Sophia não conseguiu concluir um pedido da conversa por voz.');
  })).finally(()=>discard(id));
 },[sophia,discard]);

 const stop=useCallback(()=>{
  setPhase('off');setFilesRequested(null);setForegroundProgress(undefined);microphoneLevel.current=0;reconnecting.current=false;closing.current=false;
  microphone.current?.stop();microphone.current=null;playback.current?.stop();playback.current=null;greeting.current?.stop();greeting.current=null;
  stopWaiting();queue.current=[];status.current=null;foreground.current=null;
  reviewing.current=null;spokenProposal.current=null;recordSkip.current=[];setRecordReview(null);setRecordBusy(false);
  if(pumpTimer.current){clearTimeout(pumpTimer.current);pumpTimer.current=null;}
  void bridge?.stop();
  const id=conversation.current,left=[...inflight.current];conversation.current=null;inflight.current.clear();track();
  const finish=()=>{if(id&&left.length)finishLater(id,left);else discard(id);};
  if(deciding.current)void deciding.current.finally(finish);else finish();
 },[bridge,discard,finishLater]);

 stopRef.current=stop;

 // A voice conversation left by a closed app is deleted now.
 useEffect(()=>{
  discardLeftTemporary();
 },[discard]);

 /** A phrase of the catalog, played from this computer. */
 const playKept=(text:string)=>{if(!readyAudio.has(text))readyAudio.set(text,speech(text,true));return playWithFeedback([text],async()=>await readyAudio.get(text)??null);};

 /**
  * Speaks one reply (or a stage of a background task, `kept`) now and listens again; the window to send files opens
  * only after she finished saying what to send. Replies are short and go whole, so the intonation does not restart.
  */
 const speakNow=useCallback(async(item:QueuedReply,kept=false)=>{
  if(item.record){reviewing.current=item.record;spokenProposal.current=null;recordSkip.current=[];setRecordReview(item.record);}
  const parts=kept?[item.text]:speechParts(speechText(item.text),1400);
  if(!parts.length||!bridge||phaseRef.current==='off'){if(phaseRef.current!=='off')setPhase('listening');return;}
  const audio=kept?null:parts.map(part=>speech(part));
  setPhase('speaking');spoken.current={text:item.text,until:Infinity};if(item.end)closing.current=true;
  const current=kept?playKept(item.text):playWithFeedback(parts,async part=>await audio![parts.indexOf(part)]??null);
  playback.current=current;
  await current.done;
  // Her last words may still reach the transcription a moment after she stops.
  if(spoken.current.text===item.text)spoken.current={text:item.text,until:Date.now()+3000};
  if(playback.current!==current)return;
  playback.current=null;
  if((phaseRef.current as VoicePhase)!=='speaking')return;
  setPhase(foreground.current?'thinking':'listening');
  if(item.record&&current.played&&reviewing.current?.requestId===item.record.requestId)spokenProposal.current=item.record.requestId;
  // She said goodbye (the model understood it from the context): the voice ends after her words.
  if(item.end){stopRef.current();return;}
  if(item.requestFiles)setFilesRequested(item.requestFiles);
  pump();
 },[bridge]);

 /**
  * Speaks what arrived meanwhile when she is listening and the person is not saying words: the replies first, in order,
  * then the newest stage of a background task.
  */
 const pump=useCallback(()=>{
  if(pumpTimer.current){clearTimeout(pumpTimer.current);pumpTimer.current=null;}
  if(status.current&&!inflight.current.has(status.current.requestId))status.current=null;
  const index=queue.current.findIndex(item=>!item.record||reviewing.current?.change.state!=='pending');
  if(index<0&&!status.current||phaseRef.current==='off')return;
  const quiet=Date.now()-lastHeard.current;
  if(phaseRef.current!=='listening'||greeting.current||waiting.current||playback.current||quiet<QUIET_MS){
   pumpTimer.current=setTimeout(()=>pump(),Math.max(300,QUIET_MS-quiet));return;
  }
  if(index>=0){void speakNow(queue.current.splice(index,1)[0]!);return;}
  const stage=status.current!;status.current=null;
  void speakNow({text:stage.text,requestFiles:null},true);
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
   foreground.current=null;
   if(item.record&&reviewing.current?.change.state==='pending'){setPhase('listening');queue.current.push(item);pump();return;}
   void speakNow(item);return;
  }
  queue.current.push(item);pump();
 },[speakNow,pump]);

 const decideRecord=useCallback((requestId:string,decision:RecordChangeDecision['decision'],skip?:string[]):Promise<string|null>=>{
  const conversationId=conversation.current,review=reviewing.current;
  if(!sophia||!conversationId||review?.requestId!==requestId||review.change.state!=='pending')return Promise.resolve('Esta proposta não está mais disponível.');
  if(deciding.current)return Promise.resolve('A decisão está sendo registrada.');
  if(decision==='apply'&&review.change.items&&!review.change.items.some(item=>!item.blocked&&!skip?.includes(item.key)))
   return Promise.resolve('Selecione pelo menos um item na proposta.');
  setRecordBusy(true);
  const work=(async()=>{
   const result=await sophia.decideRecordChange({conversationId,requestId,decision,skip}).catch(()=>null);
   if(!result?.ok)return 'Não consegui registrar a decisão. Confira a proposta e tente de novo.';
   if(result.data.change.state==='applied')cache?.invalidateQueries();
   const text=recordReceipt(result.data.change);
   if(conversation.current!==conversationId){toast.info('Sophia: '+text);return null;}
   const updated={requestId,change:result.data.change};
   reviewing.current=updated;spokenProposal.current=null;setRecordReview(updated);
   queue.current.unshift({text,requestFiles:null});pump();
   return null;
  })().finally(()=>{deciding.current=null;if(conversation.current===conversationId)setRecordBusy(false);});
  deciding.current=work;
  return work;
 },[sophia,pump,cache]);

 const closeRecord=useCallback(()=>{
  const review=reviewing.current;
  if(!review||deciding.current)return;
  if(review.change.state==='pending'){
   void decideRecord(review.requestId,'discard').then(error=>{
    if(error){toast.error(error);return;}
    if(reviewing.current?.requestId===review.requestId){reviewing.current=null;setRecordReview(null);}
   });return;
  }
  reviewing.current=null;spokenProposal.current=null;setRecordReview(null);pump();
 },[decideRecord,pump]);

 /** A long task started (she already said what it is): it goes on in the background and she listens again. */
 const toBackground=useCallback(async(requestId:string)=>{
  if(foreground.current!==requestId)return;
  await waiting.current?.done;
  if(foreground.current!==requestId||phaseRef.current!=='thinking')return;
  foreground.current=null;setPhase('listening');pump();
 },[pump]);

 /**
  * Says the real moment of a request (a scope of the catalog), once per scope: in the foreground right after what she is
  * saying, in the background at the next quiet moment. A long scope sends the request to the background.
  */
 const announce=useCallback((requestId:string,scope:VoiceScope)=>{
  const text=pickPhrase(scope);
  if(foreground.current!==requestId){status.current={requestId,text};pump();return;}
  // Chained after what she is saying now; stopping the chain stops the phrase too.
  const previous=waiting.current;
  let inner:SpeechPlayback|null=null,stopped=false;
  const current:SpeechPlayback={done:(async()=>{
   await previous?.done;
   if(stopped||foreground.current!==requestId||phaseRef.current!=='thinking')return;
   inner=playKept(text);await inner.done;
  })(),stop(){stopped=true;inner?.stop();}};
  waiting.current=current;
  void current.done.then(()=>{if(waiting.current===current)waiting.current=null;if(VOICE_SCOPES[scope].long)void toBackground(requestId);});
 },[pump,toBackground]);

 /**
  * Sends what was said (and the files chosen in the window, uploaded first as chat attachments, followed in the
  * movements panel) and follows the request until its reply, in the foreground for a few seconds and then in the
  * background, while the conversation goes on.
  */
 const ask=useCallback(async(text:string,files:readonly File[]=[],intent?:VoiceFileRequest)=>{
  const id=conversation.current;if(!id||!sophia)return;
  const requestId=crypto.randomUUID();
  const live=()=>inflight.current.has(requestId)&&phaseRef.current!=='off'&&conversation.current===id;
  inflight.current.add(requestId);track();foreground.current=requestId;setForegroundProgress(undefined);setPhase('thinking');
  const end=()=>{inflight.current.delete(requestId);track();if(foreground.current===requestId){foreground.current=null;if(phaseRef.current==='thinking')setPhase('listening');}};
  // Acknowledge the files after upload, or acknowledge a spoken request until the backend reports progress.
  greeting.current?.stop();greeting.current=null;stopWaiting();
  const said=new Set<VoiceScope>();
  // A short reply of the person ("beleza", "valeu, era isso") gets a quick answer: no "um segundo" before it.
  const short=!intent&&text.trim().split(/\s+/).length<=3;
  const first:VoiceScope=intent?(intent.action==='treat'?'received_treat':'received_store'):'understanding';
  if(!intent){said.add(first);if(!short)announce(requestId,first);}
  // The temporary conversation was being created while she greeted; the request needs it.
  if(!await created.current){
   if(!live())return;
   stopWaiting();toast.error(failure('unavailable'));stop();return;
  }
  if(!live())return;
  const documentIds:string[]=[];
  for(const file of files){
   const documentId=crypto.randomUUID(),movement=uploads.track({token:documentId,name:file.name,size:file.size,label:'Conversa por voz'});
   const result=await sophia.uploadDocument({documentId,file,conversationId:id,mode:'chat'}).catch(()=>null);
   if(result?.ok)movement.done();else movement.fail();
   if(!live())return;
   if(!result?.ok){stopWaiting();end();toast.error('Não consegui enviar '+file.name+'. Tente novamente.');return;}
   documentIds.push(result.data.id);
  }
  if(intent){said.add(first);announce(requestId,first);}
  let run=await sophia.submit({conversationId:id,requestId,message:text,purpose:'voice',...(documentIds.length?{documentIds,...(intent?{documentAction:intent.action}:{})}:{})}).catch(()=>null);
  if(!live())return;
  if(run&&!run.ok&&run.code==='conversation_busy'){
   stopWaiting();end();
   toast.info('A Sophia já está com três pedidos em andamento. Peça de novo quando um terminar.');return;
  }
  // Each real moment reported by the backend is said once (see voice-scopes.ts); unknown moments are silent.
  const narrate=(progress:Parameters<typeof scopeOf>[0])=>{
   const scope=scopeOf(progress);
   if(!scope||said.has(scope))return;
   said.add(scope);announce(requestId,scope);
  };
  while(live()&&run?.ok&&run.data.status!=='completed'&&run.data.status!=='failed'){
   const progress=run.data.progress;
   if(progress&&foreground.current===requestId){
    setForegroundProgress(previous=>(previous?.sequence??0)<progress.sequence?progress:previous);
   }
   narrate(run.data.progress);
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
   const change=reply.reply?.recordChange;
   const item={text:reply.text,requestFiles:reply.reply?.requestFiles??null,end:reply.reply?.endConversation===true,
    ...(change?.state==='pending'?{record:{requestId,change}}:{})};
   inflight.current.delete(requestId);track();
   // The reply concludes the request: a stage of it not said yet is no longer news.
   if(status.current?.requestId===requestId)status.current=null;
   void deliver(requestId,item);return;
  }
  if(foreground.current===requestId){stopWaiting();}
  end();
  // Files: the request text is the internal note of the window, not something the person said.
  toast.error(intent?(intent.action==='treat'?'Não consegui tratar os arquivos enviados. Tente de novo.':'Não consegui guardar os arquivos enviados. Tente de novo.')
   :text?'Não consegui concluir o pedido "'+(text.length>60?text.slice(0,57)+'…':text)+'".':'Não consegui concluir o pedido. Pode repetir?');
 },[sophia,stop,deliver,announce]);

 /** `recent` is the audio heard just before an activation phrase, sent first so the request said with it is kept. */
 const start=useCallback(async(recent:ArrayBuffer[]=[])=>{
  if(!bridge||!sophia){toast.error('Reabra o Edict para usar a conversa por voz.');return;}
  if(phaseRef.current!=='off')return;
  setPhase('connecting');restarts.current=0;
  const calledByName=recent.length>0,id=crypto.randomUUID();
  conversation.current=id;keepTemporary(id);awaitingName.current=calledByName;
  // Called by name: "Oi! Pode falar" right away, from this computer, while the rest starts.
  if(calledByName){
   const current=playKept(pickPhrase('called'));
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
    if(phaseRef.current==='listening'&&!greeting.current){
     const samples=new Int16Array(chunk);
     let energy=0;
     for(let i=0;i<samples.length;i+=8)energy+=(samples[i]!/32768)**2;
     microphoneLevel.current=Math.min(1,Math.sqrt(energy/Math.max(1,Math.ceil(samples.length/8)))*5);
    }else microphoneLevel.current=0;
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
  if(phaseRef.current==='off'||closing.current)return;
  // The person is talking: replies that arrived meanwhile wait for a quiet moment.
  const echo=(text:string)=>(phaseRef.current==='speaking'||Date.now()<spoken.current.until)&&isEcho(text,spoken.current.text);
  const words=(text:string)=>text.trim().split(/\s+/).filter(word=>/[\p{L}\p{N}]/u.test(word)).length;
  if(event.type==='partial'){
   // Noise and loose sounds do not count as the person talking (they would hold back what she has to say).
   if(words(event.text)<2||echo(event.text))return;
   lastHeard.current=Date.now();
   // The person started talking over her (clear words that are not her own): she stops and listens.
   if(phaseRef.current==='speaking'&&words(event.text)>=INTERRUPT_WORDS)interrupt();
   return;
  }
  if(event.type==='committed'){
   if(echo(event.text))return;
   const decision=voiceRecordDecision(event.text);
   const review=reviewing.current;
   if(decision&&phaseRef.current==='listening'&&review?.change.state==='pending'&&spokenProposal.current===review.requestId){
    lastHeard.current=Date.now();
    if(deciding.current)return;
    void decideRecord(review.requestId,decision,decision==='apply'?recordSkip.current:undefined).then(error=>{
     if(error&&reviewing.current?.requestId===review.requestId){queue.current.unshift({text:error,requestFiles:null});pump();}
    });
    return;
   }
   if(words(event.text)>=1)lastHeard.current=Date.now();
   // While she speaks, only clear words or "para" interrupt her.
   if(phaseRef.current==='speaking'){if(words(event.text)<INTERRUPT_WORDS&&!HUSH.test(event.text))return;interrupt();}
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
    const phrase=pickPhrase(farewell);closing.current=true;spoken.current={text:phrase,until:Infinity};
   const current=playKept(phrase);playback.current=current;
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
 }),[bridge,ask,decideRecord,pump,stop]);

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
 const orbState:NeuralState=audible?'speaking':phase==='speaking'?'responding':phase==='thinking'
  ?(foregroundProgress?orbStateByProgress[foregroundProgress.stage]:'thinking'):phase==='listening'?'listening':'idle';
 return {phase,orbState,readLevel,working,start,stop,available:!!bridge&&!!sophia,documents,closeDocuments:()=>setDocuments([]),
  filesRequested,sendFiles,closeFiles:()=>setFilesRequested(null),recordReview,recordBusy,decideRecord,closeRecord,
  setRecordSkip:(requestId:string,keys:string[])=>{if(reviewing.current?.requestId===requestId)recordSkip.current=keys;}};
}
