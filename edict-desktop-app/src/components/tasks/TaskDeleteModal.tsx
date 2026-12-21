import type {Task} from '../../../shared/tasks';
import {Modal} from '../Modal';

export function TaskDeleteModal({row,busy,onConfirm,onClose}:{row:Task|null;busy:boolean;onConfirm():void;onClose():void}){
 return <Modal size="confirm" open={!!row} title="Excluir tarefa?" busy={busy} onConfirm={onConfirm} onClose={onClose}>
  <p className="confirm-subject">{row&&`${row.type.name} · ${row.client.name}`}</p>
  <p className="confirm-consequence">A tarefa será excluída permanentemente.</p>
 </Modal>;
}
