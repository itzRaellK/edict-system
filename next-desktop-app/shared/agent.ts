export interface AgentMessage { role: 'user' | 'assistant' | 'tool'; content: string; toolCallId?: string; toolCalls?: ToolCall[] }
export interface AgentContext { actorId: string; permissions: ReadonlySet<string> }
export interface ToolCall { id: string; name: string; arguments: unknown }
export type ProviderTurn = { type: 'answer'; text: string } | { type: 'tools'; calls: ToolCall[]; text?: string };
export interface AgentProvider { id: string; turn(messages: readonly AgentMessage[], options: { signal: AbortSignal; tools: readonly { name: string; description: string; inputSchema: Record<string, unknown> }[] }): Promise<ProviderTurn> }
export interface AgentTool { name: string; description: string; inputSchema: Record<string, unknown>; permission: string; validate(args: unknown): boolean; execute(args: unknown, context: AgentContext, signal: AbortSignal): Promise<string> }
export type AgentResult = { status: 'completed'; text: string } | { status: 'unconfigured' | 'cancelled' | 'denied' | 'limit' | 'failed'; text: string };
