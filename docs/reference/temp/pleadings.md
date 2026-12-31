# `pleadings` · Peças, gerações, Word e rascunhos

O espelho contém os tipos e bases, as peças, suas gerações e o controle de edição.

## Caminho na aplicação

1. **Desktop.** [PleadingsPage](../../../edict-desktop-app/src/components/pleadings/PleadingsPage.tsx) tem as abas Previdenciário, Consumidor e Trabalhista. O código passa o nome de área para as consultas. Listagem, criação, geração, edição e conclusão usam `/v1/pleadings` via ponte Electron. [PleadingEditor](../../../edict-desktop-app/src/components/pleadings/PleadingEditor.tsx) exibe o editor.
2. **API.** [Pleadings](../../../edict-backend/src/pleadings/service.ts) consulta `pleadings_overview` em conjunto com processos, resolve a tarefa quando aplicável e usa [PleadingEditing](../../../edict-backend/src/pleadings/editing.ts) para a sessão do documento. O container ONLYOFFICE abre o Word através do contrato do editor. A API autoriza os pedidos; o editor usa os callbacks e chaves do fluxo.
3. **Worker.** O Redis recebe o job de geração; [Worker](../../../edict-backend/src/worker.ts) e [Generation](../../../edict-backend/src/pleadings/generation.ts) usam o DOCX base, as instruções e as fontes ligadas ao processo. O Supabase guarda os vínculos e estados. O material em edição usa armazenamento de arquivos e volumes; o worker purga rascunhos expirados.

## Banco

[Descrição do schema](../../database/supabase/pleadings/readme.md) · [Tabelas e índices](../../database/supabase/pleadings/01_pleadings_tables.sql) · [Views](../../database/supabase/pleadings/02_pleadings_views.sql) · [Funções](../../database/supabase/pleadings/03_pleadings_functions.sql) · [Triggers](../../database/supabase/pleadings/04_pleadings_triggers.sql) · [RLS](../../database/supabase/pleadings/05_pleadings_rls.sql) · [Grants](../../database/supabase/pleadings/06_pleadings_grants.sql) · [Referências](../../database/supabase/pleadings/07_pleadings_reference_data.sql)

**Views.** `pleading_types_overview`, `signatures_overview`, `pleadings_overview`, `pending_items_overview`, `local_draft_files`, `pleading_signatures`.

**Funções.** `check_pending_item`.

### `pleading_types`

Catálogo de nomes dos tipos de peça.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(120)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `pleading_bases`

Referência ao arquivo DOCX base de um tipo de peça.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `pleading_type_id` | `uuid` | `pleadings.pleading_types` · `id` |
| `number` | `integer` | — |
| `storage_key` | `text` | — |
| `file_id` | `text` | — |
| `sha256` | `char(64)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `signatures`

Posições de assinatura configuradas para o tipo, com responsável, usuário ou nome explícito.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `pleading_type_id` | `uuid` | `pleadings.pleading_types` · `id` |
| `line` | `smallint` | — |
| `position` | `smallint` | — |
| `user_id` | `uuid` | [`users.users`](users.md) · `id` |
| `name` | `varchar(120)` | — |
| `oab` | `varchar(9)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `pleadings`

Peça de um processo, com tipo, responsável, instruções e referência ao documento concluído.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `case_id` | `uuid` | [`matters.cases`](matters.md) · `id` |
| `pleading_type_id` | `uuid` | `pleadings.pleading_types` · `id` |
| `responsible_user_id` | `uuid` | [`users.users`](users.md) · `id` |
| `instructions` | `text` | — |
| `concluded_at` | `timestamptz` | — |
| `concluded_by` | `uuid` | [`users.users`](users.md) · `id` |
| `document_id` | `uuid` | [`documents.documents`](documents.md) · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `generations`

