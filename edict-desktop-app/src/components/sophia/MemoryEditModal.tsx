import {FormTextarea} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {AttachmentPanel} from '../attachments/AttachmentPanel';
import {KNOWLEDGE_MAX_FILES} from '../../../shared/knowledge-files';
import {KNOWLEDGE_ACCEPT,KNOWLEDGE_HINT,type useKnowledgeFiles} from './useKnowledgeFiles';

/** Memory (personal or office): attachments on the left, the text on the right, in the two-column Modal. */
export function MemoryEditModal({open,loading,busy,canSubmit,content,attachments,onChange,onSubmit,onClose}:{
  open:boolean;loading:boolean;busy:boolean;canSubmit:boolean;content:string;attachments:ReturnType<typeof useKnowledgeFiles>;
  onChange(content:string):void;onSubmit():void;onClose():void;
}){
  return <Modal open={open} title="Memória" size="split" busy={busy} loading={loading} onClose={onClose}
    onSubmit={onSubmit} canSubmit={canSubmit&&!attachments.busy} formClassName="modal-form modal-split"
    skeleton={<SkeletonGroup label="Carregando conteúdo da memória" className="modal-split-skeleton">
      <div><Skeleton width="60%"/><Skeleton width="100%"/></div>
      <div><Skeleton width="90%"/><Skeleton width="75%"/><Skeleton width="85%"/></div>
    </SkeletonGroup>}>
    <aside className="modal-split-aside">
      <AttachmentPanel items={attachments.items} max={KNOWLEDGE_MAX_FILES} accept={KNOWLEDGE_ACCEPT} hint={KNOWLEDGE_HINT} disabled={busy}
        onAdd={attachments.add} onReplace={attachments.replace} onRemove={attachments.remove}/>
    </aside>
    <div className="modal-split-main">
      <FormTextarea label="O que você quer que a Sophia lembre?" data-modal-autofocus="" rows={4} maxLength={32000}
        value={content} disabled={busy} onChange={event=>onChange(event.target.value)}/>
    </div>
  </Modal>;
}
