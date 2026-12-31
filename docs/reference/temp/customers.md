# `customers` · Comercial, Clientes e Origens

O espelho tem cinco tabelas de negócio. Comercial e Clientes compartilham cadastros e a conversão de lead.

## Caminho na aplicação

1. **Comercial.** [CommercialPage](../../../edict-desktop-app/src/components/commercial/CommercialPage.tsx) mantém as abas por canal. [LeadsPage](../../../edict-desktop-app/src/components/commercial/LeadsPage.tsx) lista pelo contrato de [leads](../../../edict-desktop-app/shared/leads.ts). A ponte Electron consulta projeções, detalhes e opções via Supabase e aplica escritas com a sessão.
2. **Clientes e Origens.** [ClientsPage](../../../edict-desktop-app/src/components/clients/ClientsPage.tsx) lista PF/PJ e abre documentos, processos e contexto. [Origens](../../../edict-desktop-app/src/components/clients/OriginsList.tsx) usa o catálogo próprio em Configurações. CRUD comum segue Electron → Supabase. A exclusão completa de cliente passa pela [API](../../../edict-backend/src/app.ts) e pelo [planejamento de remoção](../../../edict-backend/src/client-removal.ts), pois alcança outros domínios e arquivos.
3. **Sophia.** [Lead records](../../../edict-backend/src/lead-records.ts) e [client records](../../../edict-backend/src/client-records.ts) executam operações no contexto do ator. A criação de cliente pela Sophia busca lead ativo por CPF, preenche o vínculo e complementa dados. O trigger do banco marca a situação do lead vinculado. Pesquisas e contagens também usam projeções desse domínio.

## Banco

[Descrição do schema](../../database/supabase/customers/readme.md) · [Tabelas e índices](../../database/supabase/customers/01_customers_tables.sql) · [Views](../../database/supabase/customers/02_customers_views.sql) · [Funções](../../database/supabase/customers/03_customers_functions.sql) · [Triggers](../../database/supabase/customers/04_customers_triggers.sql) · [RLS](../../database/supabase/customers/05_customers_rls.sql) · [Grants](../../database/supabase/customers/06_customers_grants.sql) · [Referências](../../database/supabase/customers/07_customers_reference_data.sql)

**Views.** `leads_overview`, `lead_edit_details`, `lead_options`, `lead_filter_options`, `guides_overview`, `lead_situations_overview`, `clients_overview`, `client_edit_details`, `client_options`, `client_filter_options`, `origins_overview`, `origin_user_options`.

**Funções.** `resolve_postal_city`, `check_lead`, `complete_converted_lead`, `remove_person_context`, `phone_key`.

### `lead_situations`

Situações de negócio do lead e sua ordem de apresentação.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(80)` | — |
| `sort_order` | `integer` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `guides`

Catálogo de guias usados na captação.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(120)` | — |
| `notes` | `varchar(3000)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `origins`

Catálogo de origens compartilhado por lead e cliente, com vínculo a usuário quando informado.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `name` | `varchar(120)` | — |
| `user_id` | `uuid` | [`users.users`](users.md) · `id` |
| `description` | `varchar(3000)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `leads`

Captação, canal, CPF, contato, endereço, tipo de ação, situação e contexto comercial.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `channel` | `text` | — |
| `name` | `varchar(120)` | — |
| `cpf` | `text` | — |
| `phone` | `text` | — |
| `address` | `varchar(200)` | — |
| `neighborhood` | `varchar(120)` | — |
| `city_id` | `uuid` | [`geo.cities`](geo.md) · `id` |
| `city_name` | `varchar(120)` | — |
| `unit_id` | `uuid` | [`users.units`](users.md) · `id` |
| `matter_type_id` | `uuid` | [`matters.matter_types`](matters.md) · `id` |
| `guide_id` | `uuid` | `customers.guides` · `id` |
| `origin_id` | `uuid` | `customers.origins` · `id` |
| `situation_id` | `uuid` | `customers.lead_situations` · `id` |
| `notes` | `varchar(3000)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `clients`

Pessoa física ou jurídica, documento, contatos e endereço, com referência opcional ao lead convertido.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `person_type` | `text` | — |
| `name` | `varchar(160)` | — |
| `document` | `text` | — |
| `identity_number` | `varchar(20)` | — |
| `phone` | `text` | — |
| `postal_code` | `text` | — |
| `address` | `varchar(200)` | — |
| `neighborhood` | `varchar(120)` | — |
| `city_id` | `uuid` | [`geo.cities`](geo.md) · `id` |
| `city_name` | `varchar(120)` | — |
| `state_id` | `uuid` | [`geo.states`](geo.md) · `id` |
| `unit_id` | `uuid` | [`users.units`](users.md) · `id` |
| `origin_id` | `uuid` | `customers.origins` · `id` |
| `lead_id` | `uuid` | `customers.leads` · `id` |
| `notes` | `varchar(3000)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

## FKs entre schemas

**Referências deste schema**

- `customers.origins` (`user_id`) → [`users.users`](users.md) (`id`) · `ON DELETE RESTRICT`
- `customers.leads` (`city_id`) → [`geo.cities`](geo.md) (`id`) · `ON DELETE RESTRICT`
- `customers.leads` (`unit_id`) → [`users.units`](users.md) (`id`) · `ON DELETE RESTRICT`
- `customers.leads` (`matter_type_id`) → [`matters.matter_types`](matters.md) (`id`) · `ON DELETE RESTRICT`
- `customers.clients` (`city_id`) → [`geo.cities`](geo.md) (`id`) · `ON DELETE RESTRICT`
- `customers.clients` (`state_id`) → [`geo.states`](geo.md) (`id`) · `ON DELETE RESTRICT`
- `customers.clients` (`unit_id`) → [`users.units`](users.md) (`id`) · `ON DELETE RESTRICT`

**Referências a este schema**

- [`context.demands`](context.md) (`client_id`) → `customers.clients` (`id`) · `ON DELETE RESTRICT`
- [`context.demands`](context.md) (`lead_id`) → `customers.leads` (`id`) · `ON DELETE RESTRICT`
- [`context.interactions`](context.md) (`client_id`) → `customers.clients` (`id`) · `ON DELETE RESTRICT`
- [`context.interactions`](context.md) (`lead_id`) → `customers.leads` (`id`) · `ON DELETE RESTRICT`
- [`documents.folders`](documents.md) (`client_id`) → `customers.clients` (`id`) · `ON DELETE CASCADE`
- [`documents.documents`](documents.md) (`client_id`) → `customers.clients` (`id`) · `ON DELETE RESTRICT`
- [`matters.cases`](matters.md) (`client_id`) → `customers.clients` (`id`) · `ON DELETE CASCADE`
- [`messaging.contacts`](messaging.md) (`lead_id`) → `customers.leads` (`id`) · `ON DELETE SET NULL`
- [`messaging.contacts`](messaging.md) (`client_id`) → `customers.clients` (`id`) · `ON DELETE SET NULL`

## Pontos de revisão

- `leads.channel` já é `external` ou `online`. As abas comerciais podem mapear permissões a esses valores de domínio. O `created_by` permite o recorte de próprios quando ele for adotado. Não há FK para setor na tabela de leads.
- As views atuais têm checagem de sessão. A contagem `same_cpf_count` abrange outros leads com o mesmo CPF. Revisar essa contagem, as opções, a conversão e as consultas da Sophia junto do recorte por canal e autoria.
- Leads e clientes já referenciam `users.units`. Origens já vivem no próprio domínio ainda que a aba esteja em Configurações.
