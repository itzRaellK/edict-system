import {useEffect,useLayoutEffect,useRef,useState,type RefObject} from 'react';
import {getDocument,GlobalWorkerOptions,type PDFDocumentProxy,type RenderTask} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {documentKind,formatBytes,type PreviewFile} from '../../../shared/client-documents';
import {Button} from '../../design-system/primitives';
import {Icon} from '../Icon';
import {Modal} from '../Modal';
import {Skeleton} from '../Skeleton';
import {toast} from '../toast';
import {MediaPlayer} from './MediaPlayer';
import './viewer.css';

GlobalWorkerOptions.workerSrc=workerUrl;
export interface ViewerItem {id:string;name:string;mime_type:string;byte_size:number}
type Loaded={file:PreviewFile;url:string|null}|'unsupported'|'failed'|null;
const ZOOMS=[0.5,0.75,1,1.25,1.5,2,2.5,3];
const nextZoom=(current:number,direction:1|-1)=>direction>0?ZOOMS.find(value=>value>current)??current:[...ZOOMS].reverse().find(value=>value<current)??current;

/** Width of an element, kept current while the modal or the window is resized. */
function useWidth(area:RefObject<HTMLDivElement|null>){
 const [width,setWidth]=useState(0);
 useLayoutEffect(()=>{
  const element=area.current;if(!element)return;
  const measure=()=>setWidth(element.clientWidth);measure();
  const observer=new ResizeObserver(measure);observer.observe(element);return()=>observer.disconnect();
 },[area]);
 return width;
}

/** Ctrl + wheel zooms in and out; click and drag moves around the content when it is larger than the view. */
function useViewerGestures(area:RefObject<HTMLDivElement|null>,onZoom:(direction:1|-1)=>void){
 const zoom=useRef(onZoom);zoom.current=onZoom;
 useEffect(()=>{
  const element=area.current;if(!element)return;
  let drag:{x:number;y:number;left:number;top:number;pointer:number}|null=null;
  const wheel=(event:WheelEvent)=>{if(!event.ctrlKey)return;event.preventDefault();if(event.deltaY)zoom.current(event.deltaY<0?1:-1);};
  const down=(event:PointerEvent)=>{
   if(event.button!==0||(event.target as Element).closest('button,a,input,video,audio'))return;
   if(element.scrollWidth<=element.clientWidth&&element.scrollHeight<=element.clientHeight)return;
   drag={x:event.clientX,y:event.clientY,left:element.scrollLeft,top:element.scrollTop,pointer:event.pointerId};
   element.setPointerCapture(event.pointerId);element.dataset.dragging='true';event.preventDefault();
  };
  const move=(event:PointerEvent)=>{if(!drag||event.pointerId!==drag.pointer)return;element.scrollLeft=drag.left-(event.clientX-drag.x);element.scrollTop=drag.top-(event.clientY-drag.y);};
  const up=(event:PointerEvent)=>{if(!drag||event.pointerId!==drag.pointer)return;drag=null;delete element.dataset.dragging;if(element.hasPointerCapture(event.pointerId))element.releasePointerCapture(event.pointerId);};
  element.addEventListener('wheel',wheel,{passive:false});element.addEventListener('pointerdown',down);
  element.addEventListener('pointermove',move);element.addEventListener('pointerup',up);element.addEventListener('pointercancel',up);
  return()=>{element.removeEventListener('wheel',wheel);element.removeEventListener('pointerdown',down);element.removeEventListener('pointermove',move);element.removeEventListener('pointerup',up);element.removeEventListener('pointercancel',up);};
 },[area]);
}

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

function PdfView({file,zoom,onZoom}:{file:PreviewFile;zoom:number;onZoom(direction:1|-1):void}){
 const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[failed,setFailed]=useState(false),[page,setPage]=useState(1);
 const area=useRef<HTMLDivElement>(null),width=useWidth(area);
 useViewerGestures(area,onZoom);
 useEffect(()=>{
  let active=true;const loading=getDocument({data:Uint8Array.from(file.bytes),disableFontFace:true,useWasm:false});
  loading.promise.then(loaded=>{if(active)setPdf(loaded);},()=>{
   if(active){setFailed(true);toast.error('Não foi possível abrir este PDF.');}
  });
  return()=>{active=false;void loading.destroy().catch(()=>{});};
 },[file]);
 // At 100% each page fills the width of the viewer; the zoom grows or shrinks from there.
 const pageWidth=Math.round(Math.max(width-48,200)*zoom);
 const go=(target:number)=>area.current?.querySelector(`[data-page="${target}"]`)?.scrollIntoView({block:'start'});
 return <div className="viewer-pdf">
  <div className="viewer-pdf-scroll" ref={area}>
   {failed?null:!pdf?<Skeleton className="viewer-skeleton"/>
    :Array.from({length:pdf.numPages},(_,index)=><PdfPage key={index} pdf={pdf} number={index+1} width={pageWidth} onVisible={setPage}/>)}
  </div>
  {pdf&&pdf.numPages>1&&<div className="viewer-pager" role="group" aria-label="Páginas">
   <Button iconOnly size="sm" label="Página anterior" icon="chevron-left" disabled={page<=1} onClick={()=>go(page-1)}/>
   <span aria-live="polite">Página {page} de {pdf.numPages}</span>
   <Button iconOnly size="sm" label="Próxima página" icon="chevron-right" disabled={page>=pdf.numPages} onClick={()=>go(page+1)}/>
  </div>}
 </div>;
}

