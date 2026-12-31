# `context` · Demandas, movimentações e linha do tempo

O espelho contém o contexto estruturado de leads e clientes. O contexto documental dos arquivos está em `documents`.

## Caminho na aplicação

1. **Desktop.** O [painel de contexto](../../../edict-desktop-app/src/components/context/ContextPanel.tsx) usa projeções, opções e linha do tempo via Electron e Supabase. O componente atende o recorte de lead/cliente, e Conversas tem [painel próprio](../../../edict-desktop-app/src/components/messaging/ConversationContext.tsx) que reaproveita a apresentação de eventos.
2. **Banco.** Demandas são assuntos; interações são movimentações. Tabelas de ligação associam interações e documentos às demandas. As views montam o contexto e opcionais de formulário. `interactions.unit_id` referencia o catálogo `users.units`.
3. **Backend e Sophia.** [Context read](../../../edict-backend/src/context-read.ts) e [context records](../../../edict-backend/src/context-records.ts) são pontos de leitura e escrita em sessão para ferramentas. [Messaging context](../../../edict-backend/src/messaging-context.ts) usa os cadastros e relações da conversa para obter seu contexto. A execução da Sophia passa pelo worker.

## Banco

[Descrição do schema](../../database/supabase/context/readme.md) · [Tabelas e índices](../../database/supabase/context/01_context_tables.sql) · [Views](../../database/supabase/context/02_context_views.sql) · [Funções](../../database/supabase/context/03_context_functions.sql) · [Triggers](../../database/supabase/context/04_context_triggers.sql) · [RLS](../../database/supabase/context/05_context_rls.sql) · [Grants](../../database/supabase/context/06_context_grants.sql) · [Referências](../../database/supabase/context/07_context_reference_data.sql)

**Views.** `interaction_kinds_overview`, `demands_overview`, `demand_edit_details`, `interactions_overview`, `interaction_edit_details`, `demand_documents_overview`, `options`, `timeline`.

**Funções.** `person_document`, `check_person`.

### `interaction_kinds`

Tipos de movimentação, com nome e ordem.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(80)` | — |
| `sort_order` | `integer` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `demands`

Assuntos de um lead ou cliente, identificados pelo tipo de ação e pelo vínculo opcional a processo.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `client_id` | `uuid` | [`customers.clients`](customers.md) · `id` |
| `lead_id` | `uuid` | [`customers.leads`](customers.md) · `id` |
| `matter_type_id` | `uuid` | [`matters.matter_types`](matters.md) · `id` |
| `case_id` | `uuid` | [`matters.cases`](matters.md) · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `interactions`

Atendimento, visita, ligação ou outra movimentação de um cadastro, com unidade, data e conteúdo.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `client_id` | `uuid` | [`customers.clients`](customers.md) · `id` |
| `lead_id` | `uuid` | [`customers.leads`](customers.md) · `id` |
| `kind_id` | `uuid` | `context.interaction_kinds` · `id` |
| `occurred_at` | `timestamptz` | — |
| `unit_id` | `uuid` | [`users.units`](users.md) · `id` |
| `report` | `varchar(20000)` | — |
| `pending` | `varchar(5000)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `interaction_demands`

Associação de movimentações às demandas que tratam.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `interaction_id` | `uuid` | `context.interactions` · `id` |
| `demand_id` | `uuid` | `context.demands` · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `demand_documents`

Associação de arquivos a demandas.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `demand_id` | `uuid` | `context.demands` · `id` |
| `document_id` | `uuid` | [`documents.documents`](documents.md) · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

## FKs entre schemas

**Referências deste schema**

- `context.demands` (`client_id`) → [`customers.clients`](customers.md) (`id`) · `ON DELETE RESTRICT`
- `context.demands` (`lead_id`) → [`customers.leads`](customers.md) (`id`) · `ON DELETE RESTRICT`
- `context.demands` (`matter_type_id`) → [`matters.matter_types`](matters.md) (`id`) · `ON DELETE RESTRICT`
- `context.demands` (`case_id`) → [`matters.cases`](matters.md) (`id`) · `ON DELETE SET NULL`
- `context.interactions` (`client_id`) → [`customers.clients`](customers.md) (`id`) · `ON DELETE RESTRICT`
- `context.interactions` (`lead_id`) → [`customers.leads`](customers.md) (`id`) · `ON DELETE RESTRICT`
- `context.interactions` (`unit_id`) → [`users.units`](users.md) (`id`) · `ON DELETE RESTRICT`
- `context.demand_documents` (`document_id`) → [`documents.documents`](documents.md) (`id`) · `ON DELETE CASCADE`

## Pontos de revisão

As projeções juntam Comercial, Clientes, Processos, Documentos e Unidades. Ao definir acesso ao lead, conferir também a linha do tempo e as opções de contexto que podem ser abertas por outro caminho.
