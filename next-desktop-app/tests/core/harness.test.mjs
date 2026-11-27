import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AgentHarness } from '../../dist-electron/electron/agent/harness.cjs';

const context = { actorId: 'authenticated-test', permissions: new Set() };
test('harness funciona com provedores distintos sem alterar a política de ferramentas', async () => {
  for (const id of ['openai-adapter', 'anthropic-adapter']) {
    const provider = { id, async turn(messages) { return messages.length === 1 ? { type: 'tools', calls: [{ id: 'lookup-1', name: 'lookup', arguments: { text: 'documento' } }] } : { type: 'answer', text: messages.at(-1).content }; } };
    let count = 0;
    const tool = { name: 'lookup', description: 'Fonte autorizada', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, permission: 'knowledge.read', validate(args) { return typeof args?.text === 'string'; }, async execute() { count++; return 'Resultado da fonte'; } };
    const harness = new AgentHarness(provider, [tool]);
    assert.equal((await harness.run('Consultar', context, new AbortController().signal)).status, 'denied');
    assert.equal(count, 0);
    assert.deepEqual(await harness.run('Consultar', { ...context, permissions: new Set(['knowledge.read']) }, new AbortController().signal), { status: 'completed', text: 'Resultado da fonte' });
    assert.equal(count, 1);
  }
});
test('harness preserva chamadas na conversa e recusa argumentos inválidos', async () => {
  let observed = [];
  const tool = { name: 'lookup', description: 'Consulta', inputSchema: { type: 'object' }, permission: 'read', validate(args) { return typeof args?.text === 'string'; }, async execute() { return 'Fonte'; } };
  const provider = { id: 'test-only', async turn(messages) { observed = structuredClone(messages); return messages.length === 1 ? { type: 'tools', calls: [{ id: 'call', name: 'lookup', arguments: { text: 'consulta' } }] } : { type: 'answer', text: 'Resposta' }; } };
  const scope = { actorId: 'test', permissions: new Set(['read']) };
  assert.equal((await new AgentHarness(provider, [tool]).run('Consulta', scope, new AbortController().signal)).status, 'completed');
  assert.equal(observed[1].role, 'assistant');
  assert.equal(observed[1].toolCalls[0].id, observed[2].toolCallId);
  const invalid = { id: 'invalid', async turn() { return { type: 'tools', calls: [{ id: 'bad', name: 'lookup', arguments: null }] }; } };
  assert.equal((await new AgentHarness(invalid, [tool]).run('Consulta', scope, new AbortController().signal)).status, 'denied');
});
test('harness distingue provedor ausente, cancelamento e limite de etapas', async () => {
  assert.equal((await new AgentHarness(null).run('Consultar', context, new AbortController().signal)).status, 'unconfigured');
  const controller = new AbortController(); controller.abort();
  const provider = { id: 'test-only', async turn() { return { type: 'tools', calls: [] }; } };
  assert.equal((await new AgentHarness(provider).run('Consultar', context, controller.signal)).status, 'cancelled');
  assert.equal((await new AgentHarness(provider, [], 2).run('Consultar', context, new AbortController().signal)).status, 'limit');
});
