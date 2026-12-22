import type {AppNotification} from '../../../shared/notifications';
import {Button} from '../../design-system/primitives';
import {NotificationItem} from './NotificationItem';

/**
 * A list of notices, the same wherever notices are shown: "Marcar todas como lidas" always on top (full width, short), then
 * the notices, newest first.
 */
export function NotificationList({items,onOpen,onRead,onReadAll}:{items:AppNotification[]|null;onOpen(item:AppNotification):void;onRead(item:AppNotification):void;onReadAll():void}){
 const unread=items?.some(item=>!item.read_at)??false;
 return <div className="notification-panel">
  <Button variant="bare" className="notification-read-all" text="Marcar todas como lidas" disabled={!unread} onClick={onReadAll}/>
  {!items?.length?<p className="notification-empty">{items?'Seus avisos aparecerão aqui.':'Carregando…'}</p>
   :<ul className="notification-list">{items.map(item=><li key={item.id}>
    <NotificationItem title={item.title} subject={item.subject} detail={item.detail} note={item.note} createdAt={item.created_at} read={!!item.read_at}
     tone={item.kind==='pleading_failed'?'danger':undefined} onOpen={()=>onOpen(item)} onRead={()=>onRead(item)}/></li>)}</ul>}
 </div>;
}
