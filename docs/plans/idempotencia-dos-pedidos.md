# Resiliência e idempotência dos pedidos

Diagnóstico e proposta de 22/12/2026, a pedido do usuário. **Fases 1 e 2 implementadas em 22/12/2026; fase 3 em 23/12/2026**, validada de ponta a ponta; as demais são proposta. Ponto seguinte à resiliência do worker (`protectClients`, em `docs/plans/avaliacao-da-arquitetura-de-ia.md`).

## O que já protege hoje

| Proteção | Onde | Efeito |
|---|---|---|
| Id do job = pessoa + `requestId`, com impressão digital do conteúdo | `RunQueue.submit` (`jobs.ts`) | Reenviar o mesmo pedido não cria outro job; conteúdo diferente com o mesmo id é recusado (`request_conflict`) |
| Mensagem da pessoa única por pedido | `sophia.register_run` | Registrar de novo devolve o resultado guardado (`created:false`) |
| **Uma resposta por pedido** | chave única `(conversation_id, request_id, role)` em `sophia.messages` | Não existe resposta duplicada; `fail_run` e `cancel_run` usam `ON CONFLICT DO NOTHING` |
| Prazo do pedido (`run_until`) | `prepare_run`, `require_running` | Um pedido não começa duas vezes (`run_already_started`) e não conclui depois do prazo (`run_not_pending`) |
| Job travado não volta sozinho | `maxStalledCount:0` nos workers | Worker que cai no meio não reexecuta o pedido sem controle; o tratador de falha grava o aviso de erro |
| Cartão confirmado uma vez só | `RecordManagement.confirm` (`FOR UPDATE`, `state` diferente de `pending` devolve o que já foi feito) | Clique duplo ou reenvio não grava de novo |
| Conhecimento confirmado na mesma transação da resposta | `finish_knowledge_run` | Memória ou treinamento não é salvo sem a resposta, nem duas vezes |
| Envio da Twilio reivindicado e conciliado | `twilio.claim_outbound`, `pending_reconciliation`, `twilio.sync` | Uma mensagem é reivindicada uma vez; o estado no provedor é conciliado depois |
| Peças com id da geração como id do job | fila `edict-pleadings` | Uma geração não entra duas vezes na fila |
| Manutenção com espera exponencial | jobs de limpeza (`attempts:3`, `exponential`, 5 s) | Já existe o padrão de backoff no projeto |
| Uso de IA por chamada, com o pedido | `ai.usage` (`requestId`) | Dá para ver quantas chamadas e quanto custou cada pedido |

## O que falta

1. **Nenhuma nova tentativa para os pedidos da Sophia** (`attempts:1`). Uma queda passageira do banco ou do provedor vira falha para a pessoa. Foi o que aconteceu às 18:28 de 22/12/2026.
2. **O `prepare_run` não sabe quem começou o pedido.** Se ele gravar o prazo e a resposta se perder no caminho, uma segunda tentativa recebe `run_already_started`, como se fosse outro processo.
3. **Arquivos guardados na pasta do cliente durante um pedido não são idempotentes.** `plan_client_document` cria um id novo a cada chamada; repetir o passo duplicaria arquivo e registro.
4. **Pedido interrompido só é encerrado quando chega outro na mesma conversa** (`claim_request_slot`). Sem varredura, ele fica pendente até a pessoa mandar outra mensagem.
5. **Chamadas aos provedores sem nova tentativa** (`maxRetries:0` em OpenAI, Anthropic e local). Um 429 ou 503 passageiro derruba o pedido inteiro.

## Respostas às cinco perguntas

**1. Respostas e gravações duplicadas.** A resposta já é única por pedido (chave única). Para os efeitos colaterais, a regra proposta é: **ids derivados do pedido, não sorteados.** Arquivo guardado na pasta = id determinístico (pedido + anexo + destino), com `ON CONFLICT DO NOTHING` no banco e a mesma chave no Backblaze; repetir sobrescreve o mesmo objeto. O `prepare_run` passa a receber um **token da tentativa**: o mesmo token reabre o pedido, outro token é recusado.

**2. O que pode ser repetido com segurança.**

