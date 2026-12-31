# `judiciary` · Referências de jurisdição e jurisprudência

Catálogos de tribunais, jurisdição e precedentes usados em Peças.

## Caminho na aplicação

1. **Banco.** `federal_units` resolve a unidade judicial de um município. `precedents_overview` expõe o material de busca e os casos vinculados. As tabelas com referências municipais usam `geo`.
2. **Backend.** [Referências de peça](../../../edict-backend/src/pleadings/references.ts) consulta jurisdição, especialidades e precedentes. Evidência e geração seguem o contrato do fluxo de Peças; `pleadings.generation_precedents` preserva a referência usada.
3. **Desktop.** O usuário acessa os resultados pela peça, pelo processo e pelo fluxo de revisão. Não há página própria de escrita desses catálogos na navegação atual.

## Banco

[Descrição do schema](../../database/supabase/judiciary/readme.md) · [Tabelas e índices](../../database/supabase/judiciary/01_judiciary_tables.sql) · [Views](../../database/supabase/judiciary/02_judiciary_views.sql) · [Funções](../../database/supabase/judiciary/03_judiciary_functions.sql) · [Triggers](../../database/supabase/judiciary/04_judiciary_triggers.sql) · [RLS](../../database/supabase/judiciary/05_judiciary_rls.sql) · [Grants](../../database/supabase/judiciary/06_judiciary_grants.sql) · [Referências](../../database/supabase/judiciary/07_judiciary_reference_data.sql)

**Views.** `federal_units`, `precedents_overview`.

### `courts`

Tribunais de referência, seus nomes e identificação.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `abbreviation` | `varchar(20)` | — |
| `name` | `varchar(200)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `judicial_units`

Unidades judiciais vinculadas ao tribunal e à cidade sede.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `court_id` | `uuid` | `judiciary.courts` · `id` |
| `kind` | `text` | — |
| `name` | `varchar(160)` | — |
| `city_id` | `uuid` | [`geo.cities`](geo.md) · `id` |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `unit_cities`

Cobertura municipal de uma unidade judicial.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `judicial_unit_id` | `uuid` | `judiciary.judicial_units` · `id` |
| `city_id` | `uuid` | [`geo.cities`](geo.md) · `id` |
| `source_url` | `text` | — |
| `verified_on` | `date` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `expert_specialties`

Especialidades de perícia usadas por unidade e condição.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `judicial_unit_id` | `uuid` | `judiciary.judicial_units` · `id` |
| `condition` | `text` | — |
| `specialty` | `varchar(80)` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `precedents`

Temas ou precedentes, questão, tese, situação e textos de pesquisa.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `court_id` | `uuid` | `judiciary.courts` · `id` |
| `practice_area_id` | `uuid` | [`matters.practice_areas`](matters.md) · `id` |
| `number` | `integer` | — |
| `subject` | `text` | — |
| `question` | `text` | — |
| `thesis` | `text` | — |
| `summary` | `text` | — |
| `situation` | `text` | — |
| `citable` | `boolean` | — |
| `notes` | `text` | — |
| `source_url` | `text` | — |
| `judged_on` | `date` | — |
| `published_on` | `date` | — |
| `final_on` | `date` | — |
| `collected_on` | `date` | — |
| `search` | `tsvector` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

### `precedent_cases`

Processos ou julgados de referência vinculados ao precedente.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `precedent_id` | `uuid` | `judiciary.precedents` · `id` |
| `case_number` | `varchar(120)` | — |
| `is_leading` | `boolean` | — |
| `source_url` | `text` | — |

**Estado e autoria.** `status` (`text`), `created_at` (`timestamptz`), `created_by` (`uuid`), `updated_at` (`timestamptz`), `updated_by` (`uuid`), `inactivated_at` (`timestamptz`), `inactivated_by` (`uuid`).

## FKs entre schemas

**Referências deste schema**

- `judiciary.judicial_units` (`city_id`) → [`geo.cities`](geo.md) (`id`) · `ON DELETE RESTRICT`
- `judiciary.unit_cities` (`city_id`) → [`geo.cities`](geo.md) (`id`) · `ON DELETE RESTRICT`
- `judiciary.precedents` (`practice_area_id`) → [`matters.practice_areas`](matters.md) (`id`) · `ON DELETE RESTRICT`

**Referências a este schema**

- [`pleadings.generation_precedents`](pleadings.md) (`precedent_id`) → `judiciary.precedents` (`id`) · `ON DELETE RESTRICT`

## Pontos de revisão

Ao revisar compartilhamento de catálogos, jurisdição e jurisprudência têm significado próprio deste domínio. A ligação com `geo` resolve uma referência neutra de município.
