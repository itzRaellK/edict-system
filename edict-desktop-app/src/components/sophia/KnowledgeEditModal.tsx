import {Button,FormInput,FormTextarea} from '../../design-system/primitives';
import {Modal} from '../Modal';
import {Skeleton,SkeletonGroup} from '../Skeleton';

export function KnowledgeEditModal({open,training,label,loading,editable,busy,canSubmit,name,content,onNameChange,onContentChange,onSubmit,onClose}:{
  open:boolean;training:boolean;label:string;loading:boolean;editable:boolean;busy:boolean;canSubmit:boolean;name:string;content:string;
  onNameChange(value:string):void;onContentChange(value:string):void;onSubmit():void;onClose():void;
}){
  return <Modal open={open} title={label} size="text" busy={busy} loading={loading} onClose={onClose}
    onSubmit={editable?onSubmit:undefined} canSubmit={canSubmit} formClassName="modal-form text-editor"
    footer={editable?undefined:<Button variant="text" onClick={onClose}>Fechar</Button>}
    skeleton={<SkeletonGroup label={`Carregando ${label.toLocaleLowerCase()}`} className="text-editor-skeleton">
      <Skeleton width="100%"/><Skeleton width="100%"/>
    </SkeletonGroup>}>
    {editable&&<>
      <FormInput data-modal-autofocus label="Nome" value={name} maxLength={120} disabled={busy}
        onChange={event=>onNameChange(event.target.value)}/>
      <FormTextarea label={training?'Procedimento':'Orientação'} value={content} disabled={busy}
        onChange={event=>onContentChange(event.target.value)}/>
    </>}
  </Modal>;
}
