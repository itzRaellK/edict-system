import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {getDocument,GlobalWorkerOptions,type PDFDocumentProxy,type RenderTask} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {documentKind,formatBytes,type PreviewFile} from '../../../shared/client-documents';
import {IconButton} from '../../design-system/primitives';
import {Icon} from '../Icon';
import {Modal} from '../Modal';
import {Skeleton} from '../Skeleton';
import {MediaPlayer} from './MediaPlayer';
import './viewer.css';

GlobalWorkerOptions.workerSrc=workerUrl;
export interface ViewerItem {id:string;name:string;mime_type:string;byte_size:number}
type Loaded={file:PreviewFile;url:string|null}|{error:string}|null;
const ZOOMS=[0.5,0.75,1,1.25,1.5,2,2.5,3];

/** One PDF page, drawn only when it scrolls into view. */
function PdfPage({pdf,number,width,onVisible}:{pdf:PDFDocumentProxy;number:number;width:number;onVisible(page:number):void}){
 const canvas=useRef<HTMLCanvasElement>(null),box=useRef<HTMLDivElement>(null);
 const [ratio,setRatio]=useState(1.414),[seen,setSeen]=useState(number===1);
 useEffect(()=>{
  const element=box.current;if(!element)return;
  const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){setSeen(true);if(entry.intersectionRatio>0.4)onVisible(number);}}},{threshold:[0,0.4]});
  observer.observe(element);return()=>observer.disconnect();
 },[number,onVisible]);
 useEffect(()=>{
  if(!seen||!canvas.current||width<1)return;
  let active=true,task:RenderTask|undefined;
  void (async()=>{
   const page=await pdf.getPage(number);if(!active)return;
   const base=page.getViewport({scale:1});setRatio(base.height/base.width);
   const viewport=page.getViewport({scale:width/base.width}),density=Math.min(window.devicePixelRatio||1,2),target=canvas.current!;
   target.width=Math.ceil(viewport.width*density);target.height=Math.ceil(viewport.height*density);
   task=page.render({canvas:target,viewport,transform:density===1?undefined:[density,0,0,density,0,0]});
   await task.promise.catch(()=>{});
  })();
  return()=>{active=false;task?.cancel();};
 },[pdf,number,width,seen]);
 return <div className="viewer-pdf-page" ref={box} data-page={number} style={{width,height:Math.round(width*ratio)}}><canvas ref={canvas} aria-label={`Página ${number}`}/></div>;
}

function PdfView({file,zoom}:{file:PreviewFile;zoom:number}){
 const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[error,setError]=useState(''),[page,setPage]=useState(1),[width,setWidth]=useState(0);
 const area=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let active=true;const loading=getDocument({data:Uint8Array.from(file.bytes),disableFontFace:true,useWasm:false});
  loading.promise.then(loaded=>{if(active)setPdf(loaded);},()=>{if(active)setError('Não foi possível abrir este PDF.');});
  return()=>{active=false;void loading.destroy().catch(()=>{});};
 },[file]);
 useLayoutEffect(()=>{
  const element=area.current;if(!element)return;
  const measure=()=>setWidth(element.clientWidth);measure();
  const observer=new ResizeObserver(measure);observer.observe(element);return()=>observer.disconnect();
 },[]);
 // Pages fit the width at 100% (up to a readable maximum) and grow with the zoom.
 const pageWidth=Math.round(Math.min(Math.max(width-136,200),900)*zoom);
 const go=(target:number)=>area.current?.querySelector(`[data-page="${target}"]`)?.scrollIntoView({block:'start'});
 return <div className="viewer-pdf">
  <div className="viewer-pdf-scroll" ref={area}>
   {error?<p className="viewer-message">{error}</p>:!pdf?<Skeleton className="viewer-skeleton"/>
    :Array.from({length:pdf.numPages},(_,index)=><PdfPage key={index} pdf={pdf} number={index+1} width={pageWidth} onVisible={setPage}/>)}
  </div>
  {pdf&&pdf.numPages>1&&<div className="viewer-pager" role="group" aria-label="Páginas">
   <IconButton size="sm" label="Página anterior" icon="chevron-left" disabled={page<=1} onClick={()=>go(page-1)}/>
   <span aria-live="polite">Página {page} de {pdf.numPages}</span>
   <IconButton size="sm" label="Próxima página" icon="chevron-right" disabled={page>=pdf.numPages} onClick={()=>go(page+1)}/>
  </div>}
 </div>;
}

