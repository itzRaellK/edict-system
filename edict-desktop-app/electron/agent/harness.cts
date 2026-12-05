import type { AgentContext, AgentMessage, AgentProvider, AgentResult, AgentTool } from '../../shared/agent.js';

export class AgentHarness {
  constructor(private provider: AgentProvider | null, private tools: readonly AgentTool[] = [], private maxSteps = 6) {}
  async run(input: string, context: AgentContext, signal: AbortSignal): Promise<AgentResult> {
    if (!this.provider) return { status: 'unconfigured', text: 'O provedor de IA ainda não foi configurado.' };
    if (!context.actorId || !input.trim() || input.length > 12000) return { status: 'denied', text: 'Solicitação não autorizada.' };
    // Context and permissions come from the trusted service, never from the model or renderer.
    const permitted = this.tools.filter(tool => context.permissions.has(tool.permission));
    const messages: AgentMessage[] = [{ role: 'user', content: input }];
    const executed = new Map<string, { name: string; arguments: string; result: string }>();
    try {
      for (let step = 0; step < this.maxSteps; step++) {
        signal.throwIfAborted();
        const turn = await this.provider.turn(messages, { signal, tools: permitted.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
        signal.throwIfAborted();
        if (turn.type === 'answer') return { status: 'completed', text: turn.text };
        if (turn.calls.length > 8) return { status: 'limit', text: 'Limite de ferramentas por etapa atingido.' };
        messages.push({ role: 'assistant', content: turn.text ?? '', toolCalls: turn.calls });
        for (const call of turn.calls) {
          signal.throwIfAborted();
          const tool = permitted.find(tool => tool.name === call.name && context.permissions.has(tool.permission));
          if (!tool) return { status: 'denied', text: 'A ferramenta solicitada não está autorizada.' };
          if (!tool.validate(call.arguments)) return { status: 'denied', text: 'Argumentos da ferramenta inválidos.' };
          const previous = executed.get(call.id);
          const argumentsKey = JSON.stringify(call.arguments);
          if (previous && (previous.name !== call.name || previous.arguments !== argumentsKey)) return { status: 'denied', text: 'Identificador de operação inválido.' };
          const result = previous?.result ?? await tool.execute(call.arguments, context, signal);
          executed.set(call.id, { name: call.name, arguments: argumentsKey, result });
          messages.push({ role: 'tool', content: result.slice(0, 24000), toolCallId: call.id });
        }
      }
      return { status: 'limit', text: 'Limite de etapas atingido.' };
    } catch { return signal.aborted ? { status: 'cancelled', text: 'Tarefa cancelada.' } : { status: 'failed', text: 'Não foi possível concluir a tarefa.' }; }
  }
}
