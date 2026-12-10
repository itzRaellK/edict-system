import test from 'node:test';
import assert from 'node:assert/strict';
import { createSophiaSession, elapsedTime, sophiaReducer } from '../../dist-electron/shared/sophia-workspace.js';

const reduce = (state, ...actions) => actions.reduce(sophiaReducer, state);

test('preserva o rascunho de cada conversa e não cria vazias repetidas', () => {
  const initial = createSophiaSession('first');
  assert.equal(sophiaReducer(initial, { type: 'create-conversation', id: 'unused' }), initial);
  const state = reduce(initial, { type: 'draft', text: 'Rascunho A' }, { type: 'create-conversation', id: 'second' }, { type: 'draft', text: 'Rascunho B' }, { type: 'activate', id: 'first' });
  assert.equal(state.activeId, 'first');
  assert.deepEqual(state.conversations.map(chat => chat.draft), ['Rascunho A', 'Rascunho B']);
  assert.equal(initial.conversations[0].draft, '');
});

test('registra somente a mensagem do usuário e mantém o título após novos envios', () => {
  let state = createSophiaSession('first');
  assert.equal(sophiaReducer(state, { type: 'send', messageId: 'empty' }), state);
  state = reduce(state, { type: 'draft', text: '  Primeira\nmensagem  ' }, { type: 'send', messageId: 'one' }, { type: 'draft', text: 'Próxima' }, { type: 'send', messageId: 'two' });
  assert.equal(state.conversations[0].title, 'Primeira mensagem');
  assert.equal(state.conversations[0].draft, '');
  assert.deepEqual(state.conversations[0].messages.map(message => message.role), ['user', 'user']);
  assert.equal(state.conversations[0].messages[0].text, 'Primeira\nmensagem');
});

test('pastas recusam nomes vazios, repetidos e vínculos inexistentes', () => {
  const initial = createSophiaSession('first');
  assert.equal(sophiaReducer(initial, { type: 'create-folder', id: 'bad', name: '  ' }), initial);
  let state = reduce(initial, { type: 'create-folder', id: 'routine', name: 'Rotina' }, { type: 'create-folder', id: 'duplicate', name: ' rotina ' });
  assert.equal(state.folders.length, 1);
  assert.equal(sophiaReducer(state, { type: 'move', id: 'first', folderId: 'unknown' }), state);
  state = sophiaReducer(state, { type: 'move', id: 'first', folderId: 'routine' });
  assert.equal(state.conversations[0].folderId, 'routine');
  state = sophiaReducer(state, { type: 'move', id: 'first', folderId: null });
  assert.equal(state.conversations[0].folderId, null);
});

test('inativar a conversa ativa seleciona outra e impede reabrir a inativa', () => {
  let state = reduce(createSophiaSession('first'), { type: 'draft', text: 'Preservar' }, { type: 'create-conversation', id: 'second' });
  state = sophiaReducer(state, { type: 'inactivate', id: 'second', fallbackId: 'unused' });
  assert.equal(state.activeId, 'first');
  assert.equal(state.conversations.some(chat=>chat.id==='second'),false);
  assert.equal(sophiaReducer(state, { type: 'activate', id: 'second' }), state);
  assert.equal(state.conversations[0].draft, 'Preservar');
});

test('inativar a última conversa deixa uma nova vazia e uma sessão nova não herda textos', () => {
  const state = reduce(createSophiaSession('first'), { type: 'draft', text: 'Texto da sessão anterior' }, { type: 'send', messageId: 'one' }, { type: 'inactivate', id: 'first', fallbackId: 'new' });
  assert.equal(state.activeId, 'new');
  assert.equal(state.conversations.filter(chat => chat.status === 'active').length, 1);
  assert.equal(state.conversations[0].messages.length, 0);
  assert.equal(createSophiaSession('another-session').conversations[0].messages.length, 0);
});


