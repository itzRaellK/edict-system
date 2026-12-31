# `documents` · Acervo, arquivos e catálogo de tipos

O espelho contém o acervo compartilhado, os vínculos e o catálogo atual de tipos de documento.

## Caminho na aplicação

1. **Desktop.** [Pasta do cliente](../../../edict-desktop-app/src/components/clients/ClientFolder.tsx) envia operações pela ponte de arquivos do Electron. [Tipos de documento](../../../edict-desktop-app/src/components/settings/DocumentTypesPage.tsx) lê views via Supabase; `documents.save_document_type` grava o tipo e suas configurações. A tela de Processos usa vínculos de documento com o processo.
2. **API.** [Client documents](../../../edict-backend/src/client-documents.ts) e [Client folders](../../../edict-backend/src/client-folders.ts) resolvem identidade, pastas, autorizações de sessão/ator e objetos no Backblaze. O Supabase guarda o cadastro, vínculos e referências. Arquivos e extrações têm armazenamento fora das colunas do cadastro.
3. **Sophia e worker.** [Archive](../../../edict-backend/src/document-processing/archive.ts) orquestra triagem, leitura, ficha, reaproveitamento e arquivamento. [Knowledge files](../../../edict-backend/src/knowledge-files.ts) liga arquivos a conhecimento compartilhado. API e worker usam volume de documentos para material transitório; leitura pode usar APIs externas e, quando configurado, OCR do Compose de tratamento. [Ambiente](ambiente.md)

## Banco

[Descrição do schema](../../database/supabase/documents/readme.md) · [Tabelas e índices](../../database/supabase/documents/01_documents_tables.sql) · [Views](../../database/supabase/documents/02_documents_views.sql) · [Funções](../../database/supabase/documents/03_documents_functions.sql) · [Triggers](../../database/supabase/documents/04_documents_triggers.sql) · [RLS](../../database/supabase/documents/05_documents_rls.sql) · [Grants](../../database/supabase/documents/06_documents_grants.sql) · [Referências](../../database/supabase/documents/07_documents_reference_data.sql)

**Views.** `document_overview`, `client_documents`, `case_references`, `client_folders`, `document_types_overview`, `document_type_history`, `document_catalog`.

**Funções.** `save_upload`, `claim_processing`, `finish_processing`, `detach_message`, `log_movement`, `save_chat_upload`, `delete_chat_materials`, `archive_chat_document`, `knowledge_in_use`, `claim_knowledge_cleanup`, `finish_knowledge_cleanup`, `client_document_row`, `client_actor`, `client_document_key`, `plan_client_document`, `plan_client_document_change`, `apply_client_document_change`, `save_client_document`, `client_document_file`, `delete_client_document`, `set_client_document_thumbnail`, `find_client_by_document`, `find_clients_by_name`, `check_case_document`, `check_folder`, `knowledge_hash`, `lock_knowledge_record`, `save_knowledge_upload`, `remove_knowledge_document`, `plain_name`, `valid_title_pattern`, `document_type_name_taken`, `document_type_marker_taken`, `check_document_type_name`, `check_document_type_marker`, `save_document_type`.

### `folders`

