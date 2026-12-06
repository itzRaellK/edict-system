import {useCallback,useEffect,useRef,useState} from 'react';
import type {SophiaConversation} from '../../../shared/sophia-workspace';
import {withoutWakePhrase,type VoiceEvent} from '../../../shared/voice';
import {toast} from '../toast';
import {playSpeech,speechParts,speechText,startMicrophone,type Microphone,type SpeechPlayback} from './audio';

export type VoicePhase='off'|'connecting'|'listening'|'thinking'|'speaking';
const failures:Record<string,string>={
 denied:'Sua sessão não permite usar a voz. Entre de novo.',microphone:'Permita o uso do microfone para conversar por voz.',
 quota_exceeded:'O limite de uso da voz acabou. Tente mais tarde.',auth_error:'Não consegui autorizar a voz. Tente novamente.',
};
const failure=(code:string)=>failures[code]??'Não consegui iniciar a conversa por voz. Tente novamente.';
/** Short answers when the Sophia is only called by name, so she says she is listening instead of treating it as a request. */
const READY=['Oi, pode falar.','Tô aqui, pode dizer.','Oi! Pode falar.','Pode falar, tô ouvindo.'];

/**
 * Voice conversation with the Sophia: each one starts a new chat. The speech is transcribed in real time; when the
 * person stops talking, the text is sent as a normal message; the reply stays written in the chat and is spoken.
 * While the Sophia thinks or speaks, the microphone audio is not sent (no echo; interrupting comes later).
 */
export function useVoiceConversation({openConversation,sendText,conversation}:{
 openConversation():string;
 sendText(id:string,text:string):string|null;
 conversation(id:string):SophiaConversation|undefined;
}){
 const bridge=window.edict?.voice;
 const [phase,setPhaseState]=useState<VoicePhase>('off'),[partial,setPartial]=useState('');
 const phaseRef=useRef<VoicePhase>('off'),chatId=useRef<string|null>(null),requestId=useRef<string|null>(null);
 const microphone=useRef<Microphone|null>(null),playback=useRef<SpeechPlayback|null>(null),restarts=useRef(0),calledByName=useRef(false);
 const setPhase=(next:VoicePhase)=>{phaseRef.current=next;setPhaseState(next);};

 /** Speaks a text part by part and then listens again; the microphone audio is not sent while she speaks. */
 function speak(text:string){
  const parts=speechParts(speechText(text));
  if(!parts.length||!bridge){setPhase('listening');return;}
  setPhase('speaking');
  const current=playSpeech(parts,async(part,previous,next)=>{const result=await bridge.speak({text:part,previous,next});return result.ok?result.data:null;});
  playback.current=current;
  void current.done.then(()=>{if(playback.current===current){playback.current=null;if(phaseRef.current==='speaking')setPhase('listening');}});
 }

 const stop=useCallback(()=>{
  setPhase('off');setPartial('');requestId.current=null;chatId.current=null;
  microphone.current?.stop();microphone.current=null;playback.current?.stop();playback.current=null;
  void bridge?.stop();
 },[bridge]);

 /** `recent` is the audio heard just before an activation phrase, sent first so the request said with it is kept. */
 const start=useCallback(async(recent:ArrayBuffer[]=[])=>{
  if(!bridge){toast.error('Reabra o Edict para usar a conversa por voz.');return;}
  if(phaseRef.current!=='off')return;
  setPhase('connecting');restarts.current=0;calledByName.current=recent.length>0;
  chatId.current=openConversation();
  const session=await bridge.start();
  if((phaseRef.current as VoicePhase)!=='connecting')return;
  if(!session.ok){toast.error(failure(session.code));stop();return;}
 for(const chunk of recent)bridge.audio(chunk);
  try{microphone.current=await startMicrophone(chunk=>{if(phaseRef.current==='listening')bridge.audio(chunk);});}
  catch{toast.error(failure('microphone'));stop();return;}
  // The person may have closed the voice while the microphone was starting.
  if((phaseRef.current as VoicePhase)!=='connecting'){microphone.current?.stop();microphone.current=null;return;}
  setPhase('listening');
 },[bridge,openConversation,stop]);

 // Transcription events from the main process.
 useEffect(()=>bridge?.onEvent((event:VoiceEvent)=>{
  if(phaseRef.current==='off')return;
  if(event.type==='partial'){if(phaseRef.current==='listening')setPartial(event.text);return;}
  if(event.type==='committed'){
   if(phaseRef.current!=='listening'||!chatId.current)return;
   setPartial('');
   // "Ei Sophia" alone only opens the conversation; with a request after it, the request is sent.
   const text=withoutWakePhrase(event.text);
   if(!text){
    // Called only by name: a short spoken "I'm listening", once, and then she waits for the request.
    if(calledByName.current){calledByName.current=false;speak(READY[Math.floor(Math.random()*READY.length)]!);}
    return;
   }
   calledByName.current=false;
   const sent=sendText(chatId.current,text);
   if(sent){requestId.current=sent;setPhase('thinking');}
   return;
  }
  if(event.type==='error'){toast.error(failure(event.code));stop();return;}
  // The session ends at its time limit: a new one keeps the conversation going (a few times at most).
  if(event.type==='closed'&&restarts.current<3){restarts.current++;void bridge.start().then(result=>{if(!result.ok&&phaseRef.current!=='off'){toast.error(failure(result.code));stop();}});}
  else if(event.type==='closed')stop();
 }),[bridge,sendText,stop]);

 // The reply arrives in the chat like any other: it is spoken, and then the Sophia listens again.
 const chat=chatId.current?conversation(chatId.current):undefined;
 useEffect(()=>{
  if(phaseRef.current!=='thinking'||!chat||!requestId.current)return;
  const reply=chat.messages.find(message=>message.role==='assistant'&&message.requestId===requestId.current);
  if(!reply){if(chat.error&&!chat.pending){toast.error('Não consegui responder. Pode repetir?');setPhase('listening');}return;}
  requestId.current=null;
  speak(reply.text);
 },[chat,bridge]);

 useEffect(()=>()=>{microphone.current?.stop();playback.current?.stop();void bridge?.stop();},[bridge]);
 return {phase,partial,start,stop,available:!!bridge};
}
