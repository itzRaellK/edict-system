import type {AiPrice} from '../../../../shared/ai';
import {Modal} from '../../Modal';

/** Hard delete of a price, like any record; costs already counted do not change. */
export function AiPriceDeleteModal({price,onConfirm,onClose}:{price:AiPrice|null;onConfirm():void;onClose():void}){
 return <Modal size="confirm" open={!!price} title="Excluir preço?" width="narrow" confirmLabel="Excluir" onConfirm={onConfirm} onClose={onClose}>
  <p className="confirm-subject">{price?.model}</p>
 </Modal>;
}
