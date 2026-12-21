import {lazy,Suspense,useEffect,useState} from 'react';
import {formatBytes,type ClientDocument} from '../../../shared/client-documents';
import {Button} from '../../design-system/primitives';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {DocumentThumbnail} from '../clients/DocumentThumbnail';
import {saveClientDownload} from '../clients/upload-queue';
import {toast} from '../toast';

const FileViewer=lazy(async()=>({default:(await import('../viewer/FileViewer')).FileViewer}));
const extension=(name:string)=>/\.([^.]+)$/.exec(name)?.[1]?.toUpperCase()??'Arquivo';
/** The files of the case folder, its own and the ones linked from the client folder; a click opens the viewer. Same block as Contexto, always shown. */
export function CaseDocuments({clientId,caseId}:{clientId?:string;caseId?:string}){
 const [documents,setDocuments]=useState<ClientDocument[]|null>(null),[viewing,setViewing]=useState<number|null>(null),[last,setLast]=useState<number|null>(null);
 useEffect(()=>{
  let active=true;setDocuments(null);
  if(!clientId||!caseId)return;
  const bridge=window.edict?.clientDocuments;
  void Promise.all([bridge?.list({clientId,filters:{category:'process',caseId}}),bridge?.references({caseId})]).catch(()=>[]).then(results=>{
   if(!active)return;
   if(!results.length||results.some(result=>!result?.ok))toast.error('Não consegui carregar os documentos do processo.');
   const rows=results.flatMap(result=>result?.ok?result.data.rows:[]);
   setDocuments(rows.filter((row,index)=>rows.findIndex(other=>other.id===row.id)===index));
  });
  return()=>{active=false;};
 },[clientId,caseId]);
 const open=(index:number)=>{setViewing(index);setLast(index);};
 return <aside className="context-panel" aria-label="Documentos do processo"><div className="context-panel-content pleading-documents">
  <header className="context-panel-head"><h2>Documentos do processo</h2></header>
  {!documents?<SkeletonGroup label="Carregando documentos" className="pleading-documents-list">{[0,1,2,3].map(item=><Skeleton key={item} className="pleading-document-skeleton"/>)}</SkeletonGroup>
  :!documents.length?<p>Nenhum documento neste processo.</p>
  :<ul className="pleading-documents-list">{documents.map((item,index)=><li key={item.id}>
    <Button variant="bare" className="pleading-document-card" aria-label={`Abrir ${item.title}`} onClick={()=>open(index)}>
     <DocumentThumbnail id={item.id} name={item.name} mimeType={item.mime_type} hasThumbnail={item.has_thumbnail}/><span><span>{item.title}</span><small>{extension(item.name)} · {formatBytes(item.byte_size)}</small></span>
    </Button>
   </li>)}</ul>}
  {last!==null&&documents&&<Suspense fallback={null}><FileViewer open={viewing!==null} items={documents} index={viewing??last} onIndex={open} onClose={()=>setViewing(null)}
   onDownload={item=>{const file=documents.find(row=>row.id===item.id);if(file)void saveClientDownload(file);}}
   load={async item=>{const result=await window.edict!.clientDocuments.preview({id:item.id});
    return result.ok?result:{ok:false,message:result.code==='too_large'?'Arquivo grande demais para visualizar no aplicativo (acima de 50 MB). Baixe para abrir no computador.':'Não consegui abrir este documento.'};}}/></Suspense>}
 </div></aside>;
}
