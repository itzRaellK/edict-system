import {randomUUID} from 'node:crypto';
import type {DesktopAuth} from './auth.cjs';
import {presenceIntervalMs,presencePeople,presenceTarget,type PresenceKind,type PresenceResult,type PresenceState} from '../shared/presence.js';

interface Place {session:string;kind:PresenceKind;id:string;edit:boolean;version?:string;timer?:ReturnType<typeof setInterval>}
/**
 * Keeps the open records of this window answered. It runs here, and not in the page, because a hidden page has its timers
 * slowed down and would lose the place of who is editing.
 */
export class RecordPresence {
 private readonly places=new Map<string,Place>();
 constructor(private readonly auth:Pick<DesktopAuth,'backendFetch'>,private readonly changed:(state:PresenceState)=>void){}
 async enter(input:unknown):Promise<PresenceResult> {
  const target=presenceTarget(input);if(!target)return {ok:false,code:'validation'};
  const place:Place={...target,session:randomUUID()};this.places.set(place.session,place);
  place.timer=setInterval(()=>void this.answer(place),presenceIntervalMs);
  const result=await this.answer(place);
  if(!result.ok)this.forget(place);
  return result;
 }
 async update(input:unknown):Promise<PresenceResult> {
  const {session,edit,version}=(input&&typeof input==='object'?input:{}) as {session?:unknown;edit?:unknown;version?:unknown},place=this.places.get(String(session));
  if(!place||edit!==undefined&&typeof edit!=='boolean'||version!==undefined&&(typeof version!=='string'||version.length>120))return {ok:false,code:'validation'};
  if(edit!==undefined)place.edit=edit;
  if(version!==undefined)place.version=version;
  return this.answer(place);
 }
 async leave(input:unknown){
  const place=this.places.get(String((input as {session?:unknown}|undefined)?.session));if(!place)return;
  this.forget(place);await this.send(place,{leave:true}).catch(()=>null);
 }
 /** The window closed, the page was loaded again or the session ended. */
 clear(){for(const place of [...this.places.values()])void this.leave(place);}
 private forget(place:Place){clearInterval(place.timer);this.places.delete(place.session);}
 private send(place:Place,more:object){
  return this.auth.backendFetch(`/v1/presence/${place.kind}/${place.id}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({session:place.session,...more}),signal:AbortSignal.timeout(presenceIntervalMs-500)});
 }
 private async answer(place:Place):Promise<PresenceResult> {
  try{
   const asked=place.edit,response=await this.send(place,{edit:asked,...(place.version?{version:place.version}:{})});
   if(!response)return {ok:false,code:'unauthorized'};
   const people=response.ok?presencePeople(await response.json()):null;
   if(!people)return {ok:false,code:'unavailable'};
   // Someone else has the place: from here on, this screen only looks, until the person asks for it again.
   if(asked&&!people.some(person=>person.session===place.session&&person.editing))place.edit=false;
   const state={session:place.session,people};
   if(this.places.has(place.session))this.changed(state);
   return {ok:true,data:state};
  }catch{return {ok:false,code:'unavailable'};}
 }
}
