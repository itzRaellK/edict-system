import {useEffect,useRef,useState} from 'react';
import {documentKind} from '../../../shared/client-documents';
import {Icon} from '../Icon';
import './document-thumbnail.css';

/**
 * Small stored preview of a client document (images, PDFs, videos), loaded when it appears on screen;
 * other files show their type. Shared by the client folder and the Sophia chat.
 */
export function DocumentThumbnail({id,name,mimeType,hasThumbnail}:{id:string;name:string;mimeType:string;hasThumbnail:boolean}){
 const kind=documentKind(mimeType),[url,setUrl]=useState<string|null>(null),box=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!hasThumbnail||!box.current)return;
  let active=true,created:string|null=null;
  const observer=new IntersectionObserver(entries=>{
   if(!entries.some(entry=>entry.isIntersecting))return;observer.disconnect();
   void window.edict?.clientDocuments.thumbnail({id}).then(result=>{
    if(!active||!result.ok)return;created=URL.createObjectURL(new Blob([Uint8Array.from(result.data)],{type:'image/jpeg'}));setUrl(created);
   });
  });
  observer.observe(box.current);
  return()=>{active=false;observer.disconnect();if(created)URL.revokeObjectURL(created);};
 },[id,hasThumbnail]);
 const extension=/\.([^.]+)$/.exec(name)?.[1]?.toUpperCase()??'';
 return <div className="folder-thumb" ref={box} data-kind={kind}>
  {url?<img src={url} alt=""/>:<><Icon name="document"/><span>{extension}</span></>}
 </div>;
}
