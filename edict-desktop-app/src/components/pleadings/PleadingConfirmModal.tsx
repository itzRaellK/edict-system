import type {Pleading} from '../../../shared/pleadings';
import {Modal} from '../Modal';

const texts={
 delete:{title:'Excluir peça?',consequence:'Os rascunhos e a lista de conferência serão excluídos permanentemente. Uma peça já concluída continua na pasta do processo.',label:'Excluir definitivamente',tone:'danger'},
 conclude:{title:'Concluir peça?',consequence:'A versão atual vai para a pasta do processo, e a peça não aceita mais alterações.',label:'Concluir',tone:'primary'},
} as const;
/** Confirmation of what cannot be undone in a pleading. */
export function PleadingConfirmModal({action,pleading,busy,onConfirm,onClose}:{action:keyof typeof texts|null;pleading:Pleading|null;busy:boolean;onConfirm():void;onClose():void}){
 const text=texts[action??'delete'],pending=action==='conclude'&&pleading?.pendingCount?` Ainda há ${pleading.pendingCount} ${pleading.pendingCount===1?'item':'itens'} a conferir.`:'';
 return <Modal size="confirm" open={!!action&&!!pleading} title={text.title} busy={busy} onConfirm={onConfirm} onClose={onClose} confirmLabel={text.label} tone={text.tone}>
  <p className="confirm-subject">{pleading&&`${pleading.type} · ${pleading.clientName}`}</p>
  <p className="confirm-consequence">{text.consequence+pending}</p>
 </Modal>;
}