test('excluir pasta remove suas conversas do cache e preserva conversas externas',()=>{
 const original=reduce(createSophiaSession('first'),{type:'draft',text:'Mensagem do grupo'},{type:'send',messageId:'sent'},
  {type:'create-folder',id:'folder',name:'Rotina'},{type:'move',id:'first',folderId:'folder'},
  {type:'create-conversation',id:'second'},{type:'draft',text:'Fora do grupo'},
  {type:'create-conversation',id:'third'},{type:'move',id:'third',folderId:'folder'});
 const outside=original.conversations[1];
 const state=sophiaReducer(original,{type:'delete-folder',id:'folder',fallbackId:'new'});
 assert.equal(state.activeId,'second');assert.equal(state.folders.length,0);
 assert.equal(state.conversations.some(c=>c.folderId==='folder'),false);
 assert.deepEqual(state.conversations[0],outside);assert.equal(original.conversations[0].status,'active');
 assert.equal(sophiaReducer(state,{type:'delete-folder',id:'missing',fallbackId:'new'}),state);
 const empty=sophiaReducer(reduce(createSophiaSession('only'),{type:'create-folder',id:'folder',name:'Grupo'},{type:'move',id:'only',folderId:'folder'}),{type:'delete-folder',id:'folder',fallbackId:'blank'});
 assert.equal(empty.activeId,'blank');assert.equal(empty.conversations.filter(c=>c.status==='active').length,1);
});


test('conclui upload na conversa de origem sem consumir um novo rascunho ou mudar a conversa selecionada',()=>{
 let state=reduce(createSophiaSession('first'),{type:'draft',text:'Texto enviado'},{type:'create-conversation',id:'second'},{type:'draft',text:'Rascunho da segunda'},{type:'activate',id:'first'},{type:'draft',text:'Próxima mensagem'},{type:'activate',id:'second'});
 const file={id:'version',documentId:'document',name:'source.pdf',bytes:20,mimeType:'application/pdf',state:'stored',coverage:'pending'};
 state=sophiaReducer(state,{type:'send',conversationId:'first',text:'Texto enviado',messageId:'request',documents:[file]});
 assert.equal(state.activeId,'second');assert.equal(state.conversations[0].draft,'Próxima mensagem');assert.equal(state.conversations[1].draft,'Rascunho da segunda');assert.equal(state.conversations[0].messages[0].text,'Texto enviado');assert.deepEqual(state.conversations[0].messages[0].documents,[file]);
 const attached=sophiaReducer(createSophiaSession('new'),{type:'send',messageId:'file-only',text:'',documents:[file]});assert.equal(attached.conversations[0].title,'source.pdf');assert.equal(attached.conversations[0].messages[0].text,'');
});

test('tempo gasto legível, sem casas decimais, a partir dos dois horários', () => {
  const at = seconds => new Date(Date.UTC(2026, 11, 10, 9, 0, 0) + seconds * 1000).toISOString();
  assert.equal(elapsedTime(at(0), at(0.3)), '1 s');
  assert.equal(elapsedTime(at(0), at(35)), '35 s');
  assert.equal(elapsedTime(at(0), at(80)), '1 min 20 s');
  assert.equal(elapsedTime(at(0), at(120)), '2 min');
  assert.equal(elapsedTime(at(0), at(325)), '5 min 25 s');
  assert.equal(elapsedTime(at(0), at(3720)), '1 h 2 min');
  assert.equal(elapsedTime(undefined, at(5)), null);
  assert.equal(elapsedTime(at(10), at(5)), null);
});

test('mensagens criadas na sessão guardam o horário, para o tempo da resposta', () => {
  let state = createSophiaSession('c1');
  state = sophiaReducer(state, { type: 'send', id: 'c1', messageId: 'r1', text: 'Oi' });
  const asked = state.conversations[0].messages.at(-1);
  assert.ok(Date.parse(asked.createdAt) > 0);
});
