import {useCallback,useEffect,useRef,useState} from 'react';
import {editorAddress} from '../../../shared/backend';
import {Button} from '../../design-system/primitives';
import {Skeleton,SkeletonGroup} from '../Skeleton';
import {reducedMotion} from '../usePresence';
import './document-editor.css';

export interface OpenedDocument {key:string;editing:boolean;config:Record<string,unknown>}
export type DocumentLoad={ok:true;data:OpenedDocument}|{ok:false;code:string};
const retryMs=4_000;
/**
 * The Word editor inside a page. It lives in a frame of another origin, without access to the Edict: it receives a signed
 * configuration and tells what happened. A new `source` opens the document again behind the one on screen, in the same
 * reading position, and only then replaces it.
 */
export function DocumentEditor({label,source,load,onOpened,onPending,onFailed}:{label:string;source:string;load():Promise<DocumentLoad>;
 onOpened?(document:OpenedDocument):void;
 /** True while what was typed has not reached the editor's server. */
 onPending?(pending:boolean):void;onFailed?(code:string):void}){
 const frame=useRef<HTMLIFrameElement>(null),handlers=useRef({load,onOpened,onPending,onFailed});handlers.current={load,onOpened,onPending,onFailed};
 const [state,setState]=useState<'opening'|'starting'|'ready'|'failed'>('opening'),[mounted,setMounted]=useState(false);
 const request=useRef(0),listening=useRef(false),opened=useRef<OpenedDocument|null>(null),shown=useRef(false),retry=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const send=useCallback(()=>{
  if(!listening.current||!opened.current)return;
  frame.current?.contentWindow?.postMessage({target:'edict-editor',type:'open',id:request.current,config:opened.current.config,motion:!reducedMotion()},editorAddress);
 },[]);
 const open=useCallback(async()=>{
  const current=++request.current;clearTimeout(retry.current);
  const result=await handlers.current.load().catch(():DocumentLoad=>({ok:false,code:'unavailable'}));
  if(current!==request.current)return;
  if(result.ok){opened.current=result.data;setMounted(true);send();return;}
  // The container is still starting: it is tried again by itself.
  if(result.code==='editor_unavailable'){if(!shown.current)setState('starting');retry.current=setTimeout(()=>void open(),retryMs);return;}
  if(!shown.current)setState('failed');
  handlers.current.onFailed?.(result.code);
 },[send]);
 useEffect(()=>{void open();},[open,source]);
 useEffect(()=>()=>{request.current++;clearTimeout(retry.current);},[]);
 useEffect(()=>{
  const receive=(event:MessageEvent)=>{
   if(event.source!==frame.current?.contentWindow||event.origin!==editorAddress||event.data?.source!=='edict-editor')return;
   const {type,id}=event.data as {type:string;id?:number};
   if(type==='loaded'){listening.current=true;send();return;}
   if(id!==request.current)return;
   if(type==='ready'){shown.current=true;setState('ready');handlers.current.onPending?.(false);handlers.current.onOpened?.(opened.current!);}
   if(type==='changed')handlers.current.onPending?.((event.data as {pending?:unknown}).pending===true);
   // The document was closed and saved meanwhile: there is a newer one.
   if(type==='outdated')void open();
   if(type==='error'){if(!shown.current)setState('failed');handlers.current.onFailed?.('editor_failed');}
  };
  window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
 },[open,send]);
 return <div className="document-editor" data-state={state}>
  {mounted&&<iframe ref={frame} title={label} src={`${editorAddress}/web-apps/apps/api/documents/edict.html?v=3`}/>}
  {state==='failed'?<div className="document-editor-message"><Button variant="secondary" text="Tentar novamente" onClick={()=>{setState('opening');void open();}}/></div>
  :state!=='ready'&&<SkeletonGroup label={state==='starting'?'O editor está iniciando':'Abrindo o documento'} className="document-editor-skeleton">
    <Skeleton height={34}/><div>{[70,100,96,88,100,92,64].map((width,index)=><Skeleton key={index} width={`${width}%`}/>)}</div></SkeletonGroup>}
 </div>;
}
