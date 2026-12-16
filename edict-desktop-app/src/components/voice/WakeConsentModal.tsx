import {Modal} from '../Modal';

export function WakeConsentModal({open,onDecision}:{open:boolean;onDecision(value:'on'|'off'):void}){
  return <Modal open={open} size="fields" title="Chamar a Sophia pela voz?" onClose={()=>onDecision('off')}
    onConfirm={()=>onDecision('on')} tone="primary" cancelLabel="Agora não" confirmLabel="Permitir">
    <p>Diga "Sophia", "Ei Sophia" ou "Oi Sophia" para conversar por voz. O microfone ouve só neste computador, e nada sai dele até você chamá-la.</p>
  </Modal>;
}
