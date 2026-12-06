import {useEffect,useRef} from 'react';
import type {VoiceEvent} from '../../../shared/voice';
import {uploads} from '../clients/upload-queue';

/**
 * Local activation by voice ("Sophia", "Ei Sophia", "Oi Sophia"...). The recognizer (Vosk, limited to the activation
 * phrases) runs in an isolated hidden window of the main process, so this page keeps its strict security policy and
 * never loads it. Nothing heard is sent anywhere; only "heard" comes back, with the last seconds of audio so a request
 * said in the same breath reaches the voice conversation.
 */
export function useWakeWord({enabled,onWake,onUnavailable}:{enabled:boolean;onWake(recent:ArrayBuffer[]):void;onUnavailable(code:string):void}){
 const handlers=useRef({onWake,onUnavailable});handlers.current={onWake,onUnavailable};
 useEffect(()=>{
  const bridge=window.edict?.voice;
  if(!enabled||!bridge)return;
  let cancelled=false,download:ReturnType<typeof uploads.track>|null=null;
  const unsubscribe=bridge.onEvent((event:VoiceEvent)=>{
   // The first time, the local model is downloaded; the movements panel shows its real progress.
   if(event.type==='model'){
    if(event.phase==='start')download=uploads.track({token:'voice-model',name:'Modelo de ativação por voz',size:event.total,label:'Download único'});
    else if(event.phase==='done'){download?.done();download=null;}
    else if(event.phase==='failed'){download?.fail();download=null;}
    return;
   }
   if(cancelled)return;
   if(event.type==='wake')handlers.current.onWake(event.audio);
   else if(event.type==='wake-error')handlers.current.onUnavailable(event.code);
  });
  void bridge.wakeStart().then(result=>{if(!cancelled&&!result.ok)handlers.current.onUnavailable(result.code);});
  return()=>{cancelled=true;unsubscribe();void bridge.wakeStop();};
 },[enabled]);
}
/** Frees the local model when the person turns the activation off. */
export function releaseWakeModel(){void window.edict?.voice?.wakeStop(true);}