function ImageView({url,name,zoom}:{url:string;name:string;zoom:number}){
 const [size,setSize]=useState<{width:number;height:number}|null>(null),area=useRef<HTMLDivElement>(null);
 const fit=size&&area.current?Math.min((area.current.clientWidth-48)/size.width,(area.current.clientHeight-48)/size.height,1):1;
 return <div className="viewer-image" ref={area}>
  <img src={url} alt={name} onLoad={event=>setSize({width:event.currentTarget.naturalWidth,height:event.currentTarget.naturalHeight})}
   style={size?{width:Math.round(size.width*fit*zoom),height:Math.round(size.height*fit*zoom)}:undefined}/>
 </div>;
}

/**
 * Universal viewer in the global Modal (size viewer): name in the title, zoom and download in the header,
 * arrows to move between the files of the list, and a renderer per type. Escape closes through the dialog.
 */
export function FileViewer({open,items,index,onIndex,onClose,load,onDownload}:{open:boolean;items:ViewerItem[];index:number;onIndex(index:number):void;onClose():void;
 load(item:ViewerItem):Promise<{ok:true;data:PreviewFile}|{ok:false;message:string}>;onDownload(item:ViewerItem):void}){
 const item=items[index],[loaded,setLoaded]=useState<Loaded>(null),[zoom,setZoom]=useState(1);
 const kind=item?documentKind(item.mime_type):'other',zoomable=kind==='pdf'||kind==='image';
 useEffect(()=>{
  if(!open||!item)return;let active=true,created:string|null=null;setLoaded(null);setZoom(1);
  if(kind==='other'){setLoaded({error:''});return;}
  void load(item).then(result=>{
   if(!active)return;
   if(!result.ok){setLoaded({error:result.message});return;}
   created=kind==='pdf'?null:URL.createObjectURL(new Blob([Uint8Array.from(result.data.bytes)],{type:result.data.mimeType}));
   setLoaded({file:result.data,url:created});
  });
  return()=>{active=false;if(created)URL.revokeObjectURL(created);};
 },[open,item?.id]);
 useEffect(()=>{
  if(!open)return;
  const key=(event:KeyboardEvent)=>{
   if((event.target as HTMLElement).closest('input,textarea'))return;
   if(event.key==='ArrowLeft'&&index>0)onIndex(index-1);
   if(event.key==='ArrowRight'&&index<items.length-1)onIndex(index+1);
   if(zoomable&&(event.key==='+'||event.key==='='))setZoom(current=>ZOOMS.find(value=>value>current)??current);
   if(zoomable&&event.key==='-')setZoom(current=>[...ZOOMS].reverse().find(value=>value<current)??current);
  };
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[open,index,items.length,onIndex,zoomable]);
 const content=!item?null:!loaded?<Skeleton className="viewer-skeleton"/>
  :'error' in loaded?<div className="viewer-unavailable"><Icon name="document"/><strong>{item.name}</strong>
   <p>{loaded.error||'Este tipo de arquivo não tem visualização no aplicativo. Baixe para abrir no computador.'}</p></div>
  :kind==='pdf'?<PdfView file={loaded.file} zoom={zoom}/>
  :kind==='image'?<ImageView url={loaded.url!} name={item.name} zoom={zoom}/>
  :<MediaPlayer url={loaded.url!} kind={kind==='video'?'video':'audio'} name={item.name}/>;
 const actions=item&&<>
  <span className="file-viewer-meta">{formatBytes(item.byte_size)}{items.length>1?` · ${index+1} de ${items.length}`:''}</span>
  {zoomable&&<div className="file-viewer-zoom" role="group" aria-label="Zoom">
   <IconButton size="xs" label="Diminuir zoom" icon="minimize" disabled={zoom<=ZOOMS[0]} onClick={()=>setZoom(current=>[...ZOOMS].reverse().find(value=>value<current)??current)}/>
   <button type="button" className="file-viewer-zoom-value" aria-label="Voltar ao tamanho ajustado" onClick={()=>setZoom(1)}>{Math.round(zoom*100)}%</button>
   <IconButton size="xs" label="Aumentar zoom" icon="plus" disabled={zoom>=ZOOMS.at(-1)!} onClick={()=>setZoom(current=>ZOOMS.find(value=>value>current)??current)}/>
  </div>}
  <IconButton size="xs" label="Baixar" icon="download" variant="blue-hover" onClick={()=>onDownload(item)}/>
 </>;
 return <Modal open={open&&!!item} title={item?.name??''} size="viewer" className="file-viewer" actions={actions} onClose={onClose}>
  <div className="file-viewer-stage">
   {index>0&&<IconButton className="file-viewer-nav file-viewer-prev" label="Arquivo anterior" icon="chevron-left" onClick={()=>onIndex(index-1)}/>}
   <div className="file-viewer-content" data-kind={kind}>{content}</div>
   {index<items.length-1&&<IconButton className="file-viewer-nav file-viewer-next" label="Próximo arquivo" icon="chevron-right" onClick={()=>onIndex(index+1)}/>}
  </div>
 </Modal>;
}
