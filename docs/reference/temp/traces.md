# `traces` · Rastro técnico das execuções da Sophia

Rastros pseudonimizados da Sophia, com ciclo de vida vinculado à conversa.

## Caminho na aplicação

1. **Origem.** Fluxos, agentes e chamadas de modelo produzem etapas. [Traces](../../../edict-backend/src/traces.ts) acumula e grava as etapas e a execução pelo backend. A falha de gravação segue [failures](failures.md).
2. **Banco e worker.** `runs` identifica o pedido e seu estado; `steps` guarda os passos e suas métricas. O worker aplica a retenção. A exclusão da conversa alcança o rastro vinculado.
3. **Interface.** O chat recebe feedback e resultados pelo contrato da Sophia. Este schema é uma trilha de diagnóstico do backend e não tem página própria no desktop.

## Banco

[Descrição do schema](../../database/supabase/traces/readme.md) · [Tabelas e índices](../../database/supabase/traces/01_traces_tables.sql) · [Views](../../database/supabase/traces/02_traces_views.sql) · [Funções](../../database/supabase/traces/03_traces_functions.sql) · [Triggers](../../database/supabase/traces/04_traces_triggers.sql) · [RLS](../../database/supabase/traces/05_traces_rls.sql) · [Grants](../../database/supabase/traces/06_traces_grants.sql) · [Referências](../../database/supabase/traces/07_traces_reference_data.sql)

**Funções.** `reject_mutation`, `purge_expired`.

### `runs`

Execução do pedido, correlação, resultado, ator e conversa.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `request_id` | `uuid` | — |
| `conversation_id` | `uuid` | [`sophia.conversations`](sophia.md) · `id` |
| `actor_id` | `uuid` | [`users.users`](users.md) · `id` |
| `provider` | `text` | — |
| `started_at` | `timestamptz` | — |
| `finished_at` | `timestamptz` | — |
| `outcome` | `text` | — |
| `error_code` | `text` | — |
| `question` | `text` | — |
| `answer` | `text` | — |

### `steps`

Etapas do pedido, ordem, natureza da operação, duração e dados técnicos.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `run_id` | `uuid` | `traces.runs` · `id` |
| `parent_id` | `uuid` | `traces.steps` · `id` |
| `sequence` | `integer` | — |
| `kind` | `text` | — |
| `name` | `text` | — |
| `model` | `text` | — |
| `input_tokens` | `integer` | — |
| `output_tokens` | `integer` | — |
| `started_at` | `timestamptz` | — |
| `duration_ms` | `integer` | — |
| `outcome` | `text` | — |
| `error_code` | `text` | — |
| `input` | `text` | — |
| `output` | `text` | — |

## FKs entre schemas

**Referências deste schema**

- `traces.runs` (`conversation_id`) → [`sophia.conversations`](sophia.md) (`id`) · `ON DELETE CASCADE`
- `traces.runs` (`actor_id`) → [`users.users`](users.md) (`id`) · `ON DELETE CASCADE`

## Pontos de revisão

Distinguir o diagnóstico persistido deste schema, o feedback mostrado no chat e a trilha de movimentações em `audit`. Cada caminho retém dados e oferece acessos diferentes.
