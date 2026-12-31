# `integrations` · Cadastro de integrações e Secrets

Este schema organiza os metadados de credenciais. Os valores vivem no Supabase Vault.

## Caminho na aplicação

1. **Desktop.** [Configurações → Secrets](../../../edict-desktop-app/src/components/settings/IntegrationsPage.tsx) usa a ponte para listar metadados e chamar as funções de gestão. [DesktopAuth](../../../edict-desktop-app/electron/auth.cts) executa as operações com a sessão Supabase. As views fornecem dados de gestão; o renderer recebe os campos definidos no contrato.
2. **Banco.** As funções `integrations.*secret*` fazem a gestão do Vault, dos metadados e dos vínculos. `integrations.secrets` identifica o segredo no Vault; o valor fica no serviço gerenciado.
3. **API e worker.** [VaultSecrets](../../../edict-backend/src/integrations/vault.ts) resolve credenciais sob demanda em conexão privada para modelos, armazenamento, editor, RunPod, Twilio e túnel. API e worker usam o papel restrito do Compose.

## Banco

[Descrição do schema](../../database/supabase/integrations/readme.md) · [Tabelas e índices](../../database/supabase/integrations/01_integrations_tables.sql) · [Views](../../database/supabase/integrations/02_integrations_views.sql) · [Funções](../../database/supabase/integrations/03_integrations_functions.sql) · [Triggers](../../database/supabase/integrations/04_integrations_triggers.sql) · [RLS](../../database/supabase/integrations/05_integrations_rls.sql) · [Grants](../../database/supabase/integrations/06_integrations_grants.sql) · [Referências](../../database/supabase/integrations/07_integrations_reference_data.sql)

**Views.** `secrets_overview`, `secret_filter_options`.

**Funções.** `log_secret_change`, `create_secret`, `update_secret`, `set_secret_status`, `delete_secret`, `create_secret_batch`.

### `integrations`

Conjuntos de configuração cadastrados para organizar credenciais por integração.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(120)` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `secrets`

Metadados do segredo e seu vínculo com a integração e a referência Vault.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | `vault.secrets` · `id` |
| `integration_id` | `uuid` | `integrations.integrations` · `id` |
| `name` | `varchar(120)` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

## FKs entre schemas

**Referências deste schema**

- `integrations.integrations` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `integrations.integrations` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `integrations.integrations` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `integrations.secrets` (`id`) → `vault.secrets` (`id`) · `ON DELETE RESTRICT`
- `integrations.secrets` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `integrations.secrets` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `integrations.secrets` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`

**Referências a este schema**

- [`messaging.channels`](messaging.md) (`integration_id`) → `integrations.integrations` (`id`)
- [`runpod.pods`](runpod.md) (`integration_id`) → `integrations.integrations` (`id`) · `ON DELETE RESTRICT`

## Pontos de revisão

A tela Secrets faz parte de Configurações. As funções com privilégios de proprietário precisam verificar a permissão da operação por dentro quando as permissões forem ativadas, inclusive no caso de exclusão.
