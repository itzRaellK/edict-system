import {useCallback,useEffect,useRef,useState} from 'react';
import {afterWakePhrase,farewellKind,withoutWakePhrase,type VoiceEvent} from '../../../shared/voice';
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
const ABOUT_DOCUMENTS=/document|arquivo|pasta|\b(rg|cnh|cpf|cnpj)\b|identidade|certid|contrato|comprovante|procura[çc]|holerite|extrato|laudo|peti[çc]/i;
const pick=(list:readonly string[])=>list[Math.floor(Math.random()*list.length)]!;
/**
 * The short answers are made once per session with the most expressive voice model and played from this computer,
 * so they sound natural and start without waiting for the voice service.
 */
const readyAudio=new Map<string,Promise<Uint8Array|null>>();
const KEPT=[...READY,...RECEIVED.treat,...RECEIVED.store,...WAITING.documents,...WAITING.general,...FAREWELL.thanks,...FAREWELL.goodbye,...Object.values(STAGES).flat() as string[],...STILL];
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

/**
 * Voice conversation with the Sophia. It is temporary: it does not enter the chat list, keeps the context of what was
 * said while it lasts (a server conversation is needed for that) and is permanently deleted when it ends, so no history
 * is left. The speech is transcribed in real time; when the person stops talking, the text goes to the Sophia as a
 * voice request (short, spoken answers) and the reply is spoken. While she thinks or speaks, the microphone audio is
 * not sent (no echo; interrupting comes later), except during the short "pode falar".
 */
