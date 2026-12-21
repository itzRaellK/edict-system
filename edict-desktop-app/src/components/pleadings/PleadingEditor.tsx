import {useEffect,useRef,useState} from 'react';
import {DocumentEditor,type OpenedDocument} from '../editor/DocumentEditor';
import {useTheme} from '../../design-system/theme';
import type {RecordPresence} from '../presence/useRecordPresence';
import {toast} from '../toast';
import {pleadingMessage} from './pleading-text';

/** Whoever looks receives what changed at most this often: each time, the document is opened again behind the one on screen. */
const refreshMs=8_000;
/** The document of a pleading: Word for who edits, reading for the others, following what is being written. */
export function PleadingEditor({id,label,presence,onPending}:{id:string;label:string;presence:RecordPresence;onPending(pending:boolean):void}){
 const theme=useTheme().theme==='light'?'light':'dark';
 const {session,editing,editor}=presence,document=useRef<OpenedDocument|null>(null),changes=useRef(0),pending=useRef(false);
 const wanted=editing?'edit':`view ${editor?.session??''} ${editor?.version??''}`,[source,setSource]=useState(wanted),last=useRef(Date.now());
 // Another person, another mode: at once. Only more text from the same person: in intervals.
 const person=(value:string)=>value.split(' ').slice(0,2).join(' ');
 useEffect(()=>{
  if(wanted===source)return;
  const change=()=>{last.current=Date.now();setSource(wanted);};
  if(person(wanted)!==person(source)){change();return;}
  const timer=setTimeout(change,Math.max(0,last.current+refreshMs-Date.now()));return()=>clearTimeout(timer);
 },[wanted,source]);
 useEffect(()=>()=>onPending(false),[onPending]);
 function report(){if(document.current?.editing)presence.report(`${document.current.key}:${changes.current}`);}
 return <DocumentEditor label={label} source={`${theme} ${source}`}
  load={()=>window.edict!.pleadings.open({id,session:session!,theme})}
  onOpened={opened=>{document.current=opened;report();}}
  onPending={next=>{onPending(next);if(pending.current&&!next){changes.current++;report();}pending.current=next;}}
  onFailed={code=>toast.error(pleadingMessage(code))}/>;
}
