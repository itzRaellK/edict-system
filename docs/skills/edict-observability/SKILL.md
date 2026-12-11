---
name: edict-observability
description: Padrão do Edict para falhas, logs, trilha de auditoria e rastros, igual no backend, no worker e em todo cliente (desktop, web, mobile). Use antes de capturar um erro, registrar um evento, criar uma integração, uma rota, um job, uma tela ou um cliente novo.
---

# Falhas, logs, auditoria e rastros no Edict

Use no projeto identificado por `edict-backend` e `edict-desktop-app`. Esta skill define **onde** cada coisa é registrada e **como**. Ela não autoriza DDL; para banco, siga também [edict-database-mirrors](../edict-database-mirrors/SKILL.md). O plano de adoção e o estado de cada parte estão em [padrão de falhas e observabilidade](../../plans/padrao-de-falhas-e-observabilidade.md).

**Estado em 11/12/2026:** aplicado por inteiro: módulo único, captura global, schema `failures` (issues e ocorrências, 90 dias), Auditoria em duas abas, correlação por `traceparent`, pacote de cliente (`edict-desktop-app/shared/failures.ts`) e o `audit_inspector` da Sophia. Os `*.failed` gravados em `audit.events` antes da troca ficam lá, imutáveis, fora da aba Movimentações.

## As quatro camadas: cada registro tem um lugar só

| Camada | Responde | Onde | Vida |
| --- | --- | --- | --- |
| **Trilha de auditoria** | Quem fez o quê, quando, e o que estava escrito | `audit.events` (+ `audit.event_snapshots`) | Eventos para sempre; fotos 90 dias |
| **Falhas** | O que quebrou, onde, quantas vezes, desde quando | schema `failures` (`issues` agrupadas + `occurrences`) | Issues para sempre; ocorrências 90 dias |
| **Rastros** | Como um pedido da Sophia andou (modelo, subagentes, ferramentas) | schema `traces` | 30 dias, e some com a conversa |
| **Logs operacionais** | O que o processo está fazendo agora | stdout em JSON (Docker) | Curta, do Docker |

Regras que decidem a camada:

- **Movimentação de dado ou ação relevante** (criar, alterar, excluir, ligar um pod, publicar) → auditoria. Nunca grave falha de diagnóstico no audit: a trilha de auditoria é separada dos logs de diagnóstico (OWASP).
- **Algo deu errado** (exceção, recusa de serviço externo, item recusado, timeout, erro de tela) → falhas.
- **Passo a passo de um pedido** → rastro. A falha de um passo vira também uma ocorrência em falhas (a mais profunda), porque o rastro é apagado.
- **Andamento técnico** (tempo, fila, aquecimento) → log. Log não substitui falha: se precisa ser consultado depois, é falha ou auditoria.

## Falhas: uma API, em qualquer parte

O módulo único é `edict-backend/src/failures.ts`. Não crie captura de erro por rota, tela, job ou integração.

| Situação | Use |
| --- | --- |
| Uma falha conhecida, com o banco à mão (inclusive dentro de uma transação) | `recordFailure(db, failure)` / `recordFailures(db, [...])` |
| De qualquer ponto do processo, sem o banco à mão | `reportFailure(failure)` |
| Tarefa em segundo plano (fire-and-forget) | `guard(promise, 'Onde · o quê', actorId)` |
| Erro lançado, para extrair código e detalhe | `describeError(error)` |
| Serviço externo recusou | lance `ServiceError(code, status, detail)`; o `detail` diz o que o serviço respondeu |

Forma de uma falha (`Failure`): `origin` (`request`, `tool`, `record`, `job`, `task`, `process`, `client`), `code` (snake_case; o resto vira `other`), `where` (nomes legíveis: rota em padrão, caminho de ferramentas, job, tela, canal), `actorId` (sem pessoa: o Edict), `correlationId` (o pedido de ponta a ponta) e `detail`.

Já capturado de forma global, sem código novo: requisição da API que falha (error handler único), ferramenta e subagente que falham num pedido da Sophia (pelo rastro), item recusado ao confirmar cadastro, jobs do worker, erros não tratados da API e do worker, e no cliente: erros da tela, do processo principal e **toda chamada da ponte** que lança ou responde `unavailable`/`failed`.

