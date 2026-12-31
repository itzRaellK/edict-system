# `messaging` · Conversas de WhatsApp

O SQL e o código versionados contêm o modelo da página atual. O novo recorte de cinco abas ligadas ao ID do setor é uma decisão desta revisão.

## Caminho na aplicação

1. **Interface.** [MessagingPage](../../../edict-desktop-app/src/components/messaging/MessagingPage.tsx) recebe as abas da API e seleciona uma por `viewId`. [ConversationThread](../../../edict-desktop-app/src/components/messaging/ConversationThread.tsx) usa o ID da conversa para histórico e envio. A ponte do Electron encaminha as chamadas com a sessão.
2. **API.** [Rotas `/v1/messaging`](../../../edict-backend/src/app.ts) autenticam o ator. [Messaging](../../../edict-backend/src/messaging.ts) lista por aba, carrega histórico, abre conversa e envia mensagens usando `withSession`. `inbox_views_overview` lista as abas, `conversation_inboxes` projeta as ligações da conversa a uma aba e `inbox_counts()` conta por aba. A view de conversas também resolve o nome do contato a partir do cadastro relacionado.
3. **Banco.** `inbox_views` é uma entidade do banco que representa a aba. `inbox_view_queues` liga a aba a uma ou mais divisões internas. `tickets.queue_id` guarda a divisão atual do chamado e o histórico de etapas participa do agrupamento comercial. A carga de referência cria quatro abas e cinco divisões. Comercial reúne Comercial externo e Comercial online.
4. **Worker.** O envio real gravado como `queued` vai ao BullMQ no Redis. O [worker](../../../edict-backend/src/worker.ts) executa o envio; [Twilio](twilio.md) trata os identificadores e retornos do provedor. A simulação usa canal e registros próprios no mesmo modelo de Conversas.

## Banco

[Descrição do schema](../../database/supabase/messaging/readme.md) · [Tabelas e índices](../../database/supabase/messaging/01_messaging_tables.sql) · [Views](../../database/supabase/messaging/02_messaging_views.sql) · [Funções](../../database/supabase/messaging/03_messaging_functions.sql) · [Triggers](../../database/supabase/messaging/04_messaging_triggers.sql) · [RLS](../../database/supabase/messaging/05_messaging_rls.sql) · [Grants](../../database/supabase/messaging/06_messaging_grants.sql) · [Referências](../../database/supabase/messaging/07_messaging_reference_data.sql)

**Views.** `inbox_views_overview`, `conversations_overview`, `conversation_inboxes`.

**Funções.** `inbox_counts`, `update_last_message`, `audit_change`, `identify_contact`, `open_conversation`.

### `queues`

Divisões internas de atendimento. Nome, vínculo opcional ao setor e metadados.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(80)` | — |
| `sector_id` | `uuid` | [`users.sectors`](users.md) · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `ticket_stages`

Etapas em uma divisão, com ordem, categoria e marca de etapa inicial.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `queue_id` | `uuid` | `messaging.queues` · `id` |
| `name` | `varchar(80)` | — |
| `sort_order` | `int` | — |
| `category` | `text` | — |
| `is_initial` | `boolean` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `inbox_views`

Abas cadastradas para a interface, com nome, tipo de lista e ordem.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(80)` | — |
| `list_kind` | `text` | — |
| `sort_order` | `int` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `inbox_view_queues`

Associação entre abas e divisões internas.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `view_id` | `uuid` | `messaging.inbox_views` · `id` |
| `queue_id` | `uuid` | `messaging.queues` · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `channels`

