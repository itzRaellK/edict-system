# `agents` · Catálogo de agentes e ferramentas

Este é um catálogo técnico derivado do código, com fichas e seus recursos declarados.

## Caminho na aplicação

1. **Origem.** [Catálogo TypeScript](../../../edict-backend/src/agents/catalog.ts) declara agentes, ferramentas e o que leem, escrevem ou executam. [Catalog sync](../../../edict-backend/src/agents/catalog-sync.ts) serializa essas fichas para `agents.sync_catalog()`.
2. **Worker e banco.** O [worker](../../../edict-backend/src/worker.ts) sincroniza as fichas ao iniciar e executa o runtime da Sophia. O SQL mantém as relações e inativa entradas removidas do código.
3. **Interface.** As fichas dão suporte ao trabalho que aparece no chat. O desktop recebe as capacidades pelo fluxo da Sophia, enquanto as definições de execução vêm do código. Não há página própria de edição das fichas.

## Banco

[Descrição do schema](../../database/supabase/agents/readme.md) · [Tabelas e índices](../../database/supabase/agents/01_agents_tables.sql) · [Views](../../database/supabase/agents/02_agents_views.sql) · [Funções](../../database/supabase/agents/03_agents_functions.sql) · [Triggers](../../database/supabase/agents/04_agents_triggers.sql) · [RLS](../../database/supabase/agents/05_agents_rls.sql) · [Grants](../../database/supabase/agents/06_agents_grants.sql) · [Referências](../../database/supabase/agents/07_agents_reference_data.sql)

**Views.** `agents_overview`, `access_overview`.

**Funções.** `sync_catalog`.

### `agents`

Fichas dos agentes, objetivo, limites, modelos e tipos de conhecimento que consultam.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `code` | `varchar(80)` | — |
| `name` | `varchar(120)` | — |
| `area` | `text` | — |
| `purpose` | `text` | — |
| `used_when` | `text` | — |
| `limits` | `text` | — |
| `delivers` | `text` | — |
| `coordinator` | `boolean` | — |
| `called_by` | `text[]` | — |
| `model_tiers` | `text[]` | — |
| `reads_personal_memory` | `boolean` | — |
| `reads_office_memory` | `boolean` | — |
| `reads_trainings` | `boolean` | — |
| `reads_instructions` | `boolean` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `tools`

Fichas de ferramentas e efeito declarado.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `code` | `varchar(80)` | — |
| `purpose` | `text` | — |
| `effect` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `agent_tools`

Ferramentas e etapas declaradas na ficha de cada agente.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `agent_id` | `uuid` | `agents.agents` · `id` |
| `tool_id` | `uuid` | `agents.tools` · `id` |
| `chosen_by_agent` | `boolean` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `tool_resources`

Recursos acessados por cada ferramenta e tipo de acesso declarado.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `tool_id` | `uuid` | `agents.tools` · `id` |
| `resource` | `varchar(130)` | — |
| `access` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

## FKs entre schemas

**Referências deste schema**

- `agents.agents` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `agents.agents` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `agents.agents` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `agents.tools` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `agents.tools` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `agents.tools` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `agents.agent_tools` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `agents.agent_tools` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `agents.agent_tools` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `agents.tool_resources` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `agents.tool_resources` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `agents.tool_resources` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`

**Referências a este schema**

- [`ai.usage`](ai.md) (`agent_id`) → `agents.agents` (`id`) · `ON DELETE RESTRICT`

## Pontos de revisão

A sincronização fornece precedente para copiar um catálogo controlado pelo código. A declaração de que uma ferramenta usa um recurso descreve sua ficha. A autorização do ator continua nas views, funções e caminhos de execução do recurso.
