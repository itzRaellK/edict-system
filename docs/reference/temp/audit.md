# `audit` · Movimentações e fotos de registros

A trilha de auditoria é gerada pelo banco e por emissores autorizados de eventos de fluxo.

## Caminho na aplicação

1. **Origem.** Triggers dos cadastros chamam `audit.log_change()`. O evento registra autor e origem; a foto passa pelo mascaramento de `audit.snapshot_value` e guarda o delta quando há edição. [Audit](../../../edict-backend/src/audit.ts) emite eventos de fluxo que lhe cabem.
2. **Desktop.** [Auditoria](../../../edict-desktop-app/src/components/audit/AuditPage.tsx) mostra Movimentações a partir das views e funções de `audit`, pela ponte Electron. A aba Falhas usa [failures](failures.md).
3. **Backend e worker.** [Audit inspector](../../../edict-backend/src/audit-inspector.ts) consulta eventos autorizados para a Sophia. O worker usa as funções de retenção das fotos pelo serviço de [traces](../../../edict-backend/src/traces.ts).

## Banco

[Descrição do schema](../../database/supabase/audit/readme.md) · [Tabelas e índices](../../database/supabase/audit/01_audit_tables.sql) · [Views](../../database/supabase/audit/02_audit_views.sql) · [Funções](../../database/supabase/audit/03_audit_functions.sql) · [Triggers](../../database/supabase/audit/04_audit_triggers.sql) · [RLS](../../database/supabase/audit/05_audit_rls.sql) · [Grants](../../database/supabase/audit/06_audit_grants.sql) · [Referências](../../database/supabase/audit/07_audit_reference_data.sql)

**Views.** `events_overview`, `event_filter_options`, `event_snapshots_overview`.

**Funções.** `reject_event_mutation`, `event_action`, `event_counts`, `snapshot_value`, `snapshot_text`, `snapshot_keep`, `log_change`, `purge_snapshots`, `reject_snapshot_update`, `event_breakdown`.

### `events`

Eventos imutáveis, com tipo, data, autor, schema, tabela, ID de origem e notas.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `uuid` | — |
| `occurred_at` | `timestamptz` | — |
| `event_type` | `text` | — |
| `actor_id` | `text` | — |
| `source_schema` | `text` | — |
| `source_table` | `text` | — |
| `record_id` | `text` | — |
| `notes` | `text` | — |

### `event_snapshots`

Fotografia ou delta mascarado do registro que originou um evento.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `event_id` | `uuid` | `audit.events` · `id` |
| `content` | `text` | — |
| `created_at` | `timestamptz` | — |

## Pontos de revisão

O futuro acesso de Auditoria precisa cobrir lista, filtros, detalhes, agregações e inspetor da Sophia. `audit.log_change()` hoje busca a identidade do registro no campo `id`. Um futuro vínculo com PK composta precisa declarar como será identificado pelo trigger comum.
