# Plano: tempo de cada ação

Proposta registrada em 09/12/2026, a pedido do usuário. **Primeira parte implementada em 10/12/2026** (ver o fim do documento).

## Objetivo

Saber quanto tempo levou cada ação: uma resposta da Sophia no chat, um tratamento de documentos, uma leitura de pasta, uma conversa por voz. Guarda-se e mostra-se **só o tempo**, sem valor em dinheiro (decisão do usuário em 09/12/2026).

## Formato

- Tempo legível, sem casas decimais: `1 s`, `35 s`, `1 min 20 s`, `5 min 25 s`, `1 h 2 min`.
- Abaixo de 1 segundo, mostra `1 s`.

## Interface

- **Abaixo da mensagem da Sophia:** o tempo fica discreto, na mesma linha das ações da mensagem (ao lado do botão de copiar), no tom de texto secundário do tema.
- **Pedido que falhou:** mostra o tempo até a falha, no mesmo lugar.
- **Painel de envios e tratamentos:** o tempo aparece em cada tarefa ao concluir.
- Nada de tempo correndo na tela enquanto a ação acontece; o andamento continua com os sinais que já existem.

## O que já existe

- **Traces da Sophia (`traces.runs` e `traces.steps`):** guardam início e fim de cada pedido e a duração de cada passo (`duration_ms`). O tempo da resposta é `finished_at - started_at` do pedido.
- **Worker:** registra no log as fases de cada pedido (`run.timing`: preparo, documentos, fluxo, total).

## O que falta

| Ação | Onde medir |
| --- | --- |
| Resposta da Sophia (chat e voz) | `traces.runs`, entregue junto da mensagem |
| Leitura de anexo | já incluída no tempo do pedido |
| Tratar e salvar | tarefa do worker, do início ao fim |
| Leitura de documento sob demanda | a leitura, dentro do pedido que a causou |

O tempo da mensagem precisa chegar ao desktop junto do histórico, para que respostas antigas também o mostrem.

## Implementado (10/12/2026)

- **Resposta da Sophia:** o tempo aparece ao lado do botão de copiar, em texto discreto (`--color-text-muted`, `--font-caption`). Vem da diferença entre o horário da mensagem da pessoa e o da resposta, com o mesmo `requestId`. A resposta é gravada ao terminar (`finish_run`, `fail_run`, `cancel_run`), então conta fila, leitura e resposta, inclusive em pedidos que falharam. Sem coluna nova: o histórico já traz `createdAt` de cada mensagem, e as mensagens da sessão guardam o horário local.
- **Painel de envios e tratamentos:** cada item guarda o início e o fim (`startedAt`, `finishedAt`) e mostra o tempo ao concluir ou falhar.
- **Formato:** `elapsedTime` em `shared/sophia-workspace.ts`.
- **Ainda não:** tempo da leitura de documento sob demanda, separado do pedido que a causou.
