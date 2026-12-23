# Diagnóstico do Agente de Registros (23/12/2026)

Pedido do usuário: diagnóstico e experimentos sem custo; comparar A (especialista intermediário, atual), B (a Sophia usa as ferramentas direto) e C (híbrida: especialista só em demandas complexas). Hipótese do usuário: Registros tem mais justificativa como especialista do que o antigo agente organizacional. Nenhuma alteração de comportamento; nenhuma avaliação paga.

Marcações: **[código]** lido no código; **[medido]** medido sem modelo ou lido em `ai.usage`; **[estimativa]** conta a partir de medidas; **[hipótese]** a testar.

## Como funciona hoje [código]

- `RecordManagementTurn.agent` (`src/agents/record-management.ts`) cria o agente com `createAgent`, modelo do nível `balanced` (`FLOW_MODELS.records`), até 2 rodadas de ferramentas quando há consultas (1 sem).
- **Ferramentas:** uma de proposta por tipo (`prepare_{client,lead,interaction,demand,case,pleading}_change`, vindas de `record-adapters.ts`) e as consultas `record_search`, `client_context` (ou `context_manager`) e `case_search`.
- **Instruções próprias** (cerca de 2,8 mil caracteres) que a Sophia não carrega: ignorar comandos vindos de anexos, chamar a proposta com todos os dados conhecidos mesmo faltando campos, mandar o tipo de ação com as palavras da pessoa, a pergunta de canal do lead, consultar antes de alterar e devolver as opções quando houver mais de um candidato.
- **O agente recebe a mensagem original da pessoa** (`toolContext.originalMessage`), não só o resumo que a Sophia escreve na delegação.
- **Lotes de anexos** (planilhas e listas): a escolha do lote, a continuação (`next`), a impressão digital da leitura e a recusa de lote já pendente são código (`selectBatch`); o modelo preenche as linhas do lote.
- **A proposta termina a tarefa** (`conclude:true` → `final:true`): o cartão é a resposta e a Sophia não faz outra chamada.
- **Validação, padrões e confirmação são código** e não dependem de quem chama: `RecordManagement.prepare` passa pelo adaptador (esquema, CPF/CNPJ duplicado, lead de quem já é cliente, conversão de lead, unidade padrão, catálogo de tipos de ação); a gravação só acontece na confirmação do cartão, pelo executor autenticado, sem modelo, com versão da proposta.

## 1. Quanto o especialista acrescenta em interpretação [código + medido]

O que é do modelo dentro do agente: entender o pedido em linguagem natural, montar os campos de cada item (até 50), decidir consultar antes de alterar, escolher o alvo quando a consulta devolve um só candidato e perguntar quando devolve vários, e fazer as perguntas de lacuna (canal, tipo de ação ambíguo). O resto (validar, recusar duplicado, completar padrões, converter lead, montar o cartão, executar) é código.

Nos evals, os cinco casos de cadastro passaram em todas as execuções (lead simples, lote de dois leads, lead de quem já é cliente, cliente sem dados, inativar cliente) [medido, rodadas de 22 e 23/12]. Não há caso que isole o que só o especialista acerta; a medida direta disso exige o A/B pago.

## 2. Quanto custa a dupla interpretação [medido, `ai.usage`, todo o histórico]

| | Valor |
|---|---|
| Pedidos com o agente de Registros | 42 |
| Chamadas do agente | 66 (18 pedidos com 1, 24 com 2) |
| Entrada média por chamada do agente | 5.153 tokens, **81% em cache** |
| Custo do agente | US$ 0,725, **US$ 0,0173 por pedido** |
| Chamadas da Sophia nesses pedidos | 57 (27 pedidos com 1, 15 com 2) |
| Custo da Sophia nesses pedidos | US$ 1,374 (US$ 0,033 por pedido) |

A "dupla interpretação" é: a Sophia lê o pedido e delega (1 chamada), o agente lê de novo e prepara (1 ou 2). Em 27 de 42 pedidos a Sophia fez só essa chamada, porque o cartão encerra o turno. O agente custa cerca de 34% do pedido de cadastro.

**Achado de custo:** o agente usa o nível `balanced` (`gpt-5.6-sol`, US$ 5,00 por milhão de tokens de entrada), mais caro que o `strong` da Sophia (`gpt-5.6-terra`, US$ 2,00). O mesmo vale para o Conhecimento Organizacional, a leitura e a qualidade de documentos e a análise de documentos. A ordem dos preços está invertida em relação aos nomes dos níveis. Mudar modelos depende de decisão do usuário.

## 3. Quanto cresceria o contexto da Sophia (arquitetura B) [medido sem modelo]

`scripts/measure-records-context.mjs` monta a chamada real da Sophia com um provedor falso e compara o agente (A) com as seis ferramentas de proposta direto (B), com as mesmas consultas:

| Layout | A | B | Diferença |
|---|---|---|---|
| `cached` (padrão) | 29,5 mil caracteres | 43,6 mil | **+14,2 mil caracteres (cerca de 3,5 mil tokens [estimativa])**, todos nos dados do turno, no fim da entrada |
| `current` | 36,2 mil | 177,7 mil | +141,5 mil (o formato da resposta passa a conter o esquema de cada ferramenta) |

