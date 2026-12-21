import {Icon} from '../Icon';
import {Tooltip} from '../Tooltip';
import type {RecordPresence} from './useRecordPresence';
import './presence.css';

const shown=5;
const initials=(name:string)=>name.trim().split(/\s+/).map(part=>Array.from(part)[0]).filter((_,index,all)=>index===0||index===all.length-1).join('').toLocaleUpperCase('pt-BR');
const firstName=(name:string)=>name.trim().split(/\s+/)[0]??'';
/** Who is in the record: the person editing first, with a pencil, and the ones looking. `editable` says who edits in words. */
export function PresencePeople({presence,editable}:{presence:RecordPresence;editable:boolean}){
 const {session,people,editor,editing}=presence;
 if(!session)return null;
 // The same person in two screens appears once, as who edits when one of them edits.
 const mine=people.find(person=>person.session===session)?.userId,ordered=[...people].sort((a,b)=>Number(b.editing)-Number(a.editing)||a.since-b.since);
 const unique=ordered.filter((person,index)=>ordered.findIndex(other=>other.userId===person.userId)===index),hidden=unique.slice(shown);
 const describe=(person:typeof people[number])=>`${person.userId===mine?'Você':person.name} está ${person.editing&&editable?'editando':'visualizando'}`;
 const status=!editable?'':editing?'Você está editando':!editor?'Ninguém está editando':editor.userId===mine?'Você está editando em outra tela':`${firstName(editor.name)} está editando`;
 return <div className="presence">
  <span role="status">{status}</span>
  <ul aria-label="Pessoas neste registro">
   {unique.slice(0,shown).map(person=><li key={person.userId}><Tooltip content={describe(person)}>
    <span className="presence-person" data-editing={person.editing&&editable||undefined} tabIndex={0} role="img" aria-label={describe(person)}>{initials(person.name)}{person.editing&&editable&&<Icon name="edit"/>}</span>
   </Tooltip></li>)}
   {!!hidden.length&&<li><Tooltip content={hidden.map(describe).join(' · ')}><span className="presence-person" tabIndex={0} role="img" aria-label={hidden.map(describe).join('. ')}>+{hidden.length}</span></Tooltip></li>}
  </ul>
 </div>;
}
