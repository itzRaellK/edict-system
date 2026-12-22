import {Button,FormTextarea} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {AttachmentPanel} from '../attachments/AttachmentPanel';
import {KNOWLEDGE_MAX_FILES} from '../../../shared/knowledge-files';
import {KNOWLEDGE_ACCEPT,KNOWLEDGE_HINT,type useKnowledgeFiles} from './useKnowledgeFiles';

/** Training: attachments on the left, the procedure on the right, in the two-column Modal. */
export function TrainingEditModal({open,loading,editable,busy,canSubmit,content,attachments,onContentChange,onSubmit,onClose}:{
  open:boolean;loading:boolean;editable:boolean;busy:boolean;canSubmit:boolean;content:string;attachments:ReturnType<typeof useKnowledgeFiles>;
  onContentChange(value:string):void;onSubmit():void;onClose():void;
}){
  return <Modal open={open} title="Treinamento" size="split" busy={busy} loading={loading} onClose={onClose}
    onSubmit={editable?onSubmit:undefined} canSubmit={canSubmit&&!attachments.busy} formClassName="modal-form modal-split"
    footer={editable?undefined:<Button variant="text" onClick={onClose}>Fechar</Button>}
    skeleton={<SkeletonGroup label="Carregando treinamento" className="modal-split-skeleton">
      <div><Skeleton width="60%"/><Skeleton width="100%"/></div>
      <div><Skeleton width="100%"/><Skeleton width="100%"/></div>
    </SkeletonGroup>}>
    {editable&&<>
      <aside className="modal-split-aside">
        <AttachmentPanel items={attachments.items} max={KNOWLEDGE_MAX_FILES} accept={KNOWLEDGE_ACCEPT} hint={KNOWLEDGE_HINT} disabled={busy}
          onAdd={attachments.add} onReplace={attachments.replace} onRemove={attachments.remove}/>
      </aside>
      <div className="modal-split-main">
        <FormTextarea label="Procedimento" data-modal-autofocus="" value={content} maxLength={32000} disabled={busy}
          onChange={event=>onContentChange(event.target.value)}/>
      </div>
    </>}
  </Modal>;
}
