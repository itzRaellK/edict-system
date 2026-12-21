import type {ChosenFile} from '../../../shared/client-documents';
import type {SophiaResult,SophiaRun} from '../../../shared/sophia';
import {discardTemporary,keepTemporary} from '../sophia/temporary-conversations';
import {toast} from '../toast';
import {uploads} from './upload-queue';

/** Files the treatment works on (PDFs and images, converted to PDF); the others of the batch are saved as they are. */
const TREATABLE=/\.(pdf|jpe?g|png|webp|heic|heif|avif|tiff?|bmp|gif)$/i;
export const canTreat=(files:readonly {name:string}[])=>files.some(file=>TREATABLE.test(file.name));

const formatDocument=(value:string)=>value.length===14?value.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'):value.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');

/**
 * "Tratar e salvar" in a client folder: the same treatment as the chat and the voice. The files go as attachments of a
 * temporary Sophia conversation (out of the chat list), with a request to treat and save them in this client's folder;
 * the movements panel follows each file and the treatment, the result comes in a toast, and the conversation is deleted
 * at the end. `place` is the open folder (a process or one of Financeiro), told as the person would. It runs on its own, so the person may leave the page meanwhile.
 */
export async function treatInFolder(client:{id:string;name:string;document:string},files:readonly ChosenFile[],onSaved:()=>void,place?:string){
 const sophia=window.edict?.sophia,folder=window.edict?.clientDocuments;
 if(!sophia||!folder?.attach){toast.error('Reabra o Edict para tratar documentos pela pasta.');return;}
 const session=uploads.currentSession(),isCurrent=()=>uploads.currentSession()===session;
 const conversationId=crypto.randomUUID(),requestId=crypto.randomUUID();keepTemporary(conversationId);
 const task=uploads.track({token:requestId,kind:'task',size:0,label:'Tratamento · '+client.name,
  name:files.length===1?'Tratar '+files[0]!.name:`Tratar ${files.length} arquivos`});
 try{
  const created=await sophia.saveWorkspace({conversationId}).catch(()=>null);
  if(!isCurrent())return;
  if(!created?.ok)throw new Error('conversation');
  const documentIds:string[]=[];
  for(const file of files){
   const documentId=crypto.randomUUID(),movement=uploads.track({token:documentId,name:file.name,size:file.size,label:'Para tratamento · '+client.name});
   const result=await folder.attach({token:file.token,documentId,conversationId}).catch(()=>null);
   if(!isCurrent())return;
   if(!result?.ok){movement.fail();throw new Error('upload');}
   movement.done();documentIds.push(result.data.id);
  }
  const message=`Trate e guarde ${files.length===1?'este arquivo':`estes ${files.length} arquivos`} na pasta do cliente ${client.name}, CPF/CNPJ ${formatDocument(client.document)}${place?', '+place:''}. `+
   'Foram enviados pela pasta do cliente com a opção tratar e salvar: não pergunte nada; se algum documento precisar de conferência, guarde mesmo assim e diga qual.';
  let run:SophiaResult<SophiaRun>|null=await sophia.submit({conversationId,requestId,message,documentIds,documentAction:'treat'}).catch(()=>null);
  if(isCurrent()&&run?.ok&&run.data.background)uploads.refreshTasks();
  // Followed until the end; a connection hiccup is retried a few times.
  for(let misses=0;run&&(!run.ok&&misses<5||run.ok&&run.data.status!=='completed'&&run.data.status!=='failed');){
   if(!run.ok){misses++;await new Promise(resolve=>setTimeout(resolve,2000));}
   if(!isCurrent())return;
   run=await sophia.status({conversationId,requestId,wait:true}).catch(()=>null);
  }
  if(!isCurrent())return;
  const reply=run?.ok&&run.data.status==='completed'?run.data.result:null;
  if(!reply?.text||reply.reply?.kind==='error')throw new Error('treatment');
  task.done();onSaved();
  toast.success('Sophia: '+(reply.text.length>240?reply.text.slice(0,237)+'…':reply.text));
 }catch{
  task.fail();
  toast.error(`Não consegui tratar os documentos de ${client.name}. Tente de novo ou envie sem tratar.`);
 }finally{if(isCurrent()){uploads.refreshTasks();discardTemporary(conversationId);}}
}
