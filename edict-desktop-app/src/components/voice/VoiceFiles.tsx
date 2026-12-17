import {Button} from '../../design-system/primitives';
import {useRef,useState} from 'react';
import type {VoiceFileRequest} from '../../../shared/sophia';
import {CLIENT_FILE_EXTENSIONS,clientFileProblem} from '../../../shared/client-documents';
import {Icon} from '../Icon';
import {Modal} from '../Modal';
import {toast} from '../toast';
import {useExperience} from '../../feedback/ExperienceProvider';

/** Up to 20 files per request, as in the chat. */
const LIMIT=20;
/**
 * Window opened by the voice conversation when the person wants to send documents: files are dropped or chosen in the
 * Windows file picker and go right away to the Sophia, which treats or stores them as in the written chat. The
 * movements panel follows each upload.
 */
export function VoiceFiles({request,onFiles,onClose}:{request:VoiceFileRequest|null;onFiles(files:File[]):void;onClose():void}){
 // The client and the action stay on screen while the window closes.
 const shown=useRef(request);if(request)shown.current=request;
 const target=shown.current;
 const {play}=useExperience();
 const input=useRef<HTMLInputElement>(null),[over,setOver]=useState(false);
 const accept=(files:File[])=>{
  if(!files.length)return;
  if(files.length>LIMIT){toast.error('Você pode enviar até 20 documentos por vez.');play('error');return;}
  const problem=files.map(file=>clientFileProblem(file.name,file.size)).find(Boolean);
  if(problem){toast.error(problem);play('error');return;}
  play('tap');onFiles(files);
 };
 return <Modal open={!!request} title="Enviar documentos" size="fields" onClose={onClose}>
  <input ref={input} className="sr-only" tabIndex={-1} type="file" multiple accept={CLIENT_FILE_EXTENSIONS.map(extension=>'.'+extension).join(',')} aria-label="Selecionar documentos"
   onChange={event=>{const files=Array.from(event.target.files??[]);event.target.value='';accept(files);}}/>
  <Button variant="bare" type="button" className="voice-files-drop" data-over={over}
   onClick={()=>input.current?.click()}
   onDragOver={event=>{if(!event.dataTransfer.types.includes('Files'))return;event.preventDefault();event.dataTransfer.dropEffect='copy';setOver(true);}}
   onDragLeave={()=>setOver(false)}
   onDrop={event=>{event.preventDefault();setOver(false);accept(Array.from(event.dataTransfer.files));}}>
   <Icon name="plus"/><span>{over?'Solte para enviar':'Arraste os arquivos para cá ou clique para escolher'}</span>
   {target&&<span className="voice-files-target">{target.client} · {target.action==='treat'?'tratar e guardar':'guardar como estão'}</span>}
  </Button>
 </Modal>;
}
