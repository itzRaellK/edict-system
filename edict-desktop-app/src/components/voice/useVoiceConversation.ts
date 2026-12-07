import {useCallback,useEffect,useRef,useState} from 'react';
import {afterWakePhrase,farewellKind,withoutWakePhrase,type VoiceEvent} from '../../../shared/voice';
import {toast} from '../toast';
import type {ViewerItem} from '../viewer/FileViewer';
import {playSpeech,speechParts,speechText,startMicrophone,type Microphone,type SpeechPlayback} from './audio';

export type VoicePhase='off'|'connecting'|'listening'|'thinking'|'speaking';
const failures:Record<string,string>={
 denied:'Sua sessão não permite usar a voz. Entre de novo.',microphone:'Permita o uso do microfone para conversar por voz.',
 quota_exceeded:'O limite de uso da voz acabou. Tente mais tarde.',auth_error:'Não consegui autorizar a voz. Tente novamente.',
};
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
const ABOUT_DOCUMENTS=/document|arquivo|pasta|\b(rg|cnh|cpf|cnpj)\b|identidade|certid|contrato|comprovante|procura[çc]|holerite|extrato|laudo|peti[çc]/i;
const pick=(list:readonly string[])=>list[Math.floor(Math.random()*list.length)]!;
/**
 * The short answers are made once per session with the most expressive voice model and played from this computer,
 * so they sound natural and start without waiting for the voice service.
 */
const readyAudio=new Map<string,Promise<Uint8Array|null>>();
export function warmVoice(){
 const bridge=window.edict?.voice;if(!bridge)return;
 for(const text of [...READY,...WAITING.documents,...WAITING.general,...FAREWELL.thanks,...FAREWELL.goodbye])if(!readyAudio.has(text))readyAudio.set(text,bridge.speak({text,expressive:true}).then(result=>result.ok?result.data:null).catch(()=>null));
}

/**
 * Temporary voice conversations not deleted yet (app closed, or the deletion refused while a reply was pending), kept
 * here and deleted on the next start.
 */
