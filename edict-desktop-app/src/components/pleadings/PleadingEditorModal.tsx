import {useCallback,useEffect,useRef,useState} from 'react';
import type {PleadingDetail} from '../../../shared/pleadings';
import {Button} from '../../design-system/primitives';
import {Icon} from '../Icon';
import {Modal} from '../Modal';
import {PresencePeople} from '../presence/PresencePeople';
import {useRecordPresence} from '../presence/useRecordPresence';
import {Skeleton} from '../Skeleton';
import {toast} from '../toast';
import {PleadingEditor} from './PleadingEditor';
import {CaseDocuments} from './CaseDocuments';
import {PleadingPendencies} from './PleadingPendencies';
import {pleadingMessage,situationLabels} from './pleading-text';
import '../clients/client-folder.css';
import '../context/context.css';
import './pleadings.css';

/** The tab of Peças of an area (Previdenciário → previdenciario). */
const areaPath=(area:string)=>area.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'previdenciario';

/**
 * The document of a pleading, anywhere in the app (the chat, for now): the same Word editor of Peças, independent of that
 * page, with the documents of the process beside it (the same block and columns as the page). One person edits at a time and the others watch (presence); closing the modal closes the editor, which keeps the
 * edit as leaving the page does. Generating, downloading and concluding stay on the page of the pleading.
 */
export function PleadingEditorModal({id,open,onClose}:{id:string|null;open:boolean;onClose():void}){
 const [detail,setDetail]=useState<PleadingDetail|null>(null),request=useRef(0),close=useRef(onClose);close.current=onClose;
 const load=useCallback(async()=>{
  if(!id)return;
  const current=++request.current,result=await window.edict?.pleadings.get({id}).catch(()=>undefined);
  if(current!==request.current)return;
  if(result?.ok)setDetail(result.data);else{toast.error(pleadingMessage(result?.code));close.current();}
 },[id]);
 useEffect(()=>{if(open&&id){setDetail(null);void load();}else request.current++;},[open,id,load]);
 const pleading=detail?.pleading,draft=detail?.drafts[0],working=pleading?.situation==='generating';
 const editable=open&&!!draft&&!working&&pleading?.situation!=='concluded';
 const presence=useRecordPresence('pleading',open&&pleading?pleading.id:null,editable);
 // The editor opens once, in the right mode: when this person edits, or when someone else already does (then it reads).
 const settled=!!presence.session&&(!editable||!!presence.editor);
 const pending=useCallback(()=>{},[]);
 const actions=pleading&&<>
  <span className="file-viewer-meta">{situationLabels[pleading.situation]}</span>
  <PresencePeople presence={presence} editable={editable}/>
  {editable&&presence.session&&!presence.editor&&<Button iconOnly size="xs" label="Editar" icon="edit" onClick={presence.takeEdit}/>}
  <Button iconOnly size="xs" label="Abrir em Peças" icon="open-external" variant="blue-hover" onClick={()=>{onClose();location.hash=`#/pecas/${areaPath(pleading.area)}/${pleading.id}`;}}/>
 </>;
 return <Modal open={open&&!!id} title={pleading?`${pleading.type} · ${pleading.clientName}`:'Peça'} titleExtra={pleading?<PleadingPendencies items={detail?.pending??null} onChanged={()=>void load()}/>:undefined} size="viewer" className="file-viewer pleading-editor-modal" actions={actions} onClose={onClose}>
  <div className="pleading-editor-stage context-split is-open pleading-columns">
   {draft&&!working&&pleading&&settled?<PleadingEditor key={draft.id+pleading.situation} id={pleading.id} label={`Documento de ${pleading.clientName}`} presence={presence} onPending={pending}/>
   :<section className="pleading-document" aria-label="Documento da peça" aria-busy={!detail||working||!!draft}>
    {/* Until the editor opens (the pleading, then the presence) one skeleton stays on, without a text in between. */}
    {!detail||draft&&!working?<Skeleton className="pleading-block-skeleton"/>:<><Icon name="document"/><p>{working?'A peça ainda está sendo escrita.':'Esta peça não tem rascunho disponível.'}</p></>}
   </section>}
   <CaseDocuments clientId={pleading?.clientId} caseId={pleading?.caseId}/>
  </div>
 </Modal>;
}