Execuções de geração ou correção de uma peça, estado, origem e dados de erro.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `pleading_id` | `uuid` | `pleadings.pleadings` · `id`<br>`pleadings.drafts` · `pleading_id` (FK composta) |
| `kind` | `text` | — |
| `pleading_base_id` | `uuid` | `pleadings.pleading_bases` · `id` |
| `base_draft_id` | `uuid` | `pleadings.drafts` · `id` (FK composta) |
| `state` | `text` | — |
| `run_until` | `timestamptz` | — |
| `finished_at` | `timestamptz` | — |
| `error_code` | `varchar(64)` | — |
| `instructions` | `text` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `generation_instructions`

Instruções de Sophia utilizadas numa geração.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `generation_id` | `uuid` | `pleadings.generations` · `id` |
| `position` | `smallint` | — |
| `instruction_id` | `uuid` | [`sophia.instructions`](sophia.md) · `id` |
| `title` | `varchar(120)` | — |
| `content` | `text` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `generation_precedents`

Precedentes jurídicos usados numa geração.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `generation_id` | `uuid` | `pleadings.generations` · `id` |
| `precedent_id` | `uuid` | [`judiciary.precedents`](judiciary.md) · `id` |
| `cited` | `boolean` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `drafts`

Rascunho de uma peça, numeração, origem e localização do arquivo de trabalho.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `pleading_id` | `uuid` | `pleadings.pleadings` · `id` |
| `number` | `integer` | — |
| `origin` | `text` | — |
| `generation_id` | `uuid` | `pleadings.generations` · `id` |
| `storage_key` | `text` | — |
| `file_id` | `text` | — |
| `sha256` | `char(64)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `generation_sources`

Fontes documentais que sustentam a geração.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `generation_id` | `uuid` | `pleadings.generations` · `id` |
| `region` | `text` | — |
| `block` | `integer` | — |
| `document_id` | `uuid` | [`documents.documents`](documents.md) · `id` |
| `page` | `integer` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `pending_items`

Pendências de conferência ou resolução da peça.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `pleading_id` | `uuid` | `pleadings.pleadings` · `id` |
| `generation_id` | `uuid` | `pleadings.generations` · `id` |
| `origin` | `text` | — |
| `description` | `text` | — |
| `resolved_at` | `timestamptz` | — |
| `resolved_by` | `uuid` | [`users.users`](users.md) · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

## FKs entre schemas

**Referências deste schema**

- `pleadings.signatures` (`user_id`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`
- `pleadings.pleadings` (`case_id`) → [`matters.cases`](matters.md) (`id`) · `ON DELETE RESTRICT`
- `pleadings.pleadings` (`responsible_user_id`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`
- `pleadings.pleadings` (`concluded_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `pleadings.pleadings` (`document_id`) → [`documents.documents`](documents.md) (`id`) · `ON DELETE SET NULL`
- `pleadings.generation_instructions` (`instruction_id`) → [`sophia.instructions`](sophia.md) (`id`) · `ON DELETE SET NULL`
- `pleadings.generation_precedents` (`precedent_id`) → [`judiciary.precedents`](judiciary.md) (`id`) · `ON DELETE RESTRICT`
- `pleadings.generation_sources` (`document_id`) → [`documents.documents`](documents.md) (`id`) · `ON DELETE SET NULL`
- `pleadings.pending_items` (`resolved_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`

**Referências a este schema**

- [`sophia.pleading_requests`](sophia.md) (`generation_id`) → `pleadings.generations` (`id`) · `ON DELETE CASCADE`
- [`tasks.task_types`](tasks.md) (`pleading_type_id`) → `pleadings.pleading_types` (`id`) · `ON DELETE RESTRICT`
- [`tasks.tasks`](tasks.md) (`pleading_id`) → `pleadings.pleadings` (`id`) · `ON DELETE SET NULL`

## Pontos de revisão

A consulta `pleadings_overview` é compartilhada com [ferramentas da Sophia](../../../edict-backend/src/pleading-records.ts). O plano distingue trabalhar pela página Peças de pedir uma peça ou criar sua tarefa. Qualquer filtro por área precisa preservar esses caminhos conforme a regra definida.
