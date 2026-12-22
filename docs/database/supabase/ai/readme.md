# Schema `ai`

**Estado: aplicado e conferido no Supabase em 22/12/2026**, com autorização do usuário, nas sete categorias desta pasta. A conferência rodou como `edict_backend`, em transação revertida: a cópia do catálogo, a gravação com custo (1M de entrada, sendo 500 mil em cache, e 100 mil de saída deram US$ 2,05 no preço de teste), a recusa de funcionalidade desconhecida, o bloqueio de leitura e alteração diretas e o bloqueio de exclusão até para o admin. O preço de teste foi removido e deixou dois eventos em `audit`. Decisão do usuário: um schema próprio para centralizar o uso e o gasto de IA, no molde do [`runpod`](../runpod/readme.md), e uma aba IA em Integrações. `ai.usage` é imutável, como `audit`, `traces` e `failures`. Por autorização do usuário em 22/12/2026, é a quarta exceção às colunas universais.

## Objetivo

Saber quanto a IA custa, em quais modelos, em quais agentes e funcionalidades, e para quem. Hoje o uso está espalhado:

| Onde                           | O que guarda                                                                                        | Problema                                      |
| ------------------------------ | --------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `traces.steps`                 | Modelo e tokens por chamada                                                                         | Só cobre pedidos da Sophia e apaga em 30 dias |
| `audit.events.notes`           | JSON com modelo e tokens (`sophia.completed`, `pleading.generated`, `messaging.briefing_generated`) | Mistura auditoria com gasto                   |
| `documents.documents.analysis` | `usage` da leitura do documento                                                                     | Gasto dentro da leitura                       |

O schema `ai` passa a ser o único registro de gasto. Um schema serve a todos os provedores, porque `MODEL_PROVIDER` troca entre OpenAI, Anthropic e o modelo local sem mudar os fluxos.

## Tabelas

### `ai.prices`

Preço de cada modelo, com vigência. É um catálogo comum, com as colunas universais, editado na aba IA.

| Coluna               | Tipo          | Regra                                                                             |
| -------------------- | ------------- | --------------------------------------------------------------------------------- |
| `id`                 | uuid          | Chave interna                                                                     |
| `provider`           | text          | `openai`, `anthropic` ou `local`                                                  |
| `model`              | text          | Identificador enviado ao provedor (ex.: o de `PROVIDER_MODELS` em `settings.ts`)  |
| `input_price`        | numeric(18,6) | Preço por milhão de tokens de entrada                                             |
| `cached_input_price` | numeric(18,6) | Preço por milhão de tokens de entrada em cache; nulo se o provedor não diferencia |
| `output_price`       | numeric(18,6) | Preço por milhão de tokens de saída                                               |
| `currency`           | char(3)       | ISO 4217, padrão `USD`                                                            |
| `valid_from`         | timestamptz   | Início da vigência                                                                |
| campos universais    |               | `status`, `created_*`, `updated_*`, `inactivated_*`                               |

Único por (`provider`, `model`, `valid_from`). Uma troca de preço é uma nova linha com nova vigência: os custos já calculados não mudam. Os valores vêm da tabela oficial de cada provedor e não são inventados.

### `ai.features`

Catálogo das funcionalidades que usam IA (decisão do usuário em 22/12/2026). É um padrão universal, preenchido pelo código e não por pessoas. A lista fica num único arquivo do backend. Quando o worker inicia, ele a copia para a tabela, como `agents.sync_catalog` faz com as fichas dos agentes: acrescenta o que é novo, atualiza o nome e inativa o que saiu. Ninguém edita a tabela à mão nem pela tela. Funcionalidade nova é uma linha nesse arquivo.

| Coluna            | Tipo | Regra                                                                                       |
| ----------------- | ---- | ------------------------------------------------------------------------------------------- |
| `id`              | uuid | Chave interna                                                                               |
| `code`            | text | Identificador usado pelo código (ex.: `chat`, `voice`, `pleadings`, `documents`), único |
| `name`            | text | Nome exibido (ex.: "Chat da Sophia", "Voz", "Peças")                                        |
| campos universais |      | `status`, `created_*`, `updated_*`, `inactivated_*`                                         |

### `ai.usage`

Uma linha por chamada de modelo ou de embeddings. Imutável: só INSERT, pelo backend.