Pastas do Financeiro de um cliente, nomeadas ou vinculadas a um processo.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `client_id` | `uuid` | [`customers.clients`](customers.md) · `id` |
| `case_id` | `uuid` | [`matters.cases`](matters.md) · `id` |
| `name` | `varchar(80)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `documents`

Metadados e localização do objeto, extração, tipo, referência do titular, processamento e contexto.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `owner_id` | `uuid` | [`users.users`](users.md) · `id` |
| `area` | `text` | — |
| `scope` | `text` | — |
| `retention` | `text` | — |
| `conversation_id` | `uuid` | [`sophia.conversations`](sophia.md) · `id` |
| `name` | `varchar(255)` | — |
| `original_key` | `text` | — |
| `original_file_id` | `text` | — |
| `mime_type` | `varchar(100)` | — |
| `byte_size` | `bigint` | — |
| `sha256` | `char(64)` | — |
| `extracted_key` | `text` | — |
| `extraction` | `jsonb` | — |
| `processing_state` | `text` | — |
| `unit_count` | `integer` | — |
| `processed_units` | `integer` | — |
| `coverage` | `text` | — |
| `analysis` | `jsonb` | — |
| `processing_request_id` | `uuid` | — |
| `processing_until` | `timestamptz` | — |
| `error_code` | `varchar(64)` | — |
| `storage_purged_at` | `timestamptz` | — |
| `client_id` | `uuid` | [`customers.clients`](customers.md) · `id` |
| `category` | `text` | — |
| `case_id` | `uuid` | [`matters.cases`](matters.md) · `id` |
| `folder_id` | `uuid` | `documents.folders` · `id` |
| `title` | `varchar(160)` | — |
| `thumbnail_key` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `sections`

Trechos ou partes indexadas do documento, com seu texto, posição e dados de busca.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `document_id` | `uuid` | `documents.documents` · `id` |
| `ordinal` | `integer` | — |
| `unit_label` | `text` | — |
| `start_offset` | `integer` | — |
| `end_offset` | `integer` | — |
| `content` | `text` | — |
| `embedding` | `extensions.vector(1536)` | — |
| `embedding_model` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `message_documents`

Vínculo entre um documento e uma mensagem da Sophia.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `message_id` | `uuid` | [`sophia.messages`](sophia.md) · `id` |
| `document_id` | `uuid` | `documents.documents` · `id` |
| `position` | `integer` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `case_documents`

Vínculo de documentos a processos.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `case_id` | `uuid` | [`matters.cases`](matters.md) · `id` |
| `document_id` | `uuid` | `documents.documents` · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `knowledge_documents`

Vínculo de arquivos a conteúdos de conhecimento.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `document_id` | `uuid` | `documents.documents` · `id` |
| `training_id` | `uuid` | [`sophia.trainings`](sophia.md) · `id` |
| `instruction_id` | `uuid` | [`sophia.instructions`](sophia.md) · `id` |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `document_types`

Tipos de documento e pasta de destino.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(120)` | — |
| `description` | `varchar(3000)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `document_type_aliases`

Sinônimos usados para reconhecer um tipo de documento.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `type_id` | `uuid` | `documents.document_types` · `id` |
| `alias` | `varchar(120)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `document_type_markers`

Frases ou marcadores usados para reconhecer um tipo de documento.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `type_id` | `uuid` | `documents.document_types` · `id` |
| `phrase` | `varchar(200)` | — |
| `place` | `text` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `document_type_settings`

Ajustes por tipo de documento, inclusive exigências de conferência.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `type_id` | `uuid` | `documents.document_types` · `id` |
| `category` | `text` | — |
| `title_pattern` | `varchar(200)` | — |
| `review_back_side` | `boolean` | — |
| `review_valid_days` | `integer` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

## FKs entre schemas

**Referências deste schema**

- `documents.folders` (`client_id`) → [`customers.clients`](customers.md) (`id`) · `ON DELETE CASCADE`
- `documents.folders` (`case_id`) → [`matters.cases`](matters.md) (`id`) · `ON DELETE CASCADE`
- `documents.documents` (`owner_id`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`
- `documents.documents` (`conversation_id`) → [`sophia.conversations`](sophia.md) (`id`) · `ON DELETE RESTRICT`
- `documents.documents` (`client_id`) → [`customers.clients`](customers.md) (`id`) · `ON DELETE RESTRICT`
- `documents.documents` (`case_id`) → [`matters.cases`](matters.md) (`id`) · `ON DELETE RESTRICT`
- `documents.documents` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `documents.documents` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `documents.documents` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `documents.sections` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `documents.sections` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `documents.sections` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `documents.message_documents` (`message_id`) → [`sophia.messages`](sophia.md) (`id`) · `ON DELETE SET NULL`
- `documents.message_documents` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `documents.message_documents` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `documents.message_documents` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `documents.case_documents` (`case_id`) → [`matters.cases`](matters.md) (`id`) · `ON DELETE CASCADE`
- `documents.knowledge_documents` (`training_id`) → [`sophia.trainings`](sophia.md) (`id`) · `ON DELETE RESTRICT`
- `documents.knowledge_documents` (`instruction_id`) → [`sophia.instructions`](sophia.md) (`id`) · `ON DELETE RESTRICT`
- `documents.knowledge_documents` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `documents.knowledge_documents` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `documents.knowledge_documents` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`

**Referências a este schema**

- [`context.demand_documents`](context.md) (`document_id`) → `documents.documents` (`id`) · `ON DELETE CASCADE`
- [`pleadings.pleadings`](pleadings.md) (`document_id`) → `documents.documents` (`id`) · `ON DELETE SET NULL`
- [`pleadings.generation_sources`](pleadings.md) (`document_id`) → `documents.documents` (`id`) · `ON DELETE SET NULL`

## Pontos de revisão

A retirada futura da aba Tipos de documento está no plano como tarefa própria. O schema de hoje e seus consumidores ainda incluem a aba, as quatro tabelas do catálogo e a RPC. A revisão de acesso a Configurações deve considerá-los enquanto existirem.