| Pode repetir | Não pode repetir sem cuidado |
|---|---|
| Leituras (consultas, contexto, contagens) | Chamada de modelo já concluída (custo dobra) |
| `register_run`, `finish_run`, `fail_run`, `cancel_run` (já idempotentes ou com chave única) | Envio de WhatsApp (efeito externo, sem chave de idempotência no provedor) |
| Confirmação de cartão | Arquivo guardado na pasta (hoje cria id novo) |
| Enfileirar peça (id da geração) | Gravação do trace (agora tratada: `23505` = já gravado) |
| `prepare_run` **com token da tentativa** (proposto) | `prepare_run` sem token (hoje recusa) |

**3. Cobranças duplicadas dos provedores.** OpenAI e Anthropic não oferecem chave de idempotência nas chamadas de geração, então a proteção tem que ser nossa:

- **Repetir a gravação, não o raciocínio.** Se o modelo já respondeu e a falha foi ao gravar (`finish_run`), tenta de novo só a gravação, com a mesma resposta em memória.
- **Nova tentativa do pedido inteiro só quando nenhum modelo foi chamado** (falha no `prepare_run` ou antes). O job registra a fase em que está (`preparing`, `model`, `finishing`); a decisão de repetir olha a fase.
- **Nova tentativa por chamada, só no provedor e só para 429, 5xx e conexão recusada.** Tempo esgotado depois de enviado não se repete, porque o provedor pode ter processado e cobrado.
- **Painel:** `ai.usage` já tem o pedido; um alerta para pedido com tentativas repetidas ou custo acima do normal mostra cobrança duplicada.

**4. Recuperar pedidos interrompidos.**

- **Varredura na manutenção** (a cada minuto): pedido com prazo vencido e sem resposta recebe `fail_run` com aviso de interrupção e entra em `failures`, sem esperar outra mensagem.
- **Reenvio automático só para quem caiu antes do modelo:** quando o worker cai, o job travado vira falha (`maxStalledCount:0`). Se a fase registrada for anterior à primeira chamada de modelo, a varredura reenfileira com o mesmo `requestId` e um token novo; se não, avisa a pessoa, como hoje.
- **Documentos:** a leitura de autos já guarda etapas (`TreatmentCheckpoints`); estender o mesmo padrão ao preparo de lotes evita refazer páginas já lidas.

**5. Novas tentativas com espera exponencial.**

| Onde | Política proposta |
|---|---|
| Banco, nas bordas do pedido (`prepare_run`, `finish_run`, `fail_run`) | Até 3 tentativas, 0,5 s, 1 s e 2 s, com variação aleatória; só para erros passageiros (`57014`, `08*`, `40001`, `40P01`, conexão caída), a mesma lista do trace |
| Provedor de IA, por chamada | Até 2 novas tentativas, 1 s e 3 s, com variação; respeitar `retry-after` do 429; nunca depois de tempo esgotado com envio feito |
| Pedido inteiro (fila) | No máximo 1 nova tentativa, só se a fase for anterior ao modelo; espera de 5 s |
| WhatsApp | Sem nova tentativa cega: consultar o estado pelo SID guardado antes de reenviar |

Tudo dentro do prazo do pedido (`run_until`): uma nova tentativa nunca estende o prazo sozinha.

## Proposta em fases

1. **Bordas do banco:** espera exponencial em `prepare_run`, `finish_run` e `fail_run`; `finish_run` repetido que encontra a própria resposta conta como sucesso.
2. **Token da tentativa no `prepare_run`** (DDL em `sophia.messages`) e registro da fase no job.
3. **Varredura de pedidos vencidos** e reenvio automático só antes do modelo.
4. **Novas tentativas no provedor** (429 e 5xx), com o limite de tempo do pedido.
5. **Ids determinísticos para arquivos guardados durante um pedido.**
6. **Evals de resiliência:** derrubar a sessão ou simular 503 durante um caso, como no `check-database-resilience.mjs`, e conferir que não há resposta, arquivo ou cobrança duplicados.

## Decisões do usuário (22/12/2026)