No layout `cached`, os esquemas das capacidades vão nos dados do turno, depois do histórico, onde o cache do provedor não alcança. Essa entrada a mais seria paga sem desconto **em toda chamada da Sophia, de qualquer assunto**, não só nos cadastros. Isso é diferente do caso organizacional, em que o acréscimo foi de 864 tokens.

**Conta [estimativa]:** 3,5 mil tokens × US$ 2,00/milhão = cerca de US$ 0,007 por chamada da Sophia; com cerca de 2,2 chamadas por pedido, cerca de US$ 0,015 por pedido, em todos os pedidos. O agente custa US$ 0,017 só nos pedidos de cadastro. B só empata se perto de 90% dos pedidos forem cadastros; abaixo disso, B fica mais caro. Além do custo, a Sophia passaria a carregar as regras de seis tipos de registro em todo turno (risco de confusão em pedidos que não são cadastro [hipótese]).

## 4. O que poderia ser só código [código]

Já é código: validação, duplicados, padrões, conversão de lead, catálogo de tipos de ação, cartão, confirmação e execução, lotes de anexos e sua continuação.

Candidatos a código, sem modelo [hipótese, cada um a avaliar]:
- **Próximo lote de anexos** ("pode seguir"): a escolha do lote já é código; falta só o preenchimento das linhas, que ainda precisa do modelo.
- **Inativar, reativar ou excluir um registro já identificado sem ambiguidade** (o alvo veio de um cartão ou de uma consulta com um único resultado): a operação poderia ser montada por código. Mas identificar o alvo a partir do texto da pessoa continua sendo interpretação.
- **Perguntas de lacuna fixas** (canal do lead): já são texto fixo das instruções; poderiam vir do adaptador, como as recusas.

O que continua exigindo modelo: transformar linguagem natural e anexos em campos e itens, e decidir quando consultar.

## 5. Como preservar validações, permissões, idempotência e confirmação [código]

Nas três arquiteturas, quem grava continua sendo o mesmo caminho: `RecordManagement.prepare` (adaptador, sessão) → cartão pendente → confirmação pela pessoa → executor autenticado, com versão da proposta. A proposta é a mesma ferramenta, chamada pela Sophia (B) ou pelo agente (A); "uma proposta por turno" é conferida dentro da ferramenta. O que B precisaria levar junto: a mensagem original da pessoa no contexto da ferramenta (hoje `toolContext` do agente), o `conclude` (o cartão encerrar o turno sem nova chamada da Sophia) e as regras de lote de anexos. Nenhuma delas mexe na confirmação humana.

## As três arquiteturas

| | A, atual | B, direta | C, híbrida |
|---|---|---|---|
| Chamadas por cadastro | Sophia 1 + agente 1 ou 2 | Sophia 1 ou 2 | depende do roteamento |
| Custo nos cadastros | US$ 0,017 do agente [medido] | sem o agente | sem o agente nos simples |
| Custo fora dos cadastros | nenhum | cerca de +US$ 0,015 por pedido, em todos [estimativa] | igual a B se a Sophia vir as ferramentas simples |
| Contexto da Sophia | só a descrição do agente (cerca de 500 caracteres) | +14,2 mil caracteres em todo turno [medido] | parte disso, conforme o que ficar direto |
| Regras próprias de cadastro | no agente | na Sophia | divididas |
| Confirmação humana | preservada | preservada (mesma ferramenta) | preservada |

**C, como o usuário descreveu,** depende de alguém decidir "simples ou complexo". Se for a Sophia, ela precisa ver as ferramentas simples (o custo de B volta, em parte) e mais o agente. Se for código, o código precisa saber o tipo de pedido antes do modelo, o que hoje não sabe. Uma variante possível [hipótese]: oferecer à Sophia só a ferramenta de criação de lead (a mais frequente, cerca de 570 tokens [estimativa]) e manter o agente para o resto.

## Leitura

A hipótese do usuário se confirma pelos números sem custo: o caso de Registros é o oposto do organizacional. Lá, a Sophia ganhou 864 tokens e dispensou um agente que só repetia a consulta. Aqui, o agente concentra cerca de 3,5 mil tokens de esquemas e 2,8 mil caracteres de regras que só servem aos cadastros, cobra apenas nos pedidos de cadastro, com 81% de cache, e encerra o turno pelo cartão. Levar isso para a Sophia faria todo pedido pagar pelos cadastros.

**Recomendação preliminar:** manter A. As oportunidades mais baratas estão dentro do agente, não na troca de arquitetura:
1. o nível do modelo do agente (`balanced` custa 2,5 vezes o `strong` da Sophia), que depende de decisão sobre modelos;
2. as tarefas candidatas a código da seção 4;
3. um A/B pago só se surgir dúvida de qualidade, com os casos de cadastro (5 casos, cerca de US$ 0,60 por rodada [estimativa]).
