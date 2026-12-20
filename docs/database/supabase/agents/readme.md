# Schema `agents`

**Estado: aplicado e conferido no Supabase em 20/12/2026**, a pedido do usuário. SQLs nas sete categorias desta pasta.

## Objetivo

Guardar a ficha de cada agente do Edict: o que faz, quando entra, seus limites, o que entrega, quais ferramentas usa e o que acessa no banco. Responde perguntas como “o que o Agente de Criação de Peças acessa?” e “quais agentes são afetados se a tabela de processos mudar?”.

## Decisões confirmadas

- Todos são agentes, com nome próprio. A Sophia é a coordenadora.
- “Organização” passou a se chamar **Agente de Conhecimento Organizacional** (`organizational_knowledge`).
- A tabela não aparece na tela e ninguém edita à mão. Ela muda quando um agente muda.
- As instruções, as ferramentas e a lógica dos agentes ficam no código. As RPCs continuam nos schemas de origem.
- Memórias e treinamentos continuam em `sophia`. A ficha registra apenas quais o agente lê.

## Como se mantém atualizado

A ficha é escrita em `edict-backend/src/agents/catalog.ts`. Ao iniciar, o worker envia o catálogo para `agents.sync_catalog`, que grava só o que mudou e inativa o que saiu. Uma segunda execução com o mesmo catálogo não altera nada. Um teste recusa agente com ficha incompleta ou com ferramenta que não está na ficha.

## Tabelas

Todas têm os campos universais e auditoria por `audit.log_change()`.

| Tabela | Conteúdo |
| --- | --- |
| `agents.agents` | `code` (o mesmo nome em `traces.steps.name`), `name`, `area`, `purpose`, `used_when`, `limits`, `delivers`, `coordinator`, `called_by`, `model_tiers` e quais memórias e treinamentos lê |
| `agents.tools` | `code`, `purpose` e `effect` (`read` ou `write`) |
| `agents.agent_tools` | Ferramentas de cada agente. `chosen_by_agent` é verdadeiro quando o agente decide usá-la e falso quando é etapa fixa do fluxo dele |
| `agents.tool_resources` | O que cada ferramenta acessa: `resource` (`schema.objeto`) e `access` (`read`, `write` ou `execute`) |

## Consultas

- `agents.agents_overview`: a ficha completa de cada agente em uma linha.
- `agents.access_overview`: quem acessa o quê. Exemplo: `SELECT DISTINCT agent_name FROM agents.access_overview WHERE resource='matters.cases_overview'`.

## Acesso

Sem acesso para `authenticated`, `anon` ou `service_role`. O `edict_backend` lê as tabelas e executa `agents.sync_catalog`, sem escrita direta.

## Dependências e ordem

Depois de `users` (`users.users`, `set_record_metadata`, `current_actor_id`) e de `audit` (`log_change`). Ordem: 01, 02, 03, 04, 05, 06, 07.

## Ainda não definido

Uma tabela de prompts e documentos para enriquecer agentes existentes. O usuário vai definir o desenho. O agente avaliará quando usá-la e funcionará sem ela.
