# `failures` · Ocorrências, agrupamento e triagem de falhas

O esquema recebe falhas da API, do worker, da Sophia e dos clientes.

## Caminho na aplicação

1. **Origem.** [Failures](../../../edict-backend/src/failures.ts) centraliza o registro no backend. No desktop, a [ponte](../../../edict-desktop-app/electron/main.cts) e o contrato [failureFetch](../../../edict-desktop-app/shared/failures.ts) usam o caminho comum de captura. O banco agrupa pelas chaves operacionais da falha e mantém as ocorrências correlacionadas.
2. **Desktop.** [Lista de falhas](../../../edict-desktop-app/src/components/audit/FailuresList.tsx) e [detalhe](../../../edict-desktop-app/src/components/audit/FailureIssueModal.tsx) usam o IPC e a Data API para consulta e triagem. O usuário pode alterar o estado operacional da falha pelo fluxo existente.
3. **Worker.** Ocorrências antigas são purgadas pelas funções do schema na manutenção. Decisões de retenção são independentes da aba de Auditoria.

## Banco

[Descrição do schema](../../database/supabase/failures/readme.md) · [Tabelas e índices](../../database/supabase/failures/01_failures_tables.sql) · [Views](../../database/supabase/failures/02_failures_views.sql) · [Funções](../../database/supabase/failures/03_failures_functions.sql) · [Triggers](../../database/supabase/failures/04_failures_triggers.sql) · [RLS](../../database/supabase/failures/05_failures_rls.sql) · [Grants](../../database/supabase/failures/06_failures_grants.sql) · [Referências](../../database/supabase/failures/07_failures_reference_data.sql)

**Views.** `issues_overview`, `occurrences_overview`.

**Funções.** `record_many`, `set_issue_state`, `summary`, `purge_expired`.

### `issues`

Agrupamento operacional da falha, com origem, assinatura, ocorrências, estado de triagem e datas.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `fingerprint` | `text` | — |
| `origin` | `text` | — |
| `client` | `text` | — |
| `place` | `text` | — |
| `code` | `text` | — |
| `state` | `text` | — |
| `occurrences` | `bigint` | — |
| `first_seen_at` | `timestamptz` | — |
| `last_seen_at` | `timestamptz` | — |
| `last_occurrence_id` | `uuid` | — |
| `resolved_at` | `timestamptz` | — |
| `resolved_by` | `uuid` | — |
| `created_at` | `timestamptz` | — |
| `updated_at` | `timestamptz` | — |
| `updated_by` | `uuid` | — |

### `occurrences`

Ocorrências individuais com identidade técnica, detalhes limitados e campos de correlação.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `issue_id` | `uuid` | `failures.issues` · `id` |
| `occurred_at` | `timestamptz` | — |
| `actor_id` | `uuid` | — |
| `correlation_id` | `text` | — |
| `exception_type` | `text` | — |
| `exception_message` | `text` | — |
| `exception_stacktrace` | `text` | — |
| `detail` | `text` | — |
| `app_version` | `text` | — |

## Pontos de revisão

A futura permissão `audit.manage` alcança leitura e triagem na tela. O recebimento de falhas do cliente, inclusive antes do login, é um fluxo distinto de leitura de Auditoria.
