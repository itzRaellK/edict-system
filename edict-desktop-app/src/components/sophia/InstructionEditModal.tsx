import {FormTextarea} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {AttachmentPanel} from '../attachments/AttachmentPanel';
import {KNOWLEDGE_MAX_FILES} from '../../../shared/knowledge-files';
import {KNOWLEDGE_ACCEPT,KNOWLEDGE_HINT,type useKnowledgeFiles} from './useKnowledgeFiles';

/** Instruction for the agents: attachments on the left, the text on the right, in the two-column Modal. */
export function InstructionEditModal({open,loading,busy,canSubmit,notes,attachments,onChange,onSubmit,onClose}:{
  open:boolean;loading:boolean;busy:boolean;canSubmit:boolean;notes:string;attachments:ReturnType<typeof useKnowledgeFiles>;
  onChange(value:string):void;onSubmit():void;onClose():void;
}){
  return <Modal open={open} title="Instrução" size="split" busy={busy} loading={loading} onClose={onClose}
    onSubmit={onSubmit} canSubmit={canSubmit&&!attachments.busy} formClassName="modal-form modal-split"
    skeleton={<SkeletonGroup label="Carregando instrução" className="modal-split-skeleton">
      <div><Skeleton width="100%"/><Skeleton width="60%"/></div>
      <div><Skeleton width="90%"/><Skeleton width="75%"/><Skeleton width="85%"/></div>
    </SkeletonGroup>}>
    <aside className="modal-split-aside">
      <AttachmentPanel items={attachments.items} max={KNOWLEDGE_MAX_FILES} accept={KNOWLEDGE_ACCEPT} hint={KNOWLEDGE_HINT} disabled={busy}
        onAdd={attachments.add} onReplace={attachments.replace} onRemove={attachments.remove}/>
    </aside>
    <div className="modal-split-main">
      <FormTextarea label="Como os agentes devem fazer este trabalho?" data-modal-autofocus="" rows={4} maxLength={32000}
        value={notes} disabled={busy} onChange={event=>onChange(event.target.value)}/>
    </div>
  </Modal>;
}