const PENDING_KEY='edict.voice.conversations';
const pendingIds=():string[]=>{try{const value=JSON.parse(localStorage.getItem(PENDING_KEY)??'[]');return Array.isArray(value)?value.filter(item=>typeof item==='string'):[];}catch{return [];}};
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
 const [phase,setPhaseState]=useState<VoicePhase>('off'),[documents,setDocuments]=useState<ViewerItem[]>([]);
 const phaseRef=useRef<VoicePhase>('off'),conversation=useRef<string|null>(null),pendingRequest=useRef<string|null>(null);
 const microphone=useRef<Microphone|null>(null),playback=useRef<SpeechPlayback|null>(null),greeting=useRef<SpeechPlayback|null>(null),restarts=useRef(0);
 const waiting=useRef<SpeechPlayback|null>(null);
 /** After an activation by name, only what comes after the name counts (speech before it and noise are ignored). */
 const awaitingName=useRef(false);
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
  setPhase('off');pendingRequest.current=null;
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
 const playKept=(text:string)=>{if(!readyAudio.has(text))warmVoice();return playSpeech([text],async()=>await readyAudio.get(text)??null);};

 /**
  * Speaks the reply after the waiting phrase ends, then listens again. Voice replies are short and go whole to the
  * most expressive model, so the intonation does not restart between parts.
  */
 const speak=useCallback(async(text:string)=>{
  const parts=speechParts(speechText(text),1400);
  if(!parts.length||!bridge){if(phaseRef.current!=='off')setPhase('listening');return;}
  // A failure of the expressive model falls back to the regular one, so the reply is never silent.
  const regular=(part:string)=>bridge.speak({text:part}).then(result=>result.ok?result.data:null).catch(()=>null);
  const audio=parts.map(part=>bridge.speak({text:part,expressive:true}).then(result=>result.ok?result.data:regular(part)).catch(()=>regular(part)));
  await waiting.current?.done;waiting.current=null;
  if(phaseRef.current!=='thinking')return;
  setPhase('speaking');
  const current=playSpeech(parts,async part=>await audio[parts.indexOf(part)]??null);
  playback.current=current;
  void current.done.then(()=>{if(playback.current===current){playback.current=null;if(phaseRef.current==='speaking')setPhase('listening');}});
 },[bridge]);

 /** Sends what was said and waits for the reply (the run is followed until it ends), then speaks it. */
 const ask=useCallback(async(text:string)=>{
  const id=conversation.current;if(!id||!sophia)return;
  const requestId=crypto.randomUUID();pendingRequest.current=requestId;setPhase('thinking');
  // "Um segundo, vou conferir": she says she heard while the reply is made (the greeting, if still playing, ends first).
  greeting.current?.stop();greeting.current=null;
  waiting.current?.stop();waiting.current=playKept(pick(ABOUT_DOCUMENTS.test(text)?WAITING.documents:WAITING.general));
  let run=await sophia.submit({conversationId:id,requestId,message:text,purpose:'voice'}).catch(()=>null);
  while(run?.ok&&run.data.status!=='completed'&&run.data.status!=='failed'&&pendingRequest.current===requestId){
   run=await sophia.status({conversationId:id,requestId,wait:true}).catch(()=>null);
  }
  if(pendingRequest.current!==requestId||phaseRef.current==='off')return;
  pendingRequest.current=null;
  if(run?.ok&&run.data.status==='completed'&&run.data.result?.text){
   // Documents found in a client folder open in the global viewer, over whatever page is on screen.
   const found=(run.data.result.reply?.retrievedDocuments??[]).filter(item=>item.area==='client').map(item=>({id:item.id,name:item.name,mime_type:item.mimeType,byte_size:item.bytes}));
   if(found.length)setDocuments(found);
   void speak(run.data.result.text);return;
  }
  waiting.current?.stop();waiting.current=null;
  toast.error('Não consegui responder. Pode repetir?');setPhase('listening');
 },[sophia,speak]);

 /** `recent` is the audio heard just before an activation phrase, sent first so the request said with it is kept. */
 const start=useCallback(async(recent:ArrayBuffer[]=[])=>{
  if(!bridge||!sophia){toast.error('Reabra o Edict para usar a conversa por voz.');return;}
  if(phaseRef.current!=='off')return;
  setPhase('connecting');restarts.current=0;
  const calledByName=recent.length>0,id=crypto.randomUUID();
  conversation.current=id;setPending([...pendingIds(),id]);awaitingName.current=calledByName;
  // The temporary conversation, the transcription and the microphone start together (audio is sent once listening).
  const [created,session,started]=await Promise.all([
   sophia.saveWorkspace({conversationId:id}).catch(()=>null),bridge.start(),
   // Not while the greeting plays: its own audio would be transcribed as a request.
   startMicrophone(chunk=>{if(phaseRef.current==='listening'&&!greeting.current)bridge.audio(chunk);}).catch(()=>null),
  ]);
  // The person may have closed the voice while it was starting.
  if((phaseRef.current as VoicePhase)!=='connecting'){started?.stop();return;}
  if(!created?.ok){started?.stop();toast.error(failure('unavailable'));stop();return;}
  if(!session.ok){started?.stop();toast.error(failure(session.code));stop();return;}
  if(!started){toast.error(failure('microphone'));stop();return;}
  microphone.current=started;
  for(const chunk of recent)bridge.audio(chunk);
  setPhase('listening');
  // Called by name: "Oi! Pode falar" right away while she keeps listening (a request said with the name is kept).
  if(calledByName){
   const current=playKept(pick(READY));
   greeting.current=current;void current.done.then(()=>{if(greeting.current===current)greeting.current=null;});
  }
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
    if(text===null){if(greeting.current)return;text=withoutWakePhrase(event.text);}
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
   if(text)void ask(text);
   return;
  }
  if(event.type==='error'){toast.error(failure(event.code));stop();return;}
  // The session ends at its time limit: a new one keeps the conversation going (a few times at most).
  if(event.type==='closed'&&restarts.current<3){restarts.current++;void bridge.start().then(result=>{if(!result.ok&&phaseRef.current!=='off'){toast.error(failure(result.code));stop();}});}
  else if(event.type==='closed')stop();
 }),[bridge,ask,stop]);

 useEffect(()=>()=>{microphone.current?.stop();playback.current?.stop();greeting.current?.stop();waiting.current?.stop();void bridge?.stop();discard(conversation.current);},[bridge,discard]);
 return {phase,start,stop,available:!!bridge&&!!sophia,documents,closeDocuments:()=>setDocuments([])};
}
