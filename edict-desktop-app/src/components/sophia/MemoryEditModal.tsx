import {FormTextarea} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {Skeleton,SkeletonGroup} from '../Skeleton';

export function MemoryEditModal({open,loading,busy,canSubmit,content,onChange,onSubmit,onClose}:{
  open:boolean;loading:boolean;busy:boolean;canSubmit:boolean;content:string;
  onChange(content:string):void;onSubmit():void;onClose():void;
}){
  return <Modal open={open} title="Memória" size="text" busy={busy} loading={loading} onClose={onClose}
    onSubmit={onSubmit} canSubmit={canSubmit} formClassName="modal-form text-editor"
    skeleton={<SkeletonGroup label="Carregando conteúdo da memória" className="text-editor-skeleton">
      <Skeleton width="90%"/><Skeleton width="75%"/><Skeleton width="85%"/>
    </SkeletonGroup>}>
    <FormTextarea label="O que você quer que a Sophia lembre?" data-modal-autofocus="" rows={4} maxLength={32000}
      value={content} disabled={busy} onChange={event=>onChange(event.target.value)}/>
  </Modal>;
}