| Coluna                | Tipo          | Regra                                                                         |
| --------------------- | ------------- | ----------------------------------------------------------------------------- |
| `id`                  | uuid          | Chave interna                                                                 |
| `occurred_at`         | timestamptz   | Momento da chamada                                                            |
| `provider`            | text          | Quem atendeu de fato (com a reserva do pod, pode ser diferente do pedido)     |
| `model`               | text          | Modelo que respondeu                                                          |
| `tier`                | text          | `fast`, `balanced` ou `strong`; nulo em embeddings                            |
| `kind`                | text          | `response` ou `embedding`                                                     |
| `agent`               | text          | Código do agente (ficha em `agents`), ou nulo                                 |
| `feature_id`          | uuid          | FK para `ai.features`                                                         |
| `actor_id`            | uuid          | Pessoa da sessão, ou nulo para trabalhos do Edict (worker, jobs)              |
| `request_id`          | uuid          | Pedido, para cruzar com `traces` e `failures`                                 |
| `input_tokens`        | integer       | ≥ 0                                                                           |
| `cached_input_tokens` | integer       | ≥ 0, parte de `input_tokens`                                                  |
| `output_tokens`       | integer       | ≥ 0                                                                           |
| `cost`                | numeric(18,6) | Calculado na gravação pelo preço vigente; nulo se não houver preço cadastrado |
| `currency`            | char(3)       | ISO 4217                                                                      |

Sem `jsonb`. O modelo local (`local`) grava tokens com `cost` nulo, porque o gasto dele é o tempo de GPU, que já fica em `runpod`.

Retenção: permanente (decisão do usuário em 22/12/2026). São poucas colunas por chamada e servem a relatórios de mês e ano.

## Ordem de instalação

Depende de `users` (`set_record_metadata`, `current_actor_id`, `session_access`), `audit` (`log_change`) e `agents` (FK de `ai.usage.agent_id`). Instalar 01 a 07 em sequência.

## Views e funções

- `ai.usage_overview`: tabela paginada no servidor (100 por página), do mais recente, com filtros por período, provedor, modelo, agente, funcionalidade e pessoa (opções de 20 em 20 em `ai.usage_filter_options`).
- `ai.prices_overview`: catálogo de preços.
- `ai.usage_totals(p_from, p_to)`: faixa de números, com custo por moeda, chamadas, tokens e chamadas sem preço.
- `ai.usage_counts(p_from, p_to, p_bucket)`: gráfico por dia ou mês, em horário de Brasília.
- `ai.usage_breakdown(p_from, p_to)`: distribuição por modelo, funcionalidade e agente.
- `ai.sync_features`: cópia da lista de funcionalidades do código, chamada pelo worker ao iniciar, restrita a `edict_backend`.
- `ai.record_usage`: gravação em lote (até 500) pelo backend, restrita a `edict_backend`, que calcula `cost` pelo preço vigente no momento da chamada. Funcionalidade desconhecida recusa o lote; agente desconhecido fica nulo.
- `ai.reject_mutation`: trigger que barra UPDATE, DELETE e TRUNCATE em `ai.usage`.

## Backend

Um único ponto de gravação: `ModelRouter` (`edict-backend/src/agents/model-router.ts`), por onde passam todas as chamadas de modelo e de embeddings. Cada chamada informa agente e funcionalidade. A gravação acontece no fim do pedido, como `traces`, e uma falha nela é registrada em `failures` sem derrubar o pedido. Depois da migração, `audit` e `documents.documents.analysis` deixam de carregar tokens. Os eventos antigos de `audit` continuam como estão, porque são imutáveis.

## Tela

Aba **IA** em Integrações (`#/integracoes/ia`), no molde da aba RunPod: `SummaryCards` (gasto no mês como principal, gasto hoje, tokens e chamadas), gráfico por dia ou mês, `DataTable` das chamadas com filtros, e o catálogo de preços com modal de edição.

## Acesso

Como as demais leituras: qualquer usuário ativo logado (`users.require_session()`). `ai.usage` não tem UPDATE nem DELETE para nenhum papel. `ai.prices` é escrito diretamente pela sessão, com audit por trigger.

## Em aberto

1. Conferência com a fatura de cada provedor, como o `twilio.sync` faz: aprovada pelo usuário para um passo futuro.
