import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace, workspaceReducer } from '../../dist-electron/shared/workspace-tabs.js';

const open = (state, id) => workspaceReducer(state, { type: 'open', tab: { id, title: id, closable: true } });

test('Início é fixa, inclusive ao tentar abri-la novamente como fechável', () => {
  const initial = createWorkspace();
  assert.deepEqual(workspaceReducer(initial, { type: 'close', id: 'home' }), initial);
  const state = open(initial, 'home');
  assert.equal(state.tabs.length, 1);
  assert.equal(state.tabs[0].closable, false);
});

test('abrir uma página existente seleciona a mesma aba e preserva as demais', () => {
  const initial = createWorkspace();
  let state = open(open(initial, 'tasks'), 'calendar');
  state = open(state, 'tasks');
  assert.deepEqual(state.tabs.map(tab => tab.id), ['home', 'tasks', 'calendar']);
  assert.equal(state.activeId, 'tasks');
  assert.deepEqual(initial, createWorkspace());
});

test('fechar a aba ativa seleciona a vizinha e fechar outra mantém a seleção', () => {
  let state = open(open(createWorkspace(), 'tasks'), 'calendar');
  state = workspaceReducer(state, { type: 'close', id: 'tasks' });
  assert.equal(state.activeId, 'calendar');
  state = workspaceReducer(state, { type: 'close', id: 'calendar' });
  assert.equal(state.activeId, 'home');
  assert.equal(state.tabs.length, 1);
});

test('reiniciar a navegação limpa as abas da sessão anterior e ignora IDs ausentes', () => {
  const state = open(createWorkspace(), 'tasks');
  assert.equal(workspaceReducer(state, { type: 'activate', id: 'unknown' }), state);
  assert.deepEqual(workspaceReducer(state, { type: 'reset' }), createWorkspace());
});
