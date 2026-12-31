/** Who has a record open: one person edits, the others look, and everyone sees who is there (edict-backend/src/presence.ts). */
export const presenceKinds=['pleading','user'] as const;
export type PresenceKind=typeof presenceKinds[number];
/** `version` is what the person editing has open; when it changes, the ones looking read it again. */
export interface PresencePerson {session:string;userId:string;name:string;editing:boolean;since:number;version:string|null}
export interface PresenceState {session:string;people:PresencePerson[]}
export type PresenceResult={ok:true;data:PresenceState}|{ok:false;code:string};
export interface PresenceBridge {
  /** Starts to be seen in the record. `edit` asks for the place of who edits, given only while it is free. */
  enter(input:{kind:PresenceKind;id:string;edit:boolean}):Promise<PresenceResult>;
  /** Asks for the place of who edits, gives it back, or tells what is open in it. */
  update(input:{session:string;edit?:boolean;version?:string}):Promise<PresenceResult>;
  leave(input:{session:string}):Promise<void>;
  onChanged(callback:(state:PresenceState)=>void):()=>void;
}
/** Below the limit of the backend (20 s), with room for a lost answer. */
export const presenceIntervalMs=5_000;

const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function presenceTarget(input:unknown):{kind:PresenceKind;id:string;edit:boolean}|null{
  const value=(input&&typeof input==='object'?input:{}) as Record<string,unknown>;
  return presenceKinds.includes(value.kind as PresenceKind)&&uuid(value.id)&&typeof value.edit==='boolean'?{kind:value.kind as PresenceKind,id:value.id,edit:value.edit}:null;
}
export function presencePeople(value:unknown):PresencePerson[]|null{
  const people=(value as {people?:unknown}|null)?.people;
  if(!Array.isArray(people))return null;
  return people.filter((item):item is PresencePerson=>!!item&&uuid(item.session)&&uuid(item.userId)&&typeof item.name==='string'&&typeof item.editing==='boolean'&&typeof item.since==='number')
    .map(({session,userId,name,editing,since,version})=>({session,userId,name,editing,since,version:typeof version==='string'?version:null}));
}