export function useVoiceConversation(){
 const bridge=window.edict?.voice,sophia=window.edict?.sophia;
 const [phase,setPhaseState]=useState<VoicePhase>('off'),[documents,setDocuments]=useState<ViewerItem[]>([]),[filesRequested,setFilesRequested]=useState<VoiceFileRequest|null>(null);
 const phaseRef=useRef<VoicePhase>('off'),conversation=useRef<string|null>(null),pendingRequest=useRef<string|null>(null);
 const microphone=useRef<Microphone|null>(null),playback=useRef<SpeechPlayback|null>(null),greeting=useRef<SpeechPlayback|null>(null),restarts=useRef(0);
 const waiting=useRef<SpeechPlayback|null>(null);
 /** After an activation by name, only what comes after the name counts (speech before it and noise are ignored). */
 const awaitingName=useRef(false);
 /** Whether the temporary conversation was created (it is created while the voice starts). */
 const created=useRef<Promise<boolean>>(Promise.resolve(false));
 const reconnecting=useRef(false);
 const setPhase=(next:VoicePhase)=>{phaseRef.current=next;setPhaseState(next);};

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

 const stop=useCallback(()=>{
  setPhase('off');pendingRequest.current=null;setFilesRequested(null);reconnecting.current=false;
  microphone.current?.stop();microphone.current=null;playback.current?.stop();playback.current=null;greeting.current?.stop();greeting.current=null;
  waiting.current?.stop();waiting.current=null;
  void bridge?.stop();
  const id=conversation.current;conversation.current=null;discard(id);
 },[bridge,discard]);

 // A voice conversation left by a closed app is deleted now.
 useEffect(()=>{
  const old=localStorage.getItem('edict.voice.conversation');if(old){localStorage.removeItem('edict.voice.conversation');setPending([...pendingIds(),old]);}
  for(const left of pendingIds())discard(left);
 },[discard]);

 /** A kept phrase (greeting or waiting), played from this computer. */
 const playKept=(text:string)=>{if(!readyAudio.has(text))readyAudio.set(text,speech(text,true));return playSpeech([text],async()=>await readyAudio.get(text)??null);};

 /**
  * Speaks the reply after the waiting phrase ends, then listens again. Voice replies are short and go whole to the
  * most expressive model, so the intonation does not restart between parts. Resolves when she finished speaking
  * (true) or was stopped (false).
  */
 const speak=useCallback(async(text:string):Promise<boolean>=>{
  const parts=speechParts(speechText(text),1400);
  if(!parts.length||!bridge){if(phaseRef.current!=='off')setPhase('listening');return phaseRef.current!=='off';}
  const audio=parts.map(part=>speech(part));
  await waiting.current?.done;waiting.current=null;
  if(phaseRef.current!=='thinking')return false;
  setPhase('speaking');
  const current=playSpeech(parts,async part=>await audio[parts.indexOf(part)]??null);
  playback.current=current;
  await current.done;
  if(playback.current!==current)return false;
  playback.current=null;if((phaseRef.current as VoicePhase)==='speaking')setPhase('listening');
  return (phaseRef.current as VoicePhase)!=='off';
 },[bridge]);

 /**
  * Sends what was said (and the files chosen in the window, uploaded first as chat attachments, followed in the
  * movements panel) and waits for the reply (the run is followed until it ends), then speaks it.
  */
 const ask=useCallback(async(text:string,files:readonly File[]=[],intent?:VoiceFileRequest)=>{
  const id=conversation.current;if(!id||!sophia)return;
  const requestId=crypto.randomUUID();pendingRequest.current=requestId;setPhase('thinking');
  // "Um segundo, vou conferir": she says she heard while the reply is made (the greeting, if still playing, ends first).
  greeting.current?.stop();greeting.current=null;
  waiting.current?.stop();waiting.current=playKept(pick(intent?RECEIVED[intent.action]:!SENDING_FILES.test(text)&&ABOUT_DOCUMENTS.test(text)?WAITING.documents:WAITING.general));
  // The temporary conversation was being created while she greeted; the request needs it.
  if(!await created.current){
   if(pendingRequest.current!==requestId||phaseRef.current==='off')return;
   waiting.current?.stop();waiting.current=null;toast.error(failure('unavailable'));stop();return;
  }
  if(pendingRequest.current!==requestId||phaseRef.current==='off')return;
  const documentIds:string[]=[];
  for(const file of files){
   const documentId=crypto.randomUUID(),movement=uploads.track({token:documentId,name:file.name,size:file.size,label:'Conversa por voz'});
   const result=await sophia.uploadDocument({documentId,file,conversationId:id,mode:'chat'}).catch(()=>null);
   if(result?.ok)movement.done();else movement.fail();
   if(pendingRequest.current!==requestId||(phaseRef.current as VoicePhase)==='off')return;
   if(!result?.ok){
    pendingRequest.current=null;waiting.current?.stop();waiting.current=null;
    toast.error('Não consegui enviar '+file.name+'. Tente novamente.');setPhase('listening');return;
   }
   documentIds.push(result.data.id);
  }
  let run=await sophia.submit({conversationId:id,requestId,message:text,purpose:'voice',...(documentIds.length?{documentIds}:{})}).catch(()=>null);
  // She says what she is doing when the work reaches a new real stage, or that she goes on after a long silence.
  let lastStage='',lastSaid=Date.now();
  const narrate=(stage:string|undefined)=>{
   if(waiting.current||pendingRequest.current!==requestId||Date.now()-lastSaid<6000)return;
   const phrases=stage&&stage!==lastStage?STAGES[stage]:undefined;
   const text=phrases?pick(phrases):Date.now()-lastSaid>20000?pick(STILL):null;
   if(stage)lastStage=stage;
   if(!text)return;
   lastSaid=Date.now();const current=playKept(text);waiting.current=current;
   void current.done.then(()=>{if(waiting.current===current)waiting.current=null;});
  };
  void waiting.current?.done.then(()=>{lastSaid=Date.now();});
  while(run?.ok&&run.data.status!=='completed'&&run.data.status!=='failed'&&pendingRequest.current===requestId){
   narrate(run.data.progress?.stage);
   run=await sophia.status({conversationId:id,requestId,wait:true}).catch(()=>null);
  }
  if(pendingRequest.current!==requestId||(phaseRef.current as VoicePhase)==='off')return;
  pendingRequest.current=null;
  if(run?.ok&&run.data.status==='completed'&&run.data.result?.text){
   // Documents found in a client folder open in the global viewer, over whatever page is on screen.
   const found=(run.data.result.reply?.retrievedDocuments??[]).filter(item=>item.area==='client').map(item=>({id:item.id,name:item.name,mime_type:item.mimeType,byte_size:item.bytes}));
   if(found.length)setDocuments(found);
   // She asked for the files: the window opens only after she finished saying what to send (and of which client).
   const requestFiles=run.data.result.reply?.requestFiles??null;
   void speak(run.data.result.text).then(finished=>{if(finished&&requestFiles)setFilesRequested(requestFiles);});return;
  }
  waiting.current?.stop();waiting.current=null;
  toast.error('Não consegui responder. Pode repetir?');setPhase('listening');
 },[sophia,speak,stop]);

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
   startMicrophone(chunk=>{
    if(phaseRef.current==='listening'&&!greeting.current)bridge.audio(chunk);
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
  if(event.type==='committed'){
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

 useEffect(()=>()=>{microphone.current?.stop();playback.current?.stop();greeting.current?.stop();waiting.current?.stop();void bridge?.stop();discard(conversation.current);},[bridge,discard]);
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
 return {phase,start,stop,available:!!bridge&&!!sophia,documents,closeDocuments:()=>setDocuments([]),
  filesRequested,sendFiles,closeFiles:()=>setFilesRequested(null)};
}
