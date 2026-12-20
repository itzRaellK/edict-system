# Schema `failures`

**Estado: aplicado e conferido no Supabase em 11/12/2026**, com autorização do usuário (separar auditoria e falhas; exceção às colunas universais aceita; retenção de 90 dias). SQLs nas sete categorias desta pasta; `failures` está em `pgrst.db_schemas`. `sophia.fail_run` grava a falha do pedido por `failures.record_many`. Coluna `place` guarda o "onde" (`where` é palavra reservada). Faz parte do [padrão de falhas e observabilidade](../../../plans/padrao-de-falhas-e-observabilidade.md) e da skill [edict-observability](../../../skills/edict-observability/SKILL.md).

## Objetivo

Guardar as falhas de todo o sistema (backend, worker, desktop, web, mobile) **fora** da trilha de auditoria, no modelo de rastreamento de erros: cada ocorrência é registrada, e as ocorrências iguais se agrupam numa issue pela impressão digital, com contagem, primeira e última vez e estado. `audit.events` volta a ser só a trilha de quem fez o quê.

## Exceção às colunas universais (aceita pelo usuário em 11/12/2026)

Como `audit` e `traces`, é registro técnico gerado automaticamente: as ocorrências são imutáveis e apagadas por retenção, sem `status`/`inactivated_*`. As issues mudam de estado (aberta, resolvida, ignorada) por uma pessoa, então levam `updated_at`/`updated_by`, mas não o soft delete universal. É a terceira exceção à regra universal, depois de `audit` e `traces`.

## Tabelas propostas

### `failures.issues`

Uma linha por impressão digital.

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | uuid | Chave interna |
| `fingerprint` | text | Hash de `origin` + `where` + `code`, único. Sem ids, números ou textos variáveis |
| `origin` | text | `request`, `tool`, `record`, `job`, `task`, `process`, `client` |
| `client` | text, null | `desktop`, `web`, `mobile` quando `origin = client` |
| `where` | text | Onde, em nomes (rota em padrão, caminho de ferramentas, canal, tela) |
| `code` | text | `error.type` do OpenTelemetry, snake_case |
| `state` | text | `open`, `resolved`, `ignored`; uma ocorrência nova numa issue resolvida a reabre |
| `occurrences` | bigint | Contagem total |
| `first_seen_at` / `last_seen_at` | timestamptz | Primeira e última ocorrência |
| `last_occurrence_id` | uuid, null | A mais recente, para abrir o detalhe |
| `resolved_at` / `resolved_by` | timestamptz / uuid, null | Quem marcou como resolvida |
| `updated_at` / `updated_by` | | Última mudança de estado |

### `failures.occurrences`

Cada vez que aconteceu. Só inserção; retenção de 90 dias.

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | uuid | Chave interna |
| `issue_id` | uuid | FK para `issues` |
| `occurred_at` | timestamptz | Momento |
| `actor_id` | uuid, null | Quem usava; nulo é o Edict |
| `correlation_id` | text, null | Id do pedido de ponta a ponta (W3C `traceparent`), o mesmo do rastro e dos eventos |
| `exception_type` | text, null | Tipo do erro (`TypeError`, `ServiceError`) |
| `exception_message` | text, null | Mensagem limpa, até 500 caracteres |
| `exception_stacktrace` | text, null | Primeiras linhas, sem caminhos, até 2000 |
| `detail` | text, null | O que um serviço externo respondeu, limpo |
| `app_version` | text, null | Versão do cliente ou da imagem do backend |

## Escrita e leitura

- Escrita só pelo backend (`edict_backend`), por uma função que insere a ocorrência e atualiza a issue na mesma transação (contagem, última vez, reabertura). Sem DELETE direto; a purga por retenção gera evento em `audit`.
- Leitura pela aba Falhas da Auditoria e pelo Agente Inspetor de Auditoria (`audit_inspector`): views paginadas no servidor (100 por página, opções de 20), contagens por RPC, qualquer usuário ativo (`users.session_access`).
- Mudar o estado de uma issue é escrita direta com grant por coluna (`state`), com audit pelo trigger único.
