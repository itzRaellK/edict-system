import type {RecordChange,RecordChangeDecision} from '../../../shared/sophia';
import {Modal} from '../Modal';
import {RecordChangeCard} from '../sophia/RecordChangeCard';

export function VoiceProposalModal({review,busy,onSkipChange,onDecision,onClose}:{
  review:{requestId:string;change:RecordChange}|null;busy:boolean;
  onSkipChange(requestId:string,keys:string[]):void;
  onDecision(requestId:string,decision:RecordChangeDecision['decision'],skip?:string[]):Promise<string|null>;
  onClose():void;
}){
  return <Modal open={!!review} title="Proposta da Sophia" size="form" onClose={onClose} busy={busy}>
    {review?.change.state==='pending'&&<p>Diga “confirmo a proposta” ou “descarto a proposta”. Fechar descarta a proposta.</p>}
    {review&&<RecordChangeCard key={review.requestId} change={review.change} busy={busy}
      onSkipChange={keys=>onSkipChange(review.requestId,keys)}
      onDecision={(decision,skip)=>onDecision(review.requestId,decision,skip)}/>}
  </Modal>;
}
