import {viewQuery} from './view-query.js';
import type {TableWrite} from './table-write.js';

/**
 * The bell (schema notifications): the newest notices of the person in the session, the unread count and "read". Notices
 * are written by the backend, by code, never by a model.
 */
/** The universal shape of a notice: what happened, whose, the parts of the detail (joined by ' · ') and an optional note. */
export interface AppNotification {id:string;kind:'pleading_ready'|'pleading_failed';title:string;subject:string;detail:string;note:string|null;link:string|null;read_at:string|null;created_at:string}
export type NotificationOperation='list'|'unread'|'read';
export type NotificationFailure='denied'|'validation'|'unavailable'|'failed';
export type NotificationResult<T>={ok:true;data:T}|{ok:false;code:NotificationFailure};
export interface NotificationsBridge {
 list():Promise<NotificationResult<AppNotification[]>>;
 unread():Promise<NotificationResult<number>>;
 read(input:{id:string}):Promise<NotificationResult<null>>;
}
/** How many notices the bell shows at once (the newest). */
export const NOTIFICATION_LIMIT=20;
const kinds=['pleading_ready','pleading_failed'];
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length<=max;
const instant=(value:unknown):value is string=>text(value,64)&&!Number.isNaN(Date.parse(value));

export function notificationRequest(operation:NotificationOperation,input:unknown={}){
 if(operation==='list'){const query=viewQuery('notifications','my_notifications','id,kind,title,subject,detail,note,link,read_at,created_at',NOTIFICATION_LIMIT);query.order=['-created_at','-id'];return query;}
 if(operation==='unread')return {rpc:'unread_count' as const,args:{}};
 if(!object(input)||!uuid(input.id))return null;
 const write:TableWrite={write:'update',schema:'notifications',table:'notifications',id:input.id,values:{read_at:new Date().toISOString()}};
 return write;
}
function notification(value:unknown):AppNotification|null {
 if(!object(value)||!uuid(value.id)||!kinds.includes(value.kind as string)||!text(value.title,160)||!text(value.subject,200)||!text(value.detail,300)||!(value.note===null||text(value.note,300))
  ||!(value.link===null||text(value.link,200)&&/^#\//.test(value.link))||!(value.read_at===null||instant(value.read_at))||!instant(value.created_at))return null;
 return {id:value.id,kind:value.kind as AppNotification['kind'],title:value.title,subject:value.subject,detail:value.detail,note:value.note as string|null,link:value.link as string|null,read_at:value.read_at as string|null,created_at:value.created_at};
}
export function notificationResponse(operation:NotificationOperation,value:unknown):AppNotification[]|number|null {
 if(operation==='unread')return Number.isSafeInteger(value)&&(value as number)>=0?value as number:null;
 if(!Array.isArray(value))return null;
 const rows=value.map(notification);
 return rows.every(Boolean)?rows as AppNotification[]:null;
}
