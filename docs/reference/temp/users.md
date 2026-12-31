# `users` · Identidade, estrutura da equipe e perfil

Inventário da estrutura anterior à correção do vertical slice. Para as colunas dos espelhos revisados, consulte a [revisão no readme de `users`](../../database/supabase/users/readme.md#revisão-de-usuários-de-31122026).

O SQL versionado contém usuários e catálogos organizacionais. A sessão é a regra de acesso vigente. O desenho de permissões é uma proposta em Markdown.

## Caminho na aplicação

1. **Login.** O formulário do [App](../../../edict-desktop-app/src/App.tsx) chama o preload. O [processo principal](../../../edict-desktop-app/electron/main.cts) chama [DesktopAuth](../../../edict-desktop-app/electron/auth.cts), que autentica diretamente no Supabase Auth e chama `users.get_my_profile()` com a sessão obtida. A RPC devolve ID e nome do usuário, unidade, setor e papel. `users.users.auth_user_id` vincula o cadastro à identidade do serviço gerenciado.
2. **Operações da tela.** [Usuários](../../../edict-desktop-app/src/components/settings/UsersPage.tsx) e [Catálogos](../../../edict-desktop-app/src/components/settings/CatalogPage.tsx) usam IPC para consultar projeções e gravar diretamente nas tabelas via Data API. Meu perfil usa `users.my_personal_profile` com a projeção e o acesso do titular. As telas funcionam pelo caminho Electron → Supabase.
3. **Backend.** A API no container usa [Identity](../../../edict-backend/src/auth.ts) para resolver a sessão de seus próprios pedidos por `users.resolve_sophia_actor()`. A [pesquisa organizacional](../../../edict-backend/src/organization-directory.ts) usa `users.query_organization()` e retorna dados profissionais. API e worker usam `edict_backend`; o banco continua sendo Supabase.

## Banco

[Descrição do schema](../../database/supabase/users/readme.md) · [Tabelas e índices](../../database/supabase/users/01_users_tables.sql) · [Views](../../database/supabase/users/02_users_views.sql) · [Funções](../../database/supabase/users/03_users_functions.sql) · [Triggers](../../database/supabase/users/04_users_triggers.sql) · [RLS](../../database/supabase/users/05_users_rls.sql) · [Grants](../../database/supabase/users/06_users_grants.sql) · [Referências](../../database/supabase/users/07_users_reference_data.sql)

**Views.** `session_access`, `my_personal_profile`, `user_overview`, `sectors_overview`, `units_overview`, `job_positions_overview`, `contract_types_overview`, `roles_overview`, `user_edit_details`, `catalog_filter_options`, `user_filter_options`, `organization_directory`.

**Funções.** `current_actor_id`, `set_record_metadata`, `require_session`, `get_my_profile`, `resolve_postal_city`, `resolve_sophia_actor`, `organization_search_key`, `organization_profile`, `get_organizational_context`, `query_organization`, `require_active_references`, `check_user`.

### `units`

Unidades organizacionais usadas no cadastro, em leads, clientes e movimentações.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `text` | — |
| `description` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | `users.users` · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | `users.users` · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | `users.users` · `id` |

### `sectors`

Setores organizacionais. Guarda identidade, nome, descrição e metadados.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `text` | — |
| `description` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | `users.users` · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | `users.users` · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | `users.users` · `id` |

### `roles`

Papéis atribuídos aos usuários. Guarda um código interno estável, nome e descrição.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `code` | `text` | — |
| `name` | `text` | — |
| `description` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | `users.users` · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | `users.users` · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | `users.users` · `id` |

### `contract_types`

Catálogo de tipos de contrato da equipe.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `text` | — |
| `description` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | `users.users` · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | `users.users` · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | `users.users` · `id` |

### `job_positions`

Catálogo de cargos da equipe.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `text` | — |
| `description` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | `users.users` · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | `users.users` · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | `users.users` · `id` |

### `gender_types`

Valores aceitos para gênero no perfil pessoal.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | `users.users` · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | `users.users` · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | `users.users` · `id` |

### `users`

Perfil da aplicação, identidade Auth opcional, contatos, endereço, dados pessoais e vínculos organizacionais. As flags de liderança e gestão são contexto da equipe.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `auth_user_id` | `uuid` | `auth.users` · `id` |
| `name` | `varchar(120)` | — |
| `cpf` | `text` | — |
| `birth_date` | `date` | — |
| `gender` | `text` | `users.gender_types` · `name` |
| `corporate_email` | `text` | — |
| `personal_email` | `text` | — |
| `phone` | `text` | — |
| `postal_code` | `text` | — |
| `address` | `text` | — |
| `address_number` | `text` | — |
| `address_complement` | `text` | — |
| `neighborhood` | `text` | — |
| `city_id` | `uuid` | [`geo.cities`](geo.md) · `id` |
| `clothing_size` | `text` | — |
| `oab` | `varchar(9)` | — |
| `unit_id` | `uuid` | `users.units` · `id` |
| `sector_id` | `uuid` | `users.sectors` · `id` |
| `role_id` | `uuid` | `users.roles` · `id` |
| `contract_type_id` | `uuid` | `users.contract_types` · `id` |
| `job_position_id` | `uuid` | `users.job_positions` · `id` |
| `is_unit_manager` | `boolean` | — |
| `is_sector_leader` | `boolean` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | `users.users` · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | `users.users` · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | `users.users` · `id` |

### `salaries`

Histórico de remuneração por usuário, com valor, moeda e datas dos metadados de estado.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `user_id` | `uuid` | `users.users` · `id` |
| `amount` | `numeric(14,2)` | — |
| `currency_code` | `varchar(3)` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | `users.users` · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | `users.users` · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | `users.users` · `id` |

### `bank_accounts`

Contas bancárias do usuário, com tipo e dados da conta.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `user_id` | `uuid` | `users.users` · `id` |
| `bank_code` | `text` | — |
| `branch_number` | `text` | — |
| `account_number` | `text` | — |
| `account_type` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | `users.users` · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | `users.users` · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | `users.users` · `id` |

### `pix`

Chaves Pix de uma pessoa e sua conta bancária. A FK composta conserva a titularidade.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `user_id` | `uuid` | `users.users` · `id`<br>`users.bank_accounts` · `user_id` (FK composta) |
| `bank_account_id` | `uuid` | `users.bank_accounts` · `id` (FK composta) |
| `key_type` | `text` | — |
| `key_value` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | `users.users` · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | `users.users` · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | `users.users` · `id` |

## FKs entre schemas

**Referências deste schema**

- `users.users` (`auth_user_id`) → `auth.users` (`id`) · `ON DELETE RESTRICT`
- `users.users` (`city_id`) → [`geo.cities`](geo.md) (`id`) · `ON DELETE RESTRICT`

**Referências a este schema**

- [`agents.agents`](agents.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`agents.agents`](agents.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`agents.agents`](agents.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`agents.tools`](agents.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`agents.tools`](agents.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`agents.tools`](agents.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`agents.agent_tools`](agents.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`agents.agent_tools`](agents.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`agents.agent_tools`](agents.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`agents.tool_resources`](agents.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`agents.tool_resources`](agents.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`agents.tool_resources`](agents.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`ai.features`](ai.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`ai.features`](ai.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`ai.features`](ai.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`ai.prices`](ai.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`ai.prices`](ai.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`ai.prices`](ai.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`context.interactions`](context.md) (`unit_id`) → `users.units` (`id`) · `ON DELETE RESTRICT`
- [`customers.origins`](customers.md) (`user_id`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`customers.leads`](customers.md) (`unit_id`) → `users.units` (`id`) · `ON DELETE RESTRICT`
- [`customers.clients`](customers.md) (`unit_id`) → `users.units` (`id`) · `ON DELETE RESTRICT`
- [`documents.documents`](documents.md) (`owner_id`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`documents.documents`](documents.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`documents.documents`](documents.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`documents.documents`](documents.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`documents.sections`](documents.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`documents.sections`](documents.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`documents.sections`](documents.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`documents.message_documents`](documents.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`documents.message_documents`](documents.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`documents.message_documents`](documents.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`documents.knowledge_documents`](documents.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`documents.knowledge_documents`](documents.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`documents.knowledge_documents`](documents.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`geo.states`](geo.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`geo.states`](geo.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`geo.states`](geo.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`geo.cities`](geo.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`geo.cities`](geo.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`geo.cities`](geo.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`integrations.integrations`](integrations.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`integrations.integrations`](integrations.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`integrations.integrations`](integrations.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`integrations.secrets`](integrations.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`integrations.secrets`](integrations.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`integrations.secrets`](integrations.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`matters.cases`](matters.md) (`responsible_user_id`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`messaging.queues`](messaging.md) (`sector_id`) → `users.sectors` (`id`) · `ON DELETE SET NULL`
- [`messaging.contacts`](messaging.md) (`user_id`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`messaging.tickets`](messaging.md) (`assignee_user_id`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`messaging.ticket_progress`](messaging.md) (`from_assignee_user_id`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`messaging.ticket_progress`](messaging.md) (`to_assignee_user_id`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`notifications.notifications`](notifications.md) (`user_id`) → `users.users` (`id`) · `ON DELETE CASCADE`
- [`notifications.notifications`](notifications.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`notifications.notifications`](notifications.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`notifications.notifications`](notifications.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`pleadings.signatures`](pleadings.md) (`user_id`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`pleadings.pleadings`](pleadings.md) (`responsible_user_id`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`pleadings.pleadings`](pleadings.md) (`concluded_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`pleadings.pending_items`](pleadings.md) (`resolved_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.folders`](sophia.md) (`owner_id`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`sophia.folders`](sophia.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.folders`](sophia.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.folders`](sophia.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.conversations`](sophia.md) (`owner_id`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`sophia.conversations`](sophia.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.conversations`](sophia.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.conversations`](sophia.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.messages`](sophia.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.messages`](sophia.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.messages`](sophia.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.memories`](sophia.md) (`owner_id`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`sophia.memories`](sophia.md) (`confirmed_by`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`sophia.memories`](sophia.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.memories`](sophia.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.memories`](sophia.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.trainings`](sophia.md) (`owner_id`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`sophia.trainings`](sophia.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.trainings`](sophia.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.trainings`](sophia.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.instructions`](sophia.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.instructions`](sophia.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.instructions`](sophia.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.pleading_requests`](sophia.md) (`created_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.pleading_requests`](sophia.md) (`updated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`sophia.pleading_requests`](sophia.md) (`inactivated_by`) → `users.users` (`id`) · `ON DELETE SET NULL`
- [`tasks.tasks`](tasks.md) (`responsible_user_id`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`tasks.task_followers`](tasks.md) (`user_id`) → `users.users` (`id`) · `ON DELETE RESTRICT`
- [`traces.runs`](traces.md) (`actor_id`) → `users.users` (`id`) · `ON DELETE CASCADE`

## Pontos de revisão

- `users.sectors` já é um catálogo com UUID, nome e descrição. `messaging.queues.sector_id` já aponta para ele. Unidades já são referenciadas por Comercial, Clientes e Contexto. [Mapa de dependências organizacionais](organizacao.md)
- `users.roles.code` existe e é gerado no banco. O perfil e a identidade do backend o retornam. Na busca local por `is_admin`, `admin_access`, `settings_access` e comparação direta com `admin`, nenhum resultado apareceu nos fontes de execução e nos espelhos SQL pesquisados. O code `admin` nos registros de referência representa um papel comum. O catálogo futuro de permissões ainda está documentado apenas como proposta.
- `current_actor_id()` confere a identidade Auth e o estado do cadastro. `get_my_profile()` e `resolve_sophia_actor()` também exigem papel ativo. Há cadastros que podem existir sem identidade Auth. Essas condições importam para alinhar login, autorização e uma futura trava de Configurações.
- A descrição histórica do schema menciona onze tabelas. O `01_users_tables.sql` atual declara dez. Essa diferença é de documentação versus espelho e precisa ser distinguida de uma divergência com o banco em execução.
- O inventário confirma a estrutura de Setores. Os nomes e vínculos dos registros fictícios da instância precisam de uma conferência posterior autorizada.
