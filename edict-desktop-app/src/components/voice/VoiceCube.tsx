import {useEffect} from 'react';
import {createPortal} from 'react-dom';
import {useMovementsOffset} from '../clients/useMovementsOffset';
import {NeuralField} from '../NeuralField';
import {Tooltip} from '../Tooltip';
import type {NeuralState} from '../../ambient/NeuralRenderer';
import type {VoicePhase} from './useVoiceConversation';
import './voice.css';

const states:Record<Exclude<VoicePhase,'off'>,{cube:NeuralState;label:string}>={
 connecting:{cube:'idle',label:'Conectando'},listening:{cube:'attentive',label:'Ouvindo'},
 thinking:{cube:'thinking',label:'Pensando'},speaking:{cube:'acting',label:'Falando'},
};
/**
 * The cube of the voice conversation: icon-sized, in the lower right corner, with no blur, no veil and no text. The
 * state shows only in the cube's motion and in a soft glow behind it in the state color; the state is announced to
 * screen readers. A click ends the conversation. It is drawn on the document body, so it stays on every page while
 * the voice conversation goes on (the chat page itself may be hidden). With the movements panel open, it rises above it.
 */
export function VoiceCube({phase,working=0,onStop}:{phase:VoicePhase;working?:number;onStop():void}){
 // Above the movements panel when it is open, so neither covers the other; toasts go above the cube.
 const offset=useMovementsOffset(),on=phase!=='off';
 useEffect(()=>{
  if(!on)return;
  const root=document.documentElement;root.style.setProperty('--voice-cube-space','calc(var(--sidebar-width, 48px) + 16px)');
  return()=>{root.style.removeProperty('--voice-cube-space');};
 },[on]);
 if(!on)return null;
 const state=states[phase];
 // Requests going on in the background while she listens: told in the tooltip and by a slower glow.
 const busy=working>0&&phase==='listening'?' · '+working+(working===1?' pedido em andamento':' pedidos em andamento'):'';
 return createPortal(<Tooltip content={'Sophia: '+state.label.toLocaleLowerCase('pt-BR')+busy+'. Clique para encerrar.'}>
  <button type="button" className="voice-cube" data-phase={phase} data-working={working>0||undefined} style={offset?{bottom:offset+16}:undefined} aria-label={'Encerrar conversa por voz (Sophia: '+state.label.toLocaleLowerCase('pt-BR')+')'} onClick={onStop}>
   <span className="voice-cube-glow" aria-hidden="true"/>
   <NeuralField state={state.cube}/>
   <span className="sr-only" role="status">{state.label+busy}</span>
  </button>
 </Tooltip>,document.body);
}
