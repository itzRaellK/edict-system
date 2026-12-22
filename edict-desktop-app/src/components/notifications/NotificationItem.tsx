import {Button} from '../../design-system/primitives';
import {Icon} from '../Icon';
import './notifications.css';

const when=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});

/**
 * One notice of the application, anywhere a list of notices is shown (the bell first). Unread: a dot, a soft highlight and
 * a strong title. Read (read_at filled in the database): calm, with a check. A failure is told in red.
 */
export function NotificationItem({title,body,createdAt,read,tone,onOpen}:{title:string;body:string;createdAt:string;read:boolean;tone?:'danger';onOpen():void}){
 return <Button variant="bare" className="notification-item" data-read={read||undefined} data-tone={tone} onClick={onOpen}
  aria-label={`${read?'':'Não lida. '}${title}. ${body}`}>
  <span className="notification-mark" aria-hidden="true">{read?<Icon name="check"/>:null}</span>
  <span className="notification-text">
   <strong>{title}</strong>
   <span>{body}</span>
   <small>{when.format(new Date(createdAt))}{read?' · lida':''}</small>
  </span>
 </Button>;
}
