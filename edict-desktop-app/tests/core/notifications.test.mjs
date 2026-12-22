import test from 'node:test';
import assert from 'node:assert/strict';
import {notificationRequest,notificationResponse,NOTIFICATION_LIMIT} from '../../dist-electron/shared/notifications.js';

const id='b3eb824c-18c5-46c2-ab25-c00070a86691';
const row={id,kind:'pleading_ready',title:'Peça pronta para revisar',subject:'Maria Lima',detail:'Petição inicial · Processo 1',note:'2 pontos para conferir',link:`#/pecas/previdenciario/${id}`,read_at:null,created_at:'2026-12-22T10:00:00Z'};

test('sino: os avisos mais recentes pela view da pessoa, a contagem por RPC e "lido" direto em read_at', () => {
  const list=notificationRequest('list');
  assert.equal(`${list.schema}.${list.view}`,'notifications.my_notifications');assert.equal(list.limit,NOTIFICATION_LIMIT);assert.deepEqual(list.order,['-created_at','-id']);
  assert.deepEqual(notificationRequest('unread'),{rpc:'unread_count',args:{}});
  const read=notificationRequest('read',{id});
  assert.equal(read.write,'update');assert.equal(`${read.schema}.${read.table}`,'notifications.notifications');assert.deepEqual(Object.keys(read.values),['read_at']);
  assert.equal(notificationRequest('read',{id:'x'}),null);
});

test('sino: linhas conferidas; link só para rotas do app', () => {
  assert.deepEqual(notificationResponse('list',[row]),[row]);
  assert.equal(notificationResponse('list',[{...row,link:'https://exemplo.com'}]),null);
  assert.equal(notificationResponse('list',[{...row,kind:'outro'}]),null);
  assert.equal(notificationResponse('unread',3),3);assert.equal(notificationResponse('unread',-1),null);
});
