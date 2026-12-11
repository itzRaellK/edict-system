# Plano: padrão de falhas e observabilidade

Proposta registrada em 11/12/2026, a pedido do usuário. **Todas as etapas aplicadas em 11/12/2026**: schema `failures`, gravação nele, `sophia.failed` pelo registro único, correlação por `traceparent` (cliente gera, API adota como id da requisição e devolve em `x-correlation-id`; ids de pedidos da Sophia normalizados para 32 hex), pacote de cliente em `edict-desktop-app/shared/failures.ts` (sem dependência de plataforma; web e mobile reaproveitam o mesmo arquivo, sem pacote separado, pela regra de não criar pacote shared por rotina), aba Falhas com "no mesmo pedido, também falhou", `audit_inspector` (ferramenta de leitura da Sophia, sem chamada de modelo) e retenção de 90 dias. Decisões do usuário: separar auditoria e falhas, duas abas na Auditoria, `failures` como exceção às colunas universais, retenção de 90 dias. O padrão em si está na skill [edict-observability](../skills/edict-observability/SKILL.md); este plano diz como chegar nele. Objetivo: desktop, web e mobile tratados da mesma forma, e cada tipo de registro no seu lugar.

## Referências

- **OWASP** ([Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html), [Top 10 2025 A09](https://owasp.org/Top10/2025/A09%5F2025-Security%5FLogging%5Fand%5FAlerting%5FFailures/), [ASVS V7](https://github.com/OWASP/ASVS/blob/master/4.0/en/0x15-V7-Error-Logging.md)): trilha de auditoria só por acréscimo e separada dos logs de diagnóstico; não registrar dados sensíveis.
- **Rastreamento de erros** ([Sentry, agrupamento](https://docs.sentry.io/product/issues/grouping-and-fingerprints/)): cada ocorrência agrupada numa issue por impressão digital, com contagem e estado.
- **OpenTelemetry** ([exceções](https://opentelemetry.io/docs/specs/semconv/exceptions/exceptions-spans), [como erros são registrados](https://opentelemetry.io/blog/2024/otel-errors/)): nomes `error.type`, `exception.type`, `exception.message`, `exception.stacktrace`; correlação por trace id entre serviços.
- **Node**: depois de um erro não tratado, registrar e encerrar; um gerenciador reinicia.

## Onde estamos (11/12/2026)

Já no padrão:

- Módulo único `edict-backend/src/failures.ts` (`recordFailure`, `reportFailure`, `guard`, `describeError`, limpeza e nomes).
- Captura global: error handler da API, rastro dos pedidos (ferramentas e subagentes), cadastro recusado, jobs do worker, erros não tratados (registra e deixa cair), desktop inteiro (tela, processo principal e cada chamada da ponte) por `POST /v1/failures`.
- `audit.events` como trilha de quem fez o quê, com autor `edict` sem pessoa.

Divergências:

1. **Falhas na trilha de auditoria.** Hoje vão para `audit.events`, imutável e eterno: um laço de erro vira milhares de linhas para sempre, sem como marcar resolvido, misturando diagnóstico com auditoria.
2. **Sem agrupamento.** Não há "este erro, 214 vezes desde terça", nem estado.
3. **Sem correlação de ponta a ponta.** A falha da tela e a da API do mesmo pedido não se ligam; parecem duplicadas.
4. **Campos fora dos nomes do OpenTelemetry**: tudo vai num texto de notas.
5. **Contrato de cliente só no desktop.** Web e mobile ainda não existem; o contrato precisa estar escrito e num módulo compartilhado antes deles.
6. **`sophia.failed` grava pela função do banco** (`sophia.fail_run`), à parte do módulo único.
7. **Processo principal do desktop**: um erro sem tratamento pode encerrar antes do envio.

## Etapas

1. **Schema `failures`** (exige decisão e DDL): `issues` e `occurrences` como em [failures/readme.md](../database/supabase/failures/readme.md), função de escrita restrita ao `edict_backend`, views e contagens. Terceira exceção às colunas universais, a confirmar.
2. **`failures.ts` grava no schema novo** em vez de `audit.events`. Quem chama não muda. A impressão digital vem de `origin` + `where` + `code`; os campos `exception.*` passam a colunas. A política do audit volta a aceitar do backend só os eventos de auditoria (sai `requests`, `jobs`, `desktop`); os `*.failed` já gravados em `audit.events` ficam como histórico imutável.
3. **`sophia.failed`** deixa de ser gravado pela `sophia.fail_run`: a função só grava a resposta de falha, e o backend registra a falha pelo módulo único (origem `job`, com o código).
4. **Correlação**: o cliente gera o id do pedido e o manda em `traceparent`; a API o adota como id do pedido; worker, rastro, falhas e eventos o carregam. A falha da tela e a da API passam a ser a mesma história.
5. **Contrato de cliente compartilhado**: o módulo `shared/failures.ts` vira o pacote comum de clientes (captura da página e do React, envio com limite de repetição, `traceparent`), e o ponto único de saída de cada cliente o usa: IPC no desktop, cliente HTTP na web e no mobile. O `POST /v1/failures` passa a aceitar `client` (`desktop`, `web`, `mobile`) e `app_version`.
6. **Aba Falhas na Auditoria**: issues agrupadas (contagem, última vez, estado), detalhe com as ocorrências e o pedido ligado; marcar resolvida ou ignorada. Mesmos componentes globais (faixa de números, tabela, modal).
7. **`audit_inspector`** passa a ler `failures` para "o que deu errado", e `audit` para "quem fez o quê".
8. **Retenção**: ocorrências 90 dias pela limpeza diária, com evento de purga em `audit`; issues ficam.

## Decisões

- Schema `failures` e exceção às colunas universais: aceitas (11/12/2026).
- Retenção das ocorrências: 90 dias; issues ficam.
- Ligar e desligar pod continuam na trilha de auditoria (ações, não falhas).
- Eventos de segurança (login recusado, acesso negado), quando captados, vão para a auditoria.
