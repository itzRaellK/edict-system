# `notifications` · Avisos pessoais no sino

O SQL contém notificações por destinatário e projeção da própria sessão.

## Caminho na aplicação

1. **Origem.** [Notifications](../../../edict-backend/src/notifications.ts) emite avisos de eventos como resultado do fluxo de peça. O worker usa esse serviço ao executar fluxos assíncronos.
2. **Banco.** `my_notifications` projeta avisos da pessoa da sessão; as funções e grants limitam o acesso e as ações do destinatário.
3. **Desktop.** [useNotifications](../../../edict-desktop-app/src/components/notifications/useNotifications.ts) atualiza o sino e [NotificationList](../../../edict-desktop-app/src/components/notifications/NotificationList.tsx) consome a lista via IPC e Supabase.

## Banco

[Descrição do schema](../../database/supabase/notifications/readme.md) · [Tabelas e índices](../../database/supabase/notifications/01_notifications_tables.sql) · [Views](../../database/supabase/notifications/02_notifications_views.sql) · [Funções](../../database/supabase/notifications/03_notifications_functions.sql) · [Triggers](../../database/supabase/notifications/04_notifications_triggers.sql) · [RLS](../../database/supabase/notifications/05_notifications_rls.sql) · [Grants](../../database/supabase/notifications/06_notifications_grants.sql) · [Referências](../../database/supabase/notifications/07_notifications_reference_data.sql)

**Views.** `my_notifications`.

**Funções.** `unread_count`.

### `notifications`

Aviso com destinatário, tipo, conteúdo, destino e data de leitura.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `user_id` | `uuid` | [`users.users`](users.md) · `id` |
| `kind` | `text` | — |
| `title` | `varchar(160)` | — |
| `subject` | `varchar(200)` | — |
| `detail` | `varchar(300)` | — |
| `note` | `varchar(300)` | — |
| `link` | `varchar(200)` | — |
| `read_at` | `timestamptz` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

## FKs entre schemas

**Referências deste schema**

- `notifications.notifications` (`user_id`) → [`users.users`](users.md) (`id`) · `ON DELETE CASCADE`
- `notifications.notifications` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `notifications.notifications` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `notifications.notifications` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`

## Pontos de revisão

A leitura da notificação é pessoal. O destino aberto pelo aviso passa pela autorização e pela existência do registro no fluxo de origem.