- **DDL aprovada** para o token da tentativa (fase 2).
- **Novas tentativas silenciosas**, com aviso à pessoa depois de 5 s de espera adicional.
- **Custos:** não gerar cobrança extra quando houver dúvida se o provedor já processou o pedido anterior.
- **Erros 5xx:** avaliar um a um, porque podem acontecer depois que o provedor processou.
- Avançar fase a fase, validando cada uma antes da próxima.

## Fase 1 — implementada

`src/retry.ts` (`withRetry`, `transientDatabaseError`) e `Conversations.rpc`: `register_*`, `prepare_run`, `finish_run`, `finish_knowledge_run`, `fail_run` e `get_run_result` têm até 3 novas tentativas, com espera de 0,5 s, 1 s e 2 s e variação aleatória (`retryDelaysMs`), só para erros passageiros. Recusas (permissão, regra, conflito) não se repetem. Um `finish_run` repetido que recebe `run_not_pending` confere a resposta guardada: se é a mesma, conta como sucesso; se não, falha. Sem repetição, `run_not_pending` continua sendo a recusa de sempre. A espera própria fica perto de 4 s, silenciosa.

Validação: `tests/retry.test.mjs` e `scripts/check-run-retry.mjs`, que trava a conversa pela conexão administrativa por 6,5 s. O `prepare_run` estourou o limite de 5 s (`57014`), tentou de novo sozinho e o pedido foi concluído (7,4 s no total, a maior parte esperando a trava).

Limite que ficou para a fase 2: se o `prepare_run` gravou e só a resposta se perdeu, a nova tentativa ainda recebia `run_already_started`. (Correção: `fail_run` e `cancel_run` já só registram o evento quando a resposta é de fato inserida, e `fail_run` registra em `failures`, não em `audit`; não havia duplicação de evento.)

**Ressalva do usuário para o aviso de espera (fase 3):** contar o tempo adicional total, incluindo os tempos limite do banco, e não só os intervalos entre tentativas. Exemplo medido: a trava de 6,5 s gerou 7,4 s no total, com só cerca de 0,5 s de espera entre tentativas.

## Fase 2 — implementada

DDL aprovada: `sophia.messages.run_attempt` (uuid, só na mensagem da pessoa). `prepare_run` recebe `p_attempt`: o mesmo token com o prazo vivo reabre o pedido sem gravar de novo o prazo nem o evento `sophia.started`; outro token recebe `run_already_started`. `require_running`, `finish_run` e `finish_knowledge_run` recebem `p_attempt`, e só a tentativa dona conclui. Os parâmetros novos têm padrão NULL, então o backend anterior continuou funcionando durante a troca. Antes de aplicar, conferi que o corpo das quatro funções no banco era idêntico ao do arquivo versionado. O `AgentRuntime` cria um token por execução e o passa à abertura e à conclusão.

Validação no banco real (`scripts/check-run-attempt.mjs`, Usuária de Avaliação, 13 conferências): abertura com a confirmação perdida depois do commit (reabre com o mesmo token, 1 `sophia.started`); outro token recusado; duas aberturas simultâneas (só uma passa, 1 evento); conclusão com a confirmação perdida (reconhecida, 1 resposta, 1 `sophia.completed`); duas conclusões simultâneas (1 resposta, 1 evento); conclusão de outra tentativa recusada; duas falhas simultâneas (1 resposta de erro, 1 ocorrência em `failures`). Achado: o `fail_run` do arquivo versionado estava desatualizado (ainda gravava em `audit`); o arquivo foi alinhado ao banco.

## Fase 3 — implementada (23/12/2026)

Requisitos do usuário: registrar de forma persistente o início da chamada ao modelo antes de enviá-la; duas varreduras simultâneas nunca recuperam o mesmo pedido; pedido cancelado nunca é reativado; no máximo uma nova tentativa; aviso depois de 5 s de espera extra total, contando a tentativa que falhou.

