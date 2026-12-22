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

Preço de cada modelo, com vigência. É um catálogo comum, com as colunas universais, preenchido pelo código (decisão do usuário em 22/12/2026): `MODEL_PRICES` em `edict-backend/src/settings.ts`, ao lado dos modelos, conforme a documentação oficial de cada provedor. O worker copia a lista ao iniciar (`ai.sync_prices`). Ninguém cadastra preço pela tela.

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

Único por (`provider`, `model`, `valid_from`) entre os ativos. Uma troca de preço é uma nova entrada no código, com nova vigência; a antiga continua, e os custos já calculados não mudam.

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

- `ai.usage_overview`: tabela paginada no servidor (100 por página), do mais recente, com filtros por agente, modelo, funcionalidade e período (opções de 20 em 20 em `ai.usage_filter_options`). A pessoa (`actor_id`) fica gravada em `ai.usage`, mas não aparece na tela.
- `ai.usage_totals(p_from, p_to)`: faixa de números, com custo por moeda, chamadas, tokens e chamadas sem preço.
- `ai.usage_counts(p_from, p_to, p_bucket)`: gráfico por dia ou mês, em horário de Brasília.
- `ai.usage_breakdown(p_from, p_to)`: distribuição por modelo, funcionalidade e agente.
- `ai.sync_features` e `ai.sync_prices`: cópia das funcionalidades e dos preços do código, chamadas pelo worker ao iniciar, restritas a `edict_backend`. Gravam só o que mudou e inativam o que saiu.
- `ai.record_usage`: gravação em lote (até 500) pelo backend, restrita a `edict_backend`, que calcula `cost` pelo preço vigente no momento da chamada. Funcionalidade desconhecida recusa o lote; agente desconhecido fica nulo.
- `ai.reject_mutation`: trigger que barra UPDATE, DELETE e TRUNCATE em `ai.usage`.

## Backend

Um único ponto de gravação: `ModelRouter` (`edict-backend/src/agents/model-router.ts`), por onde passam todas as chamadas de modelo e de embeddings. Cada chamada informa agente e funcionalidade. A gravação acontece no fim do pedido, como `traces`, e uma falha nela é registrada em `failures` sem derrubar o pedido. Depois da migração, `audit` e `documents.documents.analysis` deixam de carregar tokens. Os eventos antigos de `audit` continuam como estão, porque são imutáveis.

## Tela

Aba **IA** em Integrações (`#/integracoes/ia`), no molde da aba RunPod: `SummaryCards` (gasto no mês como principal, gasto hoje, tokens e chamadas) e `DataTable` das chamadas com filtros. Somente leitura.

## Acesso

Como as demais leituras: qualquer usuário ativo logado (`users.require_session()`). Nenhuma tabela tem acesso direto: a sessão lê pelas views e pelos totais. `ai.usage` não tem UPDATE nem DELETE para nenhum papel. O schema está em `pgrst.db_schemas` do papel `authenticator` (com `NOTIFY pgrst`), para a ponte do desktop ler as views.

## Em aberto

1. Conferência com a fatura de cada provedor, como o `twilio.sync` faz: aprovada pelo usuário para um passo futuro.

## Implementação (22/12/2026)

- **Backend:** `edict-backend/src/ai-usage.ts` tem a lista `AI_FEATURES`, o contexto de execução (`withUsage` na entrada: pedido da Sophia, conforme o propósito; peças; resumo de conversas) e `withAgent` nas bases dos agentes (`createAgent`, `createFlowAgent`, `runAgent`) e na escrita e correção de peças. O `ModelRouter` registra cada chamada e cada embedding com o provedor que atendeu de fato, inclusive na reserva do pod. A gravação vai em lotes de até 500, a cada 3 s, e o processo grava o que falta ao fechar. Uma falha vira registro em `failures` e não derruba o trabalho. O worker copia a lista ao iniciar (`syncAiFeatures`). Tokens em cache: OpenAI por `input_tokens_details.cached_tokens`; na Anthropic, leitura e escrita de cache entram na entrada e a leitura conta como cache.
- **Desktop:** ponte `window.edict.ai` (`shared/ai.ts`, `auth.manageAi`, canais `ai:*`). Aba **IA** em `#/integracoes/ia`, com cartões (gasto no mês, gasto hoje, chamadas e tokens no mês, e o aviso de chamadas sem preço), tabela das chamadas com as colunas Agente, Modelo, Funcionalidade, Tokens, Custo e Data e hora, e os filtros na mesma ordem, seguidos de Mês e Ano e sem cadastro de preços.
- **Tokens fora dos lugares antigos (22/12/2026):** o `audit` (`sophia.completed`, `pleading.generated`, `messaging.briefing_generated`) deixa de receber modelo e tokens, inclusive em `sophia.finish_run`. A leitura dos documentos (`documents.documents.analysis`) e a resposta gravada da Sophia (`sophia.messages.response`) também, e os registros existentes foram limpos (10 leituras e 1 resposta). Os eventos antigos do `audit` continuam como estão, porque são imutáveis.
- **Preços:** no código (`MODEL_PRICES`), pelas tabelas oficiais da OpenAI e da Anthropic, conferidas em 22/12/2026; o teste do backend exige preço para todo modelo de `PROVIDER_MODELS`. O Claude Haiku 5.5 acima de 100 mil tokens de entrada custa 5 vezes mais, faixa que `ai.prices` ainda não distingue.
- **Sem gráfico:** decisão do usuário em 22/12/2026; a aba não reaproveita o gráfico da Auditoria.