function ImageView({url,name,zoom,onZoom}:{url:string;name:string;zoom:number;onZoom(direction:1|-1):void}){
 const [size,setSize]=useState<{width:number;height:number}|null>(null),area=useRef<HTMLDivElement>(null),width=useWidth(area);
 useViewerGestures(area,onZoom);
 // At 100% the image fills the width of the viewer, as a PDF page does; scans are read from the top, scrolling down.
 const fit=size&&width?(width-48)/size.width:1;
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
 const changeZoom=(direction:1|-1)=>setZoom(current=>nextZoom(current,direction));
 useEffect(()=>{
  if(!open||!item)return;let active=true,created:string|null=null;setLoaded(null);setZoom(1);
  if(kind==='other'){setLoaded('unsupported');return;}
  void load(item).then(result=>{
   if(!active)return;
   if(!result.ok){setLoaded('failed');toast.error(result.message);return;}
   created=kind==='pdf'?null:URL.createObjectURL(new Blob([Uint8Array.from(result.data.bytes)],{type:result.data.mimeType}));
   setLoaded({file:result.data,url:created});
  }).catch(()=>{if(active){setLoaded('failed');toast.error('Não foi possível carregar a visualização.');}});
  return()=>{active=false;if(created)URL.revokeObjectURL(created);};
 },[open,item?.id]);
 useEffect(()=>{
  if(!open)return;
  const key=(event:KeyboardEvent)=>{
   if((event.target as HTMLElement).closest('input,textarea'))return;
   if(event.key==='ArrowLeft'&&index>0)onIndex(index-1);
   if(event.key==='ArrowRight'&&index<items.length-1)onIndex(index+1);
   if(zoomable&&(event.key==='+'||event.key==='='))changeZoom(1);
   if(zoomable&&event.key==='-')changeZoom(-1);
  };
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[open,index,items.length,onIndex,zoomable]);
 const content=!item?null:!loaded?<Skeleton className="viewer-skeleton"/>
  :loaded==='failed'?null
  :loaded==='unsupported'?<div className="viewer-unavailable"><Icon name="document"/><strong>{item.name}</strong>
   <p>Este tipo de arquivo não tem visualização no aplicativo. Baixe para abrir no computador.</p></div>
  :kind==='pdf'?<PdfView file={loaded.file} zoom={zoom} onZoom={changeZoom}/>
  :kind==='image'?<ImageView url={loaded.url!} name={item.name} zoom={zoom} onZoom={changeZoom}/>
  :<MediaPlayer url={loaded.url!} kind={kind==='video'?'video':'audio'} name={item.name}/>;
 const actions=item&&<>
  <span className="file-viewer-meta">{formatBytes(item.byte_size)}{items.length>1?` · ${index+1} de ${items.length}`:''}</span>
  {zoomable&&<div className="file-viewer-zoom" role="group" aria-label="Zoom">
   <Button iconOnly size="xs" label="Diminuir zoom" icon="minimize" disabled={zoom<=ZOOMS[0]} onClick={()=>changeZoom(-1)}/>
   <Button variant="bare" type="button" className="file-viewer-zoom-value" aria-label="Voltar ao tamanho ajustado" onClick={()=>setZoom(1)}>{Math.round(zoom*100)}%</Button>
   <Button iconOnly size="xs" label="Aumentar zoom" icon="plus" disabled={zoom>=ZOOMS.at(-1)!} onClick={()=>changeZoom(1)}/>
  </div>}
  <Button iconOnly size="xs" label="Baixar" icon="download" variant="blue-hover" onClick={()=>onDownload(item)}/>
 </>;
 return <Modal open={open&&!!item} title={item?.name??''} size="viewer" className="file-viewer" actions={actions} onClose={onClose}>
  <div className="file-viewer-stage">
   {index>0&&<Button iconOnly className="file-viewer-nav file-viewer-prev" label="Arquivo anterior" icon="chevron-left" onClick={()=>onIndex(index-1)}/>}
   <div className="file-viewer-content" data-kind={kind}>{content}</div>
   {index<items.length-1&&<Button iconOnly className="file-viewer-nav file-viewer-next" label="Próximo arquivo" icon="chevron-right" onClick={()=>onIndex(index+1)}/>}
  </div>
 </Modal>;
}
