# `geo` · UFs, municípios e resolução de CEP

Catálogo neutro de UFs e municípios do IBGE. CEP é consultado sob demanda.

## Caminho na aplicação

1. **Desktop.** Formulários de usuários, leads e clientes recebem opções de cidade identificadas pelo UUID. [Postal code](../../../edict-desktop-app/electron/postal-code.cts) consulta ViaCEP no processo principal e resolve a cidade no Supabase pelo código IBGE. O formulário continua admitindo as alternativas que o domínio fornece para cidade.
2. **Banco.** UFs e municípios têm IDs internos. O código oficial usado na correspondência é próprio do catálogo. Os schemas consumidores fazem FKs para as tabelas geográficas. A FK `users.users.city_id` é instalada pelo SQL de `geo` após a tabela de usuários.
3. **Backend.** Serviços leem os dados geográficos pelas projeções de cadastros e referências processuais. O caminho de completar o formulário pelo CEP usa Electron → ViaCEP → Supabase, sem passar pela API do Compose.

## Banco

[Descrição do schema](../../database/supabase/geo/readme.md) · [Tabelas e índices](../../database/supabase/geo/01_geo_tables.sql) · [Views](../../database/supabase/geo/02_geo_views.sql) · [Funções](../../database/supabase/geo/03_geo_functions.sql) · [Triggers](../../database/supabase/geo/04_geo_triggers.sql) · [RLS](../../database/supabase/geo/05_geo_rls.sql) · [Grants](../../database/supabase/geo/06_geo_grants.sql) · [Referências](../../database/supabase/geo/07_geo_reference_data.sql)

### `states`

UFs, identificação oficial, nome e sigla.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `ibge_code` | `varchar(2)` | — |
| `abbreviation` | `varchar(2)` | — |
| `name` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

### `cities`

Municípios ligados à UF, identificados pelo código oficial do IBGE.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `ibge_code` | `varchar(7)` | — |
| `state_id` | `uuid` | `geo.states` · `id` |
| `name` | `text` | — |
| `status` | `text` | — |
| `created_at` | `timestamptz` | — |
| `created_by` | `uuid` | [`users.users`](users.md) · `id` |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | [`users.users`](users.md) · `id` |
| `inactivated_at` | `timestamptz` | — |
| `inactivated_by` | `uuid` | [`users.users`](users.md) · `id` |

## FKs entre schemas

**Referências deste schema**

- `geo.states` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `geo.states` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `geo.states` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `geo.cities` (`created_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `geo.cities` (`updated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`
- `geo.cities` (`inactivated_by`) → [`users.users`](users.md) (`id`) · `ON DELETE SET NULL`

**Referências a este schema**

- [`customers.leads`](customers.md) (`city_id`) → `geo.cities` (`id`) · `ON DELETE RESTRICT`
- [`customers.clients`](customers.md) (`city_id`) → `geo.cities` (`id`) · `ON DELETE RESTRICT`
- [`customers.clients`](customers.md) (`state_id`) → `geo.states` (`id`) · `ON DELETE RESTRICT`
- [`inss.agencies`](inss.md) (`city_id`) → `geo.cities` (`id`) · `ON DELETE RESTRICT`
- [`inss.agency_cities`](inss.md) (`city_id`) → `geo.cities` (`id`) · `ON DELETE RESTRICT`
- [`judiciary.judicial_units`](judiciary.md) (`city_id`) → `geo.cities` (`id`) · `ON DELETE RESTRICT`
- [`judiciary.unit_cities`](judiciary.md) (`city_id`) → `geo.cities` (`id`) · `ON DELETE RESTRICT`
- [`users.users`](users.md) (`city_id`) → `geo.cities` (`id`) · `ON DELETE RESTRICT`

## Pontos de revisão

`geo` já exemplifica uma referência neutra compartilhada. O vínculo guarda identidade do município e o nome funciona como apresentação. Conferir as FKs dependentes ao mudar a estrutura de referência.
