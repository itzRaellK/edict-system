import {useCallback,useEffect,useRef,useState} from 'react';
import type {PresenceKind,PresencePerson,PresenceState} from '../../../shared/presence';

const nobody:PresencePerson[]=[];
export interface RecordPresence {
 /** Null until the first answer. */
 session:string|null;people:PresencePerson[];editor:PresencePerson|null;editing:boolean;
 /** Takes the place of who edits, when it is free. */
 takeEdit():void;
 /** Tells the ones looking that what is open in the editor changed. */
 report(version:string):void;
}
/**
 * Who has this record open. `canEdit` asks for the place of who edits as soon as the record allows it, and again whenever
 * the place becomes free (a session that left or expired): the record opens in edit mode when nobody edits. Whoever finds
 * it taken only looks; the server gives the place to one person at a time.
 */
export function useRecordPresence(kind:PresenceKind,id:string|null,canEdit:boolean):RecordPresence{
 const [state,setState]=useState<PresenceState|null>(null),session=useRef<string|null>(null),wanted=useRef(canEdit);wanted.current=canEdit;
 useEffect(()=>{
  const bridge=window.edict?.presence;
  if(!id||!bridge)return;
  let active=true,retry:ReturnType<typeof setTimeout>|undefined;
  const stop=bridge.onChanged(next=>{if(active&&next.session===session.current)setState(next);});
  const enter=async()=>{
   const asked=wanted.current,result=await bridge.enter({kind,id,edit:asked}).catch(()=>null);
   if(!result?.ok){if(active)retry=setTimeout(()=>void enter(),3_000);return;}
   if(!active){void bridge.leave({session:result.data.session});return;}
   session.current=result.data.session;setState(result.data);
   if(wanted.current!==asked)void bridge.update({session:result.data.session,edit:wanted.current});
  };
  void enter();
  return()=>{active=false;clearTimeout(retry);stop();if(session.current)void bridge.leave({session:session.current});session.current=null;setState(null);};
 },[kind,id]);
 useEffect(()=>{if(session.current)void window.edict?.presence.update({session:session.current,edit:canEdit});},[canEdit]);
 const free=!!state&&!state.people.some(person=>person.editing);
 useEffect(()=>{if(canEdit&&free&&session.current)void window.edict?.presence.update({session:session.current,edit:true});},[canEdit,free]);
 const takeEdit=useCallback(()=>{if(session.current)void window.edict?.presence.update({session:session.current,edit:true});},[]);
 const report=useCallback((version:string)=>{if(session.current)void window.edict?.presence.update({session:session.current,version});},[]);
 const people=state?.people??nobody,editor=people.find(person=>person.editing)??null;
 return {session:state?.session??null,people,editor,editing:!!editor&&editor.session===state?.session,takeEdit,report};
}
