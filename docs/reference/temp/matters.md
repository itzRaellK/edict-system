# `matters` · Processos, áreas, tipos, fases e etapas

O espelho contém os processos de clientes e seus catálogos. Processos e Peças usam dados desse domínio.

## Caminho na aplicação

1. **Processos.** [CasesPage](../../../edict-desktop-app/src/components/cases/CasesPage.tsx) e a seção [Processos do cliente](../../../edict-desktop-app/src/components/clients/ClientCases.tsx) usam o contrato [cases](../../../edict-desktop-app/shared/cases.ts). A ponte do Electron consulta views e catálogos e grava alterações no Supabase com a sessão.
2. **Banco.** `cases` associa cliente a área, tipo, fase e etapa. FKs compostas mantêm coerência entre tipo e área e entre etapa e fase. As mudanças de fluxo escrevem o histórico; tarefas e peças usam o identificador do processo.
3. **API e worker.** [Case records](../../../edict-backend/src/case-records.ts) sustenta busca e cadastros da Sophia. [Pleadings](../../../edict-backend/src/pleadings/service.ts) usa os dados do processo na criação, edição e geração da peça. O worker usa esses dados durante a geração, com a identidade do pedido.

## Banco

[Descrição do schema](../../database/supabase/matters/readme.md) · [Tabelas e índices](../../database/supabase/matters/01_matters_tables.sql) · [Views](../../database/supabase/matters/02_matters_views.sql) · [Funções](../../database/supabase/matters/03_matters_functions.sql) · [Triggers](../../database/supabase/matters/04_matters_triggers.sql) · [RLS](../../database/supabase/matters/05_matters_rls.sql) · [Grants](../../database/supabase/matters/06_matters_grants.sql) · [Referências](../../database/supabase/matters/07_matters_reference_data.sql)

**Views.** `practice_areas_overview`, `matter_types_overview`, `client_cases`, `cases_overview`, `case_progress_overview`, `case_options`, `case_record_details`, `case_record_options`.

**Funções.** `check_matter_type`, `check_case`, `track_case`, `check_case_matter_type`.

### `practice_areas`

Ramos de atuação com nome e ordem.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(80)` | — |
| `sort_order` | `integer` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `matter_types`

Tipos de ação vinculados a uma área.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `practice_area_id` | `uuid` | `matters.practice_areas` · `id` |
| `name` | `varchar(160)` | — |
| `sort_order` | `integer` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `case_phases`

Fases gerais de um processo, incluindo se encerram o fluxo.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(80)` | — |
| `sort_order` | `integer` | — |
| `closes_case` | `boolean` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `case_steps`

Etapas de uma fase.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `phase_id` | `uuid` | `matters.case_phases` · `id` |
| `name` | `varchar(120)` | — |
| `sort_order` | `integer` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `cases`

Processo de cliente com classificação, identificadores, andamento e observações.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `client_id` | `uuid` | [`customers.clients`](customers.md) · `id` |
| `practice_area_id` | `uuid` | `matters.practice_areas` · `id`<br>`matters.matter_types` · `practice_area_id` (FK composta) |
| `matter_type_id` | `uuid` | `matters.matter_types` · `id` (FK composta) |
| `responsible_user_id` | `uuid` | [`users.users`](users.md) · `id` |
| `protocol_number` | `varchar(40)` | — |
| `lawsuit_number` | `varchar(20)` | — |
| `step_id` | `uuid` | `matters.case_steps` · `id` |
| `notes` | `varchar(3000)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `case_matter_types`

Tipos de ação secundários vinculados a um processo.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `case_id` | `uuid` | `matters.cases` · `id` |
| `matter_type_id` | `uuid` | `matters.matter_types` · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `case_progress`

Histórico de etapas do processo, com estado e autoria.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `case_id` | `uuid` | `matters.cases` · `id` |
| `step_id` | `uuid` | `matters.case_steps` · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

## FKs entre schemas

**Referências deste schema**

- `matters.cases` (`client_id`) → [`customers.clients`](customers.md) (`id`) · `ON DELETE CASCADE`
- `matters.cases` (`responsible_user_id`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`

**Referências a este schema**

- [`context.demands`](context.md) (`matter_type_id`) → `matters.matter_types` (`id`) · `ON DELETE RESTRICT`
- [`context.demands`](context.md) (`case_id`) → `matters.cases` (`id`) · `ON DELETE SET NULL`
- [`customers.leads`](customers.md) (`matter_type_id`) → `matters.matter_types` (`id`) · `ON DELETE RESTRICT`
- [`documents.folders`](documents.md) (`case_id`) → `matters.cases` (`id`) · `ON DELETE CASCADE`
- [`documents.documents`](documents.md) (`case_id`) → `matters.cases` (`id`) · `ON DELETE RESTRICT`
- [`documents.case_documents`](documents.md) (`case_id`) → `matters.cases` (`id`) · `ON DELETE CASCADE`
- [`judiciary.precedents`](judiciary.md) (`practice_area_id`) → `matters.practice_areas` (`id`) · `ON DELETE RESTRICT`
- [`pleadings.pleadings`](pleadings.md) (`case_id`) → `matters.cases` (`id`) · `ON DELETE RESTRICT`
- [`tasks.tasks`](tasks.md) (`case_id`) → `matters.cases` (`id`) · `ON DELETE CASCADE`

## Pontos de revisão

- `practice_areas.id` é a identidade da área, referenciada pelos tipos e processos. Os nomes visíveis e a configuração atual de abas de Peças são outro ponto de ligação. [Peças](pleadings.md)
- Clientes e Processos estão registrados no plano de permissões como livres para sessão ativa. Conferir os consumidores compartilhados antes de acrescentar um filtro de área a qualquer projeção de processo.
