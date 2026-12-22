# Schema `notifications`

**Estado: aplicado e conferido no Supabase em 22/12/2026**, com autorização do usuário. É o sino de Notificações do desktop: avisos da própria aplicação, escritos por código, sem IA (decisão do usuário em 22/12/2026). Faz parte das [peças pela Sophia](../../../plans/pecas-pela-sophia.md).

## Tabela `notifications.notifications`

| Coluna | Regra |
| --- | --- |
| `id` | uuid |
| `user_id` | Para quem é (FK `users.users`, `ON DELETE CASCADE`) |
| `kind` | `pleading_ready`, `pleading_failed` (catálogo em `edict-backend/src/notifications.ts`) |
| `title`, `body` | Texto montado por código |
| `link` | Rota do app aberta pelo aviso, por exemplo `#/pecas/previdenciario/<id>` |
| `read_at` | Nulo enquanto não lido |
| Universais | `status`, `created_*`, `updated_*`, `inactivated_*`; audit por `audit.log_change()` |

## Leitura e escrita

- `notifications.my_notifications`: os avisos de quem está na sessão, do mais recente.
- `notifications.unread_count()`: contagem dos não lidos (RPC).
- Marcar como lido: escrita direta em `read_at`, só nos próprios avisos (RLS e grant por coluna).
- O backend grava os avisos (`INSERT` por coluna). Quando uma peça termina ou falha, avisa quem pediu e o responsável pela peça, uma vez cada.
- O schema está em `pgrst.db_schemas` do papel `authenticator`.

## Ordem de instalação

Depois de `users` e `audit`, nas categorias 01 a 07.
