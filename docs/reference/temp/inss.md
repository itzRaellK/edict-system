# `inss` · Agências e cobertura municipal

Catálogo de agências usado como referência para peças.

## Caminho na aplicação

1. **Banco.** Agências guardam código, endereço e município. `agency_cities` associa uma agência aos municípios atendidos. `agencies_overview` apresenta a cobertura.
2. **Backend.** [Referências de peça](../../../edict-backend/src/pleadings/references.ts) consulta a projeção pela cidade do processo e pela sede judicial. O worker usa essas referências na geração de peças.
3. **Desktop.** A informação aparece pelo fluxo de [Peças](pleadings.md). Não há aba de edição de agências na navegação atual.

## Banco

[Descrição do schema](../../database/supabase/inss/readme.md) · [Tabelas e índices](../../database/supabase/inss/01_inss_tables.sql) · [Views](../../database/supabase/inss/02_inss_views.sql) · [Funções](../../database/supabase/inss/03_inss_functions.sql) · [Triggers](../../database/supabase/inss/04_inss_triggers.sql) · [RLS](../../database/supabase/inss/05_inss_rls.sql) · [Grants](../../database/supabase/inss/06_inss_grants.sql) · [Referências](../../database/supabase/inss/07_inss_reference_data.sql)

**Views.** `agencies_overview`.

### `agencies`

Agências, código, endereço e data de conferência.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `code` | `varchar(8)` | — |
| `city_id` | `uuid` | [`geo.cities`](geo.md) · `id` |
| `address` | `varchar(240)` | — |
| `neighborhood` | `varchar(160)` | — |
| `postal_code` | `varchar(8)` | — |
| `notes` | `text` | — |
| `source_url` | `text` | — |
| `verified_on` | `date` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `agency_cities`

Municípios atendidos por cada agência.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `agency_id` | `uuid` | `inss.agencies` · `id` |
| `city_id` | `uuid` | [`geo.cities`](geo.md) · `id` |
| `origin` | `varchar(240)` | — |
| `verified_on` | `date` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

## FKs entre schemas

**Referências deste schema**

- `inss.agencies` (`city_id`) → [`geo.cities`](geo.md) (`id`) · `ON DELETE RESTRICT`
- `inss.agency_cities` (`city_id`) → [`geo.cities`](geo.md) (`id`) · `ON DELETE RESTRICT`

## Pontos de revisão

A cobertura e o endereço têm contexto de verificação próprio. Eles são referências para a geração e a revisão da peça.
