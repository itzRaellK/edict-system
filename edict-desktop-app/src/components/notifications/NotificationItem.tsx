import {Button} from '../../design-system/primitives';
import {Icon} from '../Icon';
import './notifications.css';

const when=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});

/**
 * One notice of the application, anywhere a list of notices is shown (the bell first), in a universal shape: the title with
 * the time, whose it is (the subject breaks only between words), the parts of the detail (each kept whole: a part that does
 * not fit goes down entire, so a process number is never split) and an optional note. Unread: a dot, a soft highlight, a
 * strong title and "Marcar como lida" in the bottom right corner, which marks it without leaving the screen. Read (read_at
 * filled in the database): calm, with a check. Opening the notice goes where it points. A failure is told in red.
 */
export function NotificationItem({title,subject,detail,note,createdAt,read,tone,onOpen,onRead}:{title:string;subject:string;detail:string;note?:string|null;createdAt:string;read:boolean;
 tone?:'danger';onOpen():void;onRead():void}){
 const parts=detail.split(' · ').map(part=>part.trim()).filter(Boolean);
 return <div className="notification-item" data-read={read||undefined} data-tone={tone}>
  <Button variant="bare" className="notification-open" onClick={onOpen}
   aria-label={[read?'':'Não lida.',title+'.',subject+'.',parts.join(', ')+(parts.length?'.':''),note?note+'.':''].filter(Boolean).join(' ')}>
   <span className="notification-mark" aria-hidden="true">{read?<Icon name="check"/>:null}</span>
   <span className="notification-text" aria-hidden="true">
    <span className="notification-head"><strong>{title}</strong><small>{when.format(new Date(createdAt))}</small></span>
    <span className="notification-subject">{subject}</span>
    {parts.length?<span className="notification-detail">{parts.map((part,index)=><span key={index}>{part}</span>)}</span>:null}
    {note?<span className="notification-note">{note}</span>:null}
   </span>
  </Button>
  {!read&&<Button variant="bare" className="notification-read" text="Marcar como lida" aria-label={`Marcar como lida: ${title}, ${subject}`} onClick={onRead}/>}
 </div>;
}
