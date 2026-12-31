# `twilio` · Provedor de WhatsApp e medição de consumo

Domínio da integração Twilio. O histórico de atendimento da aplicação pertence a `messaging`.

## Caminho na aplicação

1. **Recebimento.** O [túnel da API](../../../edict-backend/src/integrations/tunnel.ts) publica o webhook Twilio. [A API](../../../edict-backend/src/api.ts) encaminha o webhook à validação no banco. O schema registra o evento e relaciona as mensagens e atualizações do provedor ao domínio [Conversas](messaging.md).
2. **Envio e sincronização.** [Twilio](../../../edict-backend/src/integrations/twilio.ts) usa credenciais do Vault. O [worker](../../../edict-backend/src/worker.ts) executa envio, conciliação do que entrou e sincronização de balanço/uso pelos jobs de mensageria.
3. **Desktop.** O usuário lê e envia pelo fluxo de Conversas. O espelho contém dados de custos e de erro do provedor; a navegação atual de Integrações exibe RunPod e IA.

## Banco

[Descrição do schema](../../database/supabase/twilio/readme.md) · [Tabelas e índices](../../database/supabase/twilio/01_twilio_tables.sql) · [Views](../../database/supabase/twilio/02_twilio_views.sql) · [Funções](../../database/supabase/twilio/03_twilio_functions.sql) · [Triggers](../../database/supabase/twilio/04_twilio_triggers.sql) · [RLS](../../database/supabase/twilio/05_twilio_rls.sql) · [Grants](../../database/supabase/twilio/06_twilio_grants.sql) · [Referências](../../database/supabase/twilio/07_twilio_reference_data.sql)

**Views.** `balances_overview`, `usage_overview`, `messages_overview`, `error_codes_overview`.

**Funções.** `status_rank`, `delivery_status`, `apply_outbound_state`, `apply_inbound`, `ingest_event`, `receive_webhook`, `backend_channels`, `import_inbound`, `claim_outbound`, `finish_outbound`, `pending_reconciliation`, `reconcile_messages`, `save_balance`, `save_usage`, `usage_totals`.

### `messages`

Registro da mensagem no provedor, com vínculo à mensagem da aplicação e estado de entrega.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `message_id` | `uuid` | [`messaging.messages`](messaging.md) · `id` |
| `message_sid` | `varchar(34)` | — |
| `direction` | `text` | — |
| `twilio_status` | `varchar(20)` | — |
| `error_code` | `integer` | — |
| `price` | `numeric(18,6)` | — |
| `currency` | `char(3)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `webhook_events`

Eventos recebidos no webhook com processamento e correlação do provedor.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `event_key` | `varchar(80)` | — |
| `kind` | `text` | — |
| `message_sid` | `varchar(34)` | — |
| `twilio_status` | `varchar(20)` | — |
| `error_code` | `integer` | — |
| `processing_state` | `text` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `balances`

Leituras de saldo e moeda da conta Twilio.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `read_at` | `timestamptz` | — |
| `balance` | `numeric(18,6)` | — |
| `currency` | `char(3)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `usage_records`

Medições de consumo e valores cobrados por período e categoria.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `usage_date` | `date` | — |
| `category` | `varchar(80)` | — |
| `description` | `varchar(160)` | — |
| `count` | `numeric(18,6)` | — |
| `count_unit` | `varchar(40)` | — |
| `usage` | `numeric(18,6)` | — |
| `usage_unit` | `varchar(40)` | — |
| `price` | `numeric(18,6)` | — |
| `currency` | `char(3)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `error_codes`

Catálogo de códigos e explicações de erros da integração.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `code` | `integer` | — |
| `description` | `varchar(300)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

## FKs entre schemas

**Referências deste schema**

- `twilio.messages` (`message_id`) → [`messaging.messages`](messaging.md) (`id`) · `ON DELETE CASCADE`

## Pontos de revisão

A regra de acesso às abas de Conversas vale nos pedidos de pessoas. O recebimento e as atualizações de entrega do provedor seguem o contrato de integração e suas validações técnicas.