Canais conectados e identidade da conta/número no provedor, com divisão padrão.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(80)` | — |
| `provider` | `text` | — |
| `provider_account_id` | `text` | — |
| `provider_channel_id` | `text` | — |
| `display_number` | `text` | — |
| `integration_id` | `uuid` | [`integrations.integrations`](integrations.md) · `id` |
| `default_queue_id` | `uuid` | `messaging.queues` · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `contacts`

Pessoa do outro lado, com vínculo opcional a lead, cliente ou colaborador.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `display_name` | `varchar(160)` | — |
| `lead_id` | `uuid` | [`customers.leads`](customers.md) · `id` |
| `client_id` | `uuid` | [`customers.clients`](customers.md) · `id` |
| `user_id` | `uuid` | [`users.users`](users.md) · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `channel_contacts`

Identidade de um contato dentro de um canal, incluindo endereço telefônico.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `channel_id` | `uuid` | `messaging.channels` · `id` |
| `contact_id` | `uuid` | `messaging.contacts` · `id` |
| `provider_contact_id` | `text` | — |
| `phone_digits` | `text` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `conversations`

Fio de mensagens do contato naquele canal, com referência à atividade recente.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `channel_contact_id` | `uuid` | `messaging.channel_contacts` · `id` |
| `last_message_at` | `timestamptz` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `tickets`

Chamado ligado ao fio, à divisão, à etapa e, quando atribuído, à pessoa responsável.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `conversation_id` | `uuid` | `messaging.conversations` · `id` |
| `queue_id` | `uuid` | `messaging.ticket_stages` · `queue_id` (FK composta) |
| `stage_id` | `uuid` | `messaging.ticket_stages` · `id` (FK composta) |
| `assignee_user_id` | `uuid` | [`users.users`](users.md) · `id` |
| `subject` | `varchar(160)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `ticket_progress`

Histórico de passagem entre etapas e atribuições do chamado.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `ticket_id` | `uuid` | `messaging.tickets` · `id` |
| `from_stage_id` | `uuid` | `messaging.ticket_stages` · `id` |
| `to_stage_id` | `uuid` | `messaging.ticket_stages` · `id` |
| `from_assignee_user_id` | `uuid` | [`users.users`](users.md) · `id` |
| `to_assignee_user_id` | `uuid` | [`users.users`](users.md) · `id` |
| `reason` | `varchar(1000)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `messages`

Mensagens, direção, conteúdo, autoria, entrega, horário e dados de erro.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `conversation_id` | `uuid` | `messaging.conversations` · `id`<br>`messaging.tickets` · `conversation_id` (FK composta) |
| `ticket_id` | `uuid` | `messaging.tickets` · `id` (FK composta) |
| `direction` | `text` | — |
| `kind` | `text` | — |
| `body` | `text` | — |
| `occurred_at` | `timestamptz` | — |
| `provider_message_id` | `text` | — |
| `delivery_status` | `text` | — |
| `delivery_code` | `varchar(80)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

## FKs entre schemas

**Referências deste schema**

- `messaging.queues` (`sector_id`) → [`users.sectors`](users.md) (`id`) · `ON DELETE SET NULL`
- `messaging.channels` (`integration_id`) → [`integrations.integrations`](integrations.md) (`id`)
- `messaging.contacts` (`lead_id`) → [`customers.leads`](customers.md) (`id`) · `ON DELETE SET NULL`
- `messaging.contacts` (`client_id`) → [`customers.clients`](customers.md) (`id`) · `ON DELETE SET NULL`
- `messaging.contacts` (`user_id`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `messaging.tickets` (`assignee_user_id`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `messaging.ticket_progress` (`from_assignee_user_id`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `messaging.ticket_progress` (`to_assignee_user_id`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`

**Referências a este schema**

- [`twilio.messages`](twilio.md) (`message_id`) → `messaging.messages` (`id`) · `ON DELETE CASCADE`

## Pontos de revisão

- `messaging.queues.sector_id` já existe, é opcional e referencia `users.sectors(id)` com `ON DELETE SET NULL`. A carga de referência insere somente o nome das cinco divisões e associa suas abas pelo nome na instalação. A definição de `inbox_views` e a resposta atual de `Messaging.views()` usam ID e nome da aba. A associação ao setor ainda precisa participar desse caminho. [Carga de referência](../../database/supabase/messaging/07_messaging_reference_data.sql)
- As cinco abas previstas são Atendimento, Financeiro, RH, Comercial externo e Comercial online. A futura ligação ao ID do setor identifica o escopo de dados. O papel concede a permissão da aba e seu rótulo é apresentação. A escolha entre uma projeção com recorte e cinco projeções está aberta. Chamados, transferências e autoria comercial serão revisados no desenho de Conversas.
- Hoje a sessão ativa é a checagem básica das views e do serviço. Na revisão de autorização, a mesma decisão da aba precisa valer para lista, contagens, histórico, envio, abertura e vinculação de contato. O `queue_name` do rascunho de permissões ainda é uma proposta.