- **Banco** (DDL, em `sophia.messages`, só na mensagem da pessoa): `run_started_at` (início da primeira tentativa), `model_started_at` (marca antes do modelo) e `retried_at` (a nova tentativa já concedida).
  - `sophia.mark_model_started`: grava a marca pela tentativa dona, com o prazo vivo e sem resposta; senão, `run_not_pending`.
  - `sophia.claim_retry`: concede a única nova tentativa só sem resposta (concluído, falho ou cancelado não volta), sem marca do modelo e sem reenvio anterior. Libera prazo e token e grava `sophia.retried` na auditoria. Só quem concede recebe `true`: a trava da conversa ordena chamadas simultâneas, e uma repetição recebe `false` (se a confirmação se perder, o pedido falha, sem duplicar). Se a primeira tentativa falhou antes de abrir, a espera extra passa a contar do registro do pedido.
  - `sophia.sweep_expired_runs`: pega os pedidos de prazo vencido e sem resposta com `FOR UPDATE SKIP LOCKED` e muda o estado na mesma transação. Reenviável: libera para a nova tentativa; senão: `fail_run` com `run_expired`.
  - `prepare_run` devolve `retry` (`retriedAt` e `extraSince`) e grava `run_started_at`. `fail_run` ganhou `p_attempt`: uma tentativa que perdeu o pedido para outra não grava falha por cima dela.
- **Portão do modelo** (`src/run-gate.ts`): o `ModelRouter` grava a marca antes da primeira chamada de modelo ou de embeddings do pedido, uma vez só, mesmo com chamadas simultâneas. Se não grava, o modelo não é chamado. Fora de um pedido (peças, fichas), passa direto.
- **Runtime:** numa falha passageira do banco antes do modelo (`unavailable`, `database_statement_timeout`, `database_session_capacity`), pede a nova tentativa em vez de gravar a falha e termina com `run_retry`. Só para chat e voz; o tratamento de documentos em segundo plano fica como antes.
- **Worker:** a nova tentativa acontece **dentro do próprio job** (`run_retry` ou falha passageira na abertura), depois de 2 s (`retryDelayMs`), com o estágio `retrying` e `extraSince`; assim o cliente nunca vê o pedido como falho no meio. Só o job travado (processo morto) volta para a fila pelo tratador (`job.retry`), na hora; a fila o mostra como aguardando por até 15 s (`stalledGraceMs`) enquanto o tratador decide. A numeração do andamento continua a do job. Se outro caminho já devolveu o job, não se grava falha.
- **Varredura** (`sophia.sweep`, a cada 60 s, até 20 pedidos): reenvia o job que falhou e encerra o pedido cujo job sumiu.
- **Aviso:** o desktop mostra um toast ("Está demorando mais que o normal. Já estou tentando de novo.") uma vez por pedido, quando a espera extra (desde o início da tentativa que falhou) passa de 5 s.

**Validação:**
- `tests/run-gate.test.mjs`: marca antes do modelo, uma vez para chamadas simultâneas; marca recusada impede a chamada.
- `scripts/check-run-recovery.mjs` (banco real, Usuária de Avaliação, sem modelo, 17 conferências): uma nova tentativa só antes da marca e nenhuma depois; a tentativa velha não chama o modelo, não grava falha e não conclui; o cancelado não volta; duas varreduras simultâneas pegam cada pedido uma vez; dois pedidos de nova tentativa simultâneos geram um único `sophia.retried`.
- **Ponta a ponta com o worker real** (23/12/2026, `scripts/submit-and-wait.mjs` no container e a trava pela conexão administrativa): com a conversa travada por 27 s, a fase 1 absorveu a falha sozinha (a quarta tentativa passou). Com 40 s, a abertura esgotou a fase 1, e a fase 3 concedeu a nova tentativa dentro do job. Estágios vistos pelo cliente: preparando → tentando de novo → respondendo → concluído, sem "falhou" no meio. Resultado: 1 resposta, 1 `sophia.started`, 1 `sophia.retried`, 1 `sophia.completed` e 1 chamada de modelo, feita depois do reenvio.
- O teste mostrou dois problemas, corrigidos antes do fim: o cliente via o job como falho entre a falha e o reenvio (agora a nova tentativa é dentro do job), e o `claim_retry` idempotente permitiria uma terceira tentativa se a segunda falhasse antes de abrir (agora só quem concede recebe `true`).

