import {Redis,type RedisOptions} from 'ioredis';
import {z} from 'zod';
import type {Actor} from './contracts.js';
import {redisConnection} from './jobs.js';
import {executionSettings} from './settings.js';

/** Records where the people looking see each other. A new screen adds its kind here and uses the same routes and components. */
export const presenceKinds=['pleading','user'] as const;
export type PresenceKind=typeof presenceKinds[number];
/** session: one open screen. version: what the person editing has open, so the ones looking know when to read it again. */
export const PresenceBody=z.object({session:z.uuid(),edit:z.boolean().optional(),version:z.string().max(120).optional(),leave:z.boolean().optional()}).strict();
export interface PresencePerson {session:string;userId:string;name:string;editing:boolean;since:number;version:string|null}

/**
 * One value per record, changed in a single step: who has it open and the only one editing. Who asks to edit while another
 * person edits stays looking; who stops answering leaves after the limit, and the place becomes free.
 */
const TOUCH=`
local t=redis.call('TIME') local now=t[1]*1000+math.floor(t[2]/1000)
local limit,session,user,name,edit,version,leave=tonumber(ARGV[1]),ARGV[2],ARGV[3],ARGV[4],ARGV[5]=='1',ARGV[6],ARGV[7]=='1'
local raw=redis.call('GET',KEYS[1]) local state=raw and cjson.decode(raw) or {people={}}
for id,person in pairs(state.people) do if now-person.seen>limit then state.people[id]=nil end end
if leave then
  local mine=state.people[session] if mine and mine.userId==user then state.people[session]=nil end
elseif session~='' then
  local mine=state.people[session]
  if not mine then mine={userId=user,since=now} state.people[session]=mine end
  if mine.userId==user then
    mine.name=name mine.seen=now
    if version~='' then mine.version=version end
  else edit=false end
end
if state.editor and not state.people[state.editor] then state.editor=nil end
if session~='' and not edit and state.editor==session then state.editor=nil end
if edit and not leave and not state.editor then state.editor=session end
if next(state.people)==nil then redis.call('DEL',KEYS[1]) else redis.call('SET',KEYS[1],cjson.encode(state),'PX',limit) end
return cjson.encode(state)`;

export class Presence {
  constructor(private readonly redis:Pick<Redis,'eval'>){}
  touch(kind:PresenceKind,id:string,actor:Actor,input:z.infer<typeof PresenceBody>):Promise<PresencePerson[]>{
    return this.run(kind,id,[input.session,actor.id,actor.name,input.edit?'1':'0',input.version??'',input.leave?'1':'0']);
  }
  /** The only person editing now, or nobody. */
  async editor(kind:PresenceKind,id:string){return (await this.run(kind,id,['','','','0','','0'])).find(person=>person.editing)??null;}
  private async run(kind:PresenceKind,id:string,values:string[]){
    const state=JSON.parse(await this.redis.eval(TOUCH,1,`edict:presence:${kind}:${id}`,String(executionSettings.presence.limitMs),...values) as string) as
      {editor?:string;people:Record<string,{userId:string;name:string;since:number;version?:string}>};
    return Object.entries(state.people).map(([session,{userId,name,since,version}])=>({session,userId,name,since,version:version??null,editing:session===state.editor})).sort((a,b)=>a.since-b.since);
  }
}
/** Connection for the short-lived state of the screens, apart from the queues. */
export function stateRedis(url:string){
  const redis=new Redis({...redisConnection(url),enableOfflineQueue:true} as RedisOptions);
  redis.on('error',()=>console.error(JSON.stringify({event:'presence.connection.failed'})));
  return redis;
}
