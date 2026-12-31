# `sophia` · Chat, pastas e conhecimento

O chat e o conhecimento persistente têm tabelas no Supabase. A posse de chat, pasta e memória pessoal já faz parte do modelo.

## Caminho na aplicação

1. **Desktop.** [SophiaWorkspace](../../../edict-desktop-app/src/components/sophia/SophiaWorkspace.tsx) e as telas de memórias, treinamentos e instruções chamam a ponte Electron. Os endpoints `/v1/sophia` ficam na [API](../../../edict-backend/src/app.ts). O cliente acompanha mensagens, propostas e retornos do processamento.
2. **API.** [Conversations](../../../edict-backend/src/conversations.ts) guarda e lê conversas e mensagens, [Workspace](../../../edict-backend/src/workspace.ts) administra pastas e memórias, e [Instructions](../../../edict-backend/src/instructions.ts) e [Trainings](../../../edict-backend/src/trainings.ts) mantêm conhecimento. As funções SQL e as policies conferem a identidade; as operações pessoais usam o vínculo de dono. Arquivos de referência passam por [Documentos](documents.md).
3. **Worker.** A API enfileira pedidos no Redis, e o [worker](../../../edict-backend/src/worker.ts) executa a Sophia, o uso de modelos, os agentes, o processamento de anexos e a manutenção. O registro confirmado chega ao Supabase. Excluir conversa ou pasta usa a operação própria do dono e remove dados transitórios dependentes.

## Banco

[Descrição do schema](../../database/supabase/sophia/readme.md) · [Tabelas e índices](../../database/supabase/sophia/01_sophia_tables.sql) · [Views](../../database/supabase/sophia/02_sophia_views.sql) · [Funções](../../database/supabase/sophia/03_sophia_functions.sql) · [Triggers](../../database/supabase/sophia/04_sophia_triggers.sql) · [RLS](../../database/supabase/sophia/05_sophia_rls.sql) · [Grants](../../database/supabase/sophia/06_sophia_grants.sql) · [Referências](../../database/supabase/sophia/07_sophia_reference_data.sql)

**Views.** `folders_overview`, `memories_overview`, `trainings_overview`.

**Funções.** `log_movement`, `get_run_result`, `fail_run`, `has_pending`, `require_running`, `claim_request_slot`, `cancel_run`, `register_run`, `prepare_run`, `finish_run`, `save_run_summary`, `guard_workspace_link`, `save_workspace`, `delete_conversations`, `delete_folder`, `save_memory`, `set_memory_state`, `register_document_run`, `register_processing_run`, `create_training`, `remove_training`, `finish_knowledge_run`, `edit_training`, `save_knowledge_context`, `mark_model_started`, `claim_retry`, `sweep_expired_runs`.

### `folders`

Pastas do espaço pessoal de conversa, com nome e organização.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `owner_id` | `uuid` | [`users.users`](users.md) · `id` |
| `name` | `varchar(60)` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `conversations`

Metadados da conversa pessoal, titular, pasta, título e resumos.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `owner_id` | `uuid` | [`users.users`](users.md) · `id` |
| `title` | `varchar(120)` | — |
| `folder_id` | `uuid` | `sophia.folders` · `id` |
| `summary` | `text` | — |
| `summarized_through_turn` | `integer` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `messages`

Mensagens e conteúdo estruturado da conversa, com posição e vínculos de execução.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `conversation_id` | `uuid` | `sophia.conversations` · `id` |
| `request_id` | `uuid` | — |
| `turn_index` | `integer` | — |
| `role` | `text` | — |
| `content` | `text` | — |
| `response` | `jsonb` | — |
| `run_until` | `timestamptz` | — |
| `run_attempt` | `uuid` | — |
| `run_started_at` | `timestamptz` | — |
| `model_started_at` | `timestamptz` | — |
| `retried_at` | `timestamptz` | — |
| `background_processing` | `boolean` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `memories`

Memórias pessoais e do escritório, com alcance e origem.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `owner_id` | `uuid` | [`users.users`](users.md) · `id` |
| `scope` | `text` | — |
| `content` | `text` | — |
| `source_conversation_id` | `uuid` | `sophia.conversations` · `id` |
| `confirmed_at` | `timestamptz` | — |
| `confirmed_by` | `uuid` | [`users.users`](users.md) · `id` |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `trainings`

Procedimentos de capacitação, autoria e contexto.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `owner_id` | `uuid` | [`users.users`](users.md) · `id` |
| `understanding` | `text` | — |
| `published_at` | `timestamptz` | — |
| `source_conversation_id` | `uuid` | `sophia.conversations` · `id` |
| `context` | `text` | — |
| `context_hash` | `char(64)` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `instructions`

Instruções de trabalho para agentes, texto e contexto.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `notes` | `text` | — |
| `context` | `text` | — |
| `context_hash` | `char(64)` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `pleading_requests`

Vínculo do pedido de peça à conversa e à geração, com controle de notificação.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `conversation_id` | `uuid` | `sophia.conversations` · `id` |
| `request_id` | `uuid` | — |
| `generation_id` | `uuid` | [`pleadings.generations`](pleadings.md) · `id` |
| `notified_at` | `timestamptz` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

## FKs entre schemas

**Referências deste schema**

- `sophia.folders` (`owner_id`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`
- `sophia.folders` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.folders` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.folders` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.conversations` (`owner_id`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`
- `sophia.conversations` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.conversations` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.conversations` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.messages` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.messages` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.messages` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.memories` (`owner_id`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`
- `sophia.memories` (`confirmed_by`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`
- `sophia.memories` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.memories` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.memories` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.trainings` (`owner_id`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`
- `sophia.trainings` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.trainings` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.trainings` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.instructions` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.instructions` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.instructions` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.pleading_requests` (`generation_id`) → [`pleadings.generations`](pleadings.md) (`id`) · `ON DELETE CASCADE`
- `sophia.pleading_requests` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.pleading_requests` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `sophia.pleading_requests` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`

**Referências a este schema**

- [`documents.documents`](documents.md) (`conversation_id`) → `sophia.conversations` (`id`) · `ON DELETE RESTRICT`
- [`documents.message_documents`](documents.md) (`message_id`) → `sophia.messages` (`id`) · `ON DELETE SET NULL`
- [`documents.knowledge_documents`](documents.md) (`training_id`) → `sophia.trainings` (`id`) · `ON DELETE RESTRICT`
- [`documents.knowledge_documents`](documents.md) (`instruction_id`) → `sophia.instructions` (`id`) · `ON DELETE RESTRICT`
- [`pleadings.generation_instructions`](pleadings.md) (`instruction_id`) → `sophia.instructions` (`id`) · `ON DELETE SET NULL`
- [`traces.runs`](traces.md) (`conversation_id`) → `sophia.conversations` (`id`) · `ON DELETE CASCADE`

## Pontos de revisão

O futuro recorte de `knowledge.manage` incide sobre gestão do conhecimento compartilhado. As memórias e conversas pessoais continuam ligadas ao titular. A operação `delete` ainda existe no contrato geral de registros da Sophia; revisar a proposta e a confirmação quando o plano de permissões for implementado.
