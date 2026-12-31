# `runpod` · Pods e acompanhamento de consumo

Domínio de uso e gestão de RunPod, com credenciais em `integrations`.

## Caminho na aplicação

1. **Desktop.** [Integrações → RunPod](../../../edict-desktop-app/src/components/integrations/runpod/RunPodIntegration.tsx) lê views e totais e usa a API para operações no provedor. [Contrato RunPod](../../../edict-desktop-app/shared/runpod.ts)
2. **API.** As rotas `/v1/runpod` chegam a [RunPodControl](../../../edict-backend/src/integrations/runpod.ts). Configuração privada vem do Vault. A API consulta catálogo do provedor, cria pods ou muda seu estado, conforme o endpoint.
3. **Worker e banco.** As tabelas guardam o cadastro e programação dos pods, saldo e lançamentos. O worker executa atividades agendadas. O provedor local de modelos também usa o controle de pod no fluxo próprio do [ModelRouter](../../../edict-backend/src/agents/model-router.ts).

## Banco

[Descrição do schema](../../database/supabase/runpod/readme.md) · [Tabelas e índices](../../database/supabase/runpod/01_runpod_tables.sql) · [Views](../../database/supabase/runpod/02_runpod_views.sql) · [Funções](../../database/supabase/runpod/03_runpod_functions.sql) · [Triggers](../../database/supabase/runpod/04_runpod_triggers.sql) · [RLS](../../database/supabase/runpod/05_runpod_rls.sql) · [Grants](../../database/supabase/runpod/06_runpod_grants.sql) · [Referências](../../database/supabase/runpod/07_runpod_reference_data.sql)

**Views.** `pods_overview`, `balances_overview`, `charges_overview`.

**Funções.** `backend_pods`, `charge_totals`.

### `pods`

Identificação dos pods, integração e janelas de uso automático.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `integration_id` | `uuid` | [`integrations.integrations`](integrations.md) · `id` |
| `pod_id` | `varchar(40)` | — |
| `name` | `varchar(80)` | — |
| `automatic` | `boolean` | — |
| `start_time` | `time` | — |
| `stop_time` | `time` | — |
| `weekdays` | `smallint[]` | — |
| `idle_minutes` | `integer` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `balances`

Leituras de saldo com data e moeda.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `read_at` | `timestamptz` | — |
| `balance` | `numeric(18,6)` | — |
| `currency` | `char(3)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `charges`

Lançamentos de custo por pod e período, com valor e moeda.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `pod_id` | `uuid` | `runpod.pods` · `id` |
| `period_start` | `timestamptz` | — |
| `period_end` | `timestamptz` | — |
| `amount` | `numeric(18,6)` | — |
| `currency` | `char(3)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

## FKs entre schemas

**Referências deste schema**

- `runpod.pods` (`integration_id`) → [`integrations.integrations`](integrations.md) (`id`) · `ON DELETE RESTRICT`

## Pontos de revisão

A permissão proposta de Integrações cruza dois caminhos. Consultas do desktop chegam diretamente ao Supabase, enquanto ações no provedor passam pela API. Há também os usos técnicos do worker e do roteador de modelos.