## O que nunca entra

Nem em falha, nem em log, nem em evento: texto de conversa, conteúdo de documento, credencial, chave, token, senha, CPF/CNPJ/RG, telefone, e-mail, endereço com senha. A limpeza única (`scrubFailureText`) remove endereços, números longos, e-mails e caminhos, mas **quem chama escolhe o que manda**: mande nomes e códigos, não dados. Stack só as primeiras linhas, com nome de arquivo e sem caminho.

## Nomes

- Código de erro: `snake_case`, curto e estável (`provider_unavailable`, `gpu_unavailable`, `record_refused`). Ele forma a impressão digital da issue; não ponha ids ou números nele.
- `where`: nomes, nunca valores. Rota em padrão (`POST /v1/runpod/pods/:id/start`), caminho de ferramentas (`record_management › client_convert`), canal da ponte (`runpod:start`), tela (`#/integracoes/runpod`).
- Evento de auditoria: `<schema>.<ação>` (`runpod.pod_start`), com autor; sem pessoa na sessão, o autor é `edict` e aparece como "Edict" (nunca "Sistema").
- Atributos de erro seguem os nomes do OpenTelemetry quando gravados em colunas: `error.type` (código), `exception.type`, `exception.message`, `exception.stacktrace`.

## Correlação de ponta a ponta

Um pedido tem um id do começo ao fim (32 hex, o trace id do W3C `traceparent`): o cliente gera e envia; a API o adota como id da requisição e o devolve em `x-correlation-id`; um pedido da Sophia usa o próprio id (UUID sem hífens). Toda falha daquele pedido o carrega, e o detalhe da falha mostra as outras do mesmo pedido. Assim a falha da tela, a da API e a do rastro se ligam, em vez de parecerem duplicadas.

## Clientes: desktop, web e mobile da mesma forma

Todo cliente cumpre o mesmo contrato, com o mesmo pacote de cliente (`edict-desktop-app/shared/failures.ts`, sem dependência de plataforma: `FailureReporter`, `newTraceId`/`traceparentOf`, `installFailureCapture`, `reactFailureOptions`, `failureFetch`; web e mobile reaproveitam o mesmo arquivo, sem pacote separado):

1. Captura global na **entrada**, nunca por tela: erros da página, promessas não tratadas e erros do React (`onUncaughtError`/`onCaughtError` do `createRoot`).
2. Captura global no **ponto único de saída para o backend**: no desktop é o registro dos canais IPC (`main.cts`, que guarda o id do pedido em `callTrace` e o `backendFetch` envia); na web e no mobile é `failureFetch`, que embrulha o cliente HTTP único. Lançou ou respondeu `unavailable`/`failed` → falha. `validation`, `denied` e `not_found` são respostas esperadas.
3. Envio por `POST /v1/failures` (aceita sem sessão, como a tela de login), com `traceparent`, limite de repetição no cliente (mesma falha uma vez por minuto, no máximo 30 por minuto) e o lugar (`screen`, `main`, `bridge`, ou o equivalente do cliente).
4. Mensagem para a pessoa continua no toaster global; a falha registrada nunca aparece na tela com detalhe técnico.

## Processo que quebra

Erro não tratado na API ou no worker: registra e **deixa o processo cair**, como o Node faria; o Docker reinicia. Não é seguro continuar depois de um erro não tratado. Já está em `captureProcessFailures`. No cliente, registra e mantém a janela.

## Checklist para algo novo

- Integração nova: o serviço recusou → `ServiceError` com `detail`. Ação relevante (ligar, publicar, cobrar) → evento de auditoria com autor.
- Rota nova: nada a fazer para falhas (error handler único). Movimentação de dado → auditoria pelo trigger `audit.log_change()`.
- Job ou tarefa nova: rode por `guard()` ou deixe o job falhar (o worker registra).
- Tela ou cliente novo: nada a fazer além do contrato acima; não criar `try/catch` que só engole erro.
- Novo dado sensível: confira que ele não chega a `where`, `code` ou `detail`.
- Mudou o padrão: atualize esta skill, o plano e o `AGENTS.md`.
