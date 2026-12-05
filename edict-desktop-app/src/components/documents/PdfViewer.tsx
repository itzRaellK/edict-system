import {useEffect,useRef,useState} from 'react';
import {getDocument,GlobalWorkerOptions,type PDFDocumentProxy,type RenderTask} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {PreviewFile} from '../../../shared/client-documents';
import {IconButton} from '../../design-system/primitives';
import {Skeleton} from '../Skeleton';

GlobalWorkerOptions.workerSrc=workerUrl;

/** Renders a PDF from bytes supplied by the caller (client folders, Sophia downloads). */
export default function PdfViewer({file,onClose,onDownload}:{file:PreviewFile;onClose():void;onDownload():void}){
  const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null);
  const [page,setPage]=useState(1);
  const [width,setWidth]=useState(0);
  const [error,setError]=useState('');
  const [renderedPage,setRenderedPage]=useState(0);
  const area=useRef<HTMLDivElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);

  useEffect(()=>{
    let active=true;
    let loading:ReturnType<typeof getDocument>|undefined;
    void (async()=>{
      try{
        loading=getDocument({data:Uint8Array.from(file.bytes),disableFontFace:true,useWasm:false});
        const loaded=await loading.promise;
        if(active)setPdf(loaded);
      }catch{
        if(active)setError('Não consegui abrir a prévia deste PDF.');
      }
    })();
    return()=>{active=false;void loading?.destroy().catch(()=>{});};
  },[file]);

  useEffect(()=>{
    const element=area.current;
    if(!element)return;
    const measure=()=>setWidth(element.clientWidth);
    const observer=new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return()=>observer.disconnect();
  },[]);

  useEffect(()=>{
    const target=canvas.current;
    if(!pdf||!target||width<1)return;
    let active=true;
    let task:RenderTask|undefined;
    void (async()=>{
      try{
        const sheet=await pdf.getPage(page);
        if(!active)return;
        const original=sheet.getViewport({scale:1});
        const scale=Math.min(1.6,Math.max(0.3,(width-24)/original.width));
        const viewport=sheet.getViewport({scale});
        const density=Math.min(window.devicePixelRatio||1,2);
        target.width=Math.ceil(viewport.width*density);
        target.height=Math.ceil(viewport.height*density);
        target.style.width=Math.ceil(viewport.width)+'px';
        task=sheet.render({canvas:target,viewport,transform:density===1?undefined:[density,0,0,density,0,0]});
        await task.promise;
        if(active){setRenderedPage(page);setError('');}
      }catch{
        if(active)setError('Não consegui exibir esta página.');
      }
    })();
    return()=>{active=false;task?.cancel();};
  },[pdf,page,width]);

  const ready=renderedPage===page&&!error;
  return <section className="client-pdf" aria-label="Visualização do PDF">
    <header className="client-pdf-toolbar">
      <IconButton label="Fechar visualização" icon="chevron-left" onClick={onClose}/>
      <span className="client-pdf-name">{file.name}</span>
      <div className="client-pdf-actions">
        <IconButton label="Página anterior" icon="chevron-left" disabled={page===1} onClick={()=>setPage(current=>current-1)}/>
        <span aria-live="polite">{pdf?('Página '+page+' de '+pdf.numPages):'—'}</span>
        <IconButton label="Próxima página" icon="chevron-right" disabled={!pdf||page>=pdf.numPages} onClick={()=>setPage(current=>current+1)}/>
        <IconButton label="Baixar PDF" icon="download" onClick={onDownload}/>
      </div>
    </header>
    <div className="client-pdf-viewport" ref={area} aria-busy={!ready&&!error}>
      {error?<p role="alert" className="client-document-error">{error}</p>:!ready?<Skeleton className="client-pdf-skeleton"/>:null}
      <canvas ref={canvas} hidden={!ready} aria-label={'Prévia da página '+page}/>
    </div>
  </section>;
}
