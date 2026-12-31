# `tasks` · Tarefas dos processos

Tipos, tarefas e acompanhantes estão versionados neste schema.

## Caminho na aplicação

1. **Desktop.** Clientes e Processos abrem o [TaskCreateModal](../../../edict-desktop-app/src/components/tasks/TaskCreateModal.tsx). [O contrato de tarefas](../../../edict-desktop-app/shared/tasks.ts) define as consultas e escritas que passam pela ponte do Electron ao Supabase. Tarefas são vinculadas a processos.
2. **Banco.** O processo, tipo de tarefa, responsável, situação e prazos ficam na tarefa. A tabela de acompanhantes guarda as associações. Metadados e auditoria são tratados pelos triggers.
3. **Backend.** A rota `/v1/pleadings/tasks/:id` chama [Pleadings](../../../edict-backend/src/pleadings/service.ts), que resolve a tarefa para iniciar o fluxo de peça no processo. Esse fluxo usa a API, o Redis e o worker de Peças.

## Banco

[Descrição do schema](../../database/supabase/tasks/readme.md) · [Tabelas e índices](../../database/supabase/tasks/01_tasks_tables.sql) · [Views](../../database/supabase/tasks/02_tasks_views.sql) · [Funções](../../database/supabase/tasks/03_tasks_functions.sql) · [Triggers](../../database/supabase/tasks/04_tasks_triggers.sql) · [RLS](../../database/supabase/tasks/05_tasks_rls.sql) · [Grants](../../database/supabase/tasks/06_tasks_grants.sql) · [Referências](../../database/supabase/tasks/07_tasks_reference_data.sql)

**Views.** `task_type_options`, `tasks_overview`.

**Funções.** `check_task`.

### `task_types`

Catálogo de tipos de tarefa, com ordem e vínculo opcional ao tipo de peça e à ação de peça.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(120)` | — |
| `sort_order` | `integer` | — |
| `pleading_type_id` | `uuid` | [`pleadings.pleading_types`](pleadings.md) · `id` |
| `pleading_action` | `text` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `tasks`

Tarefa de um processo, com tipo, descrição, peça vinculada, responsável, prazos e conclusão.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `case_id` | `uuid` | [`matters.cases`](matters.md) · `id` |
| `task_type_id` | `uuid` | `tasks.task_types` · `id` |
| `description` | `varchar(4000)` | — |
| `pleading_id` | `uuid` | [`pleadings.pleadings`](pleadings.md) · `id` |
| `responsible_user_id` | `uuid` | [`users.users`](users.md) · `id` |
| `starts_on` | `date` | — |
| `due_on` | `date` | — |
| `completed_at` | `timestamptz` | — |
| `completed_by` | `uuid` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `task_followers`

Pessoas que acompanham uma tarefa.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `task_id` | `uuid` | `tasks.tasks` · `id` |
| `user_id` | `uuid` | [`users.users`](users.md) · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

## FKs entre schemas

**Referências deste schema**

- `tasks.task_types` (`pleading_type_id`) → [`pleadings.pleading_types`](pleadings.md) (`id`) · `ON DELETE RESTRICT`
- `tasks.tasks` (`case_id`) → [`matters.cases`](matters.md) (`id`) · `ON DELETE CASCADE`
- `tasks.tasks` (`pleading_id`) → [`pleadings.pleadings`](pleadings.md) (`id`) · `ON DELETE SET NULL`
- `tasks.tasks` (`responsible_user_id`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`
- `tasks.task_followers` (`user_id`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`

## Pontos de revisão

A mesma tarefa pode ser ponto de partida em Clientes ou Processos e entrada do fluxo de Peças. Uma alteração de autorização ou identidade na tarefa precisa considerar os dois caminhos.
