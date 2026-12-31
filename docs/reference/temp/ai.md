# `ai` · Uso e custo de modelos

O catálogo de recursos de IA e os preços sustentam o registro imutável de cada chamada.

## Caminho na aplicação

1. **Backend.** [ModelRouter](../../../edict-backend/src/agents/model-router.ts) escolhe o modelo por fluxo e delega o registro a [AI usage](../../../edict-backend/src/ai-usage.ts). As configurações de preços e funcionalidades no código sustentam o catálogo e o custo calculado. API e worker podem disparar chamadas de modelo nos seus fluxos.
2. **Banco.** O registro guarda modelo, funcionalidade, quantidades, valores e referências técnicas. As projeções e funções de totais alimentam a listagem e os filtros.
3. **Desktop.** [Integrações → IA](../../../edict-desktop-app/src/components/integrations/ai/AiIntegration.tsx) consulta views e totais do Supabase pela ponte do Electron, com o contrato [AI](../../../edict-desktop-app/shared/ai.ts).

## Banco

[Descrição do schema](../../database/supabase/ai/readme.md) · [Tabelas e índices](../../database/supabase/ai/01_ai_tables.sql) · [Views](../../database/supabase/ai/02_ai_views.sql) · [Funções](../../database/supabase/ai/03_ai_functions.sql) · [Triggers](../../database/supabase/ai/04_ai_triggers.sql) · [RLS](../../database/supabase/ai/05_ai_rls.sql) · [Grants](../../database/supabase/ai/06_ai_grants.sql) · [Referências](../../database/supabase/ai/07_ai_reference_data.sql)

**Views.** `usage_overview`, `usage_filter_options`.

**Funções.** `reject_mutation`, `sync_features`, `sync_prices`, `record_usage`, `usage_totals`, `usage_counts`, `usage_breakdown`.

### `features`

Catálogo das funcionalidades que fazem chamadas de IA.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `code` | `varchar(60)` | — |
| `name` | `varchar(120)` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `prices`

Valores por provedor, modelo e modalidade, com vigência e moeda.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `provider` | `text` | — |
| `model` | `varchar(120)` | — |
| `input_price` | `numeric(18,6)` | — |
| `cached_input_price` | `numeric(18,6)` | — |
| `output_price` | `numeric(18,6)` | — |
| `currency` | `char(3)` | — |
| `valid_from` | `timestamptz` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `usage`

Uso faturável por chamada, incluindo quantidades, modelo, funcionalidade, custo e correlação.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `occurred_at` | `timestamptz` | — |
| `provider` | `text` | — |
| `model` | `varchar(120)` | — |
| `tier` | `text` | — |
| `kind` | `text` | — |
| `feature_id` | `uuid` | `ai.features` · `id` |
| `agent_id` | `uuid` | [`agents.agents`](agents.md) · `id` |
| `actor_id` | `uuid` | — |
| `request_id` | `varchar(36)` | — |
| `input_tokens` | `integer` | — |
| `cached_input_tokens` | `integer` | — |
| `output_tokens` | `integer` | — |
| `cost` | `numeric(18,6)` | — |
| `currency` | `char(3)` | — |

## FKs entre schemas

**Referências deste schema**

- `ai.features` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `ai.features` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `ai.features` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `ai.prices` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `ai.prices` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `ai.prices` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `ai.usage` (`agent_id`) → [`agents.agents`](agents.md) (`id`) · `ON DELETE RESTRICT`

## Pontos de revisão

O corte proposto de `integrations.manage` precisa abranger a aba de IA, inclusive opções e totais. `ai.usage` tem contrato imutável próprio e registra custos de execução.
