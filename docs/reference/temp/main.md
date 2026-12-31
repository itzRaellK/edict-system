# `main` · SQLite local do desktop

Espelho SQLite do workspace local por conta. O PostgreSQL do Supabase tem seus próprios schemas.

## Caminho na aplicação

1. **Desktop.** [Processo principal](../../../edict-desktop-app/electron/main.cts) expõe as operações de rascunho pelo IPC e toma a identidade da conta autenticada. [WorkspaceStore](../../../edict-desktop-app/electron/database/workspace-store.cts) abre um arquivo `workspace.sqlite` na pasta daquela conta.
2. **Banco local.** [Workspace worker](../../../edict-desktop-app/electron/database/workspace-worker.cts) usa SQLite, prepara o schema empacotado quando necessário e lê ou grava `agent_drafts`. Os triggers locais escrevem no `movement_log`.
3. **Aplicação.** O IPC está implementado. A busca pelos métodos `getDraft` e `saveDraft` no renderer não encontrou consumidores atuais. O chat da Sophia segue seu próprio caminho de API e Supabase. Esta execução local do SQLite pertence ao Electron, fora dos containers.

## Banco

[Tabelas e índices](../../database/sqlite/main/01_main_tables.sql) · [Views](../../database/sqlite/main/02_main_views.sql) · [Funções](../../database/sqlite/main/03_main_functions.sql) · [Triggers](../../database/sqlite/main/04_main_triggers.sql) · [RLS](../../database/sqlite/main/05_main_rls.sql) · [Grants](../../database/sqlite/main/06_main_grants.sql) · [Referências](../../database/sqlite/main/07_main_reference_data.sql)

### `agent_drafts`

Rascunho local de chave fixa, com texto e datas de criação e atualização.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `TEXT` | — |
| `content` | `TEXT` | — |
| `created_at` | `TEXT` | — |
| `updated_at` | `TEXT` | — |

### `movement_log`

Eventos locais escritos pelos triggers do rascunho.

| Coluna | Tipo | Referência |
| --- | --- | --- |
| `id` | `INTEGER` | — |
| `occurred_at` | `TEXT` | — |
| `actor` | `TEXT` | — |
| `operation` | `TEXT` | — |
| `notes` | `TEXT` | — |

## Pontos de revisão

A revisão local distingue a presença da ponte e do banco da presença de uma tela que usa a API de rascunho. Os SQLs deste diretório também são insumo do build desktop.
