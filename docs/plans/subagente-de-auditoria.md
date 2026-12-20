# Plano: subagente de auditoria e erros com detalhe

Proposta registrada em 11/12/2026, a pedido do usuário. **Parte 1 implementada em 11/12/2026** (erros com detalhe); partes 2 e 3 pendentes.

## Objetivo

A Sophia responde perguntas sobre o que está acontecendo na aplicação, usando o schema `audit`: quem fez o quê e quando, o que estava escrito num registro, quais erros aconteceram. Um subagente próprio, só de leitura, cuida disso. Ele só trabalha quando alguém pergunta: não há vigilância contínua nem alertas automáticos.

A página Auditoria continua só para acompanhar eventos (cards, gráfico, tabela e modal). O controle do pod de GPU vai para Configurações (ver `controle-dos-pods.md`).

## 1. Erros com detalhe (pré-requisito)

Hoje uma falha não diz qual foi o erro:

- `sophia.fail_run` grava o evento `sophia.failed` com as notas vazias; o código do erro nunca chega ao audit.
- Quando uma ferramenta ou um subagente falha dentro de um pedido (por exemplo, a conversão de lead pela voz), o pedido não falha: o erro volta para a Sophia, que avisa a pessoa. O detalhe fica só nos traces, e na voz eles são apagados com a conversa.

Mudanças propostas:

- **`sophia.fail_run`** recebe o código do erro (`provider_unavailable`, `access_denied`, `run_timeout`...) e o grava nas notas do evento. Muda a assinatura da função (DDL, com autorização).
- **Evento `sophia.tool_failed`**, gravado pelo backend quando uma ferramenta ou um subagente falha: nome da ferramenta, código do erro e o pedido. Sem conteúdo da conversa. Origem `backend.sophia_runs`; a política de inserção do `edict_backend` no audit precisa aceitar o novo tipo.

Como ficou: `fail_run` ganhou `p_code` (aplicado no Supabase). Em vez de um evento só, são dois, ambos com ação "Falha" na Auditoria (terminam em `.failed`): `sophia.tool.failed` (ferramenta ou subagente que falhou, gravado a partir do rastro do pedido) e `sophia.record.failed` (item recusado ao confirmar um cadastro, como a conversão de lead, que não falha o pedido). Nenhuma mudança de política foi necessária: a origem `backend.sophia_runs` já aceitava novos tipos. Falhas de requisição da API já iam para `backend.request.failed`.

Depois, a pedido do usuário, tudo isso virou um **registro global de falhas** reutilizável em qualquer parte (`edict-backend/src/failures.ts`), que também capta jobs do worker, tarefas em segundo plano, erros não tratados e o desktop inteiro (tela, processo principal e cada chamada da ponte). O `audit_inspector` lê todos esses eventos pela mesma view.

## 2. Subagente `audit_inspector`

**Desde 20/12/2026 é o Agente Inspetor de Auditoria**, sem IA própria: a Sophia escolhe a consulta e explica o que aconteceu. A ferramenta passou a se chamar `audit_query`, com filtro por tipo de ação e aviso quando a busca por texto vem vazia. **Aplicado em 11/12/2026** como ferramenta de leitura (`edict-backend/src/audit-inspector.ts`), no molde do `context_manager`: uma ferramenta com quatro perguntas (`overview`, `events`, `record_history`, `failures`), montada em código, sem chamada de modelo, na sessão de quem pergunta. Movimentações vêm de `audit`; falhas, do schema `failures`. RPC nova `audit.event_breakdown` (por origem e por pessoa). A tabela abaixo era a proposta.

Só leitura, na sessão de quem pergunta (`users.session_access`). Ferramentas tipadas:

| Ferramenta | Responde | Fonte |
| --- | --- | --- |
| `audit_overview` | Resumo de um período: total de movimentações, erros, origens e pessoas com mais movimento | RPC `audit.event_counts` e nova RPC `audit.event_breakdown` (contagens por origem e por pessoa) |
| `audit_events` | Lista de eventos com filtros (período, movimentação, origem, pessoa, texto livre), até 20 por vez | View `audit.events_overview` |
| `audit_record_history` | A história de um registro, pelo nome ou pelo ID, com a foto de cada momento ("o João alterou o cliente X; antes estava escrito isso") | Views `audit.events_overview` e `audit.event_snapshots_overview` |
| `audit_failures` | Falhas do período, com o código e a ferramenta de cada uma | View `audit.events_overview`, filtrada por `failed` e `tool_failed` |

Regras:

- Contagens por RPC; listas pelas views, paginadas no servidor (decisão do usuário).
- Período padrão: o mês atual, em horário de Brasília. Listas limitadas a 20, com a contagem real e a completude explícita.
- As fotos têm 90 dias; fora desse prazo, a resposta diz que a cópia não existe mais, sem inventar.
- Os textos das fotos vão ao modelo pela pseudonimização do provedor (números pessoais como marcadores).
- Na Sophia, entra no catálogo de subagentes como o `context_manager`, descrito para perguntas sobre movimentações, histórico de registros e erros.

## 3. Subagente de registros

O subagente de cadastros (`record_management`, contrato universal) já cuida de leads, clientes, movimentações e demandas, inclusive a conversão de lead em cliente. O pedido do usuário é concentrar nele toda a gestão de registros da aplicação.

- **Primeiro:** achar o erro da conversão de lead. Voz e chat escrito são o mesmo fluxo (a voz só fala a resposta), então nada é exclusivo de um modo nem depende de reproduzir pelo outro (correção do usuário em 11/12/2026). Com o `sophia.tool_failed` da parte 1 gravado no audit, que não é apagado com a conversa de voz, a falha fica visível venha de onde vier.
- **Depois:** acrescentar ao contrato universal os cadastros que ainda faltam (processos, origens, catálogos), cada um só declarando a sua `EntityDefinition`.
- O tratamento de documentos continua no subagente próprio (`document_prepare`): é um fluxo pesado e diferente de cadastro.

## Ordem

1. Erros com detalhe (DDL de `fail_run` e `tool_failed`).
2. RPC `audit.event_breakdown` e o subagente `audit_inspector`.
3. Conversão de lead pela voz e consolidação do subagente de registros.
