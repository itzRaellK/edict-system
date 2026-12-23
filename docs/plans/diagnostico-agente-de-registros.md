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

## Experimento Sol × Terra no Agente de Registros (23/12/2026) [medido]

Autorizado pelo usuário: troca só no Agente de Registros (`FLOW_MODELS.records`, `balanced` → `strong`), 9 casos de cadastro (os 5 existentes e 4 novos: lead incompleto, lead contraditório, cliente duplicado por CPF e atualização de telefone), teto de US$ 2,00, conferência campo a campo dos cartões (omitidos, errados, inventados e campos preenchidos sem a pessoa dizer).

**Incidente de execução:** o script foi disparado duas vezes por engano meu (o primeiro disparo parecia encerrado e continuou rodando). As duas cópias trocaram o modelo e reconstruíram o container uma no meio da outra. Consequências: o gasto real foi **US$ 2,05**, acima do teto de US$ 2,00; os arquivos brutos se sobrescreveram. Recuperação: os 54 pedidos terminaram (os interrompidos foram retomados pela recuperação da fase 3); as respostas foram lidas do banco e **cada pedido foi atribuído ao modelo que de fato atendeu o agente, pelo `ai.usage`**. Resultado: 19 execuções no Sol (2 rodadas completas e 1 caso a mais) e 35 no Terra (3 rodadas completas e uma de 8 casos). Arquivos em `edict-backend/evals/results/2026-12-23-registros-*-bruto.json`.

**Ajuste no avaliador:** o cartão de atualização mostra "antes → depois"; a conferência passou a comparar o valor novo. Antes do ajuste, a atualização reprovava nos dois modelos por falso positivo.

| | Sol (atual) | Terra |
|---|---|---|
| Aprovados (rodadas completas) | **100%** (2 de 2 rodadas) | **37%** (33%, 67% e 11% por rodada) |
| Respostas fora do formato no agente | **0 de 19** | **24 de 35 (69%)** |
| Campos dos cartões que saíram | 26 certos; 0 omitidos, 0 errados, 0 inventados | 13 certos; 0 omitidos, 0 errados, 0 inventados |
| Campos preenchidos sem a pessoa dizer (incompleto, contraditório) | 0 de 4 | 0 de 5 |
| Custo do agente por pedido | US$ 0,0217 | US$ 0,0065 (inclui pedidos que falharam cedo) |
| Tempo mediano do pedido (só os que terminaram) | 13,1 s | 16,3 s |

**Causa das falhas do Terra [medido nos traces]:** depois de receber o resultado da ferramenta de proposta, o Terra pede a mesma ferramenta de novo, em vez de concluir. Nessa fase, o formato da resposta do agente não aceita nova chamada, e o agente recusa a decisão (`invalid_model_response`), o que vira "Não consegui concluir esta resposta" para a pessoa. O Sol conclui corretamente em todos os casos. [hipótese: o formato do agente não é estrito no provedor (o pedido de cada ferramenta é livre), por isso o Terra consegue devolver uma decisão que o formato daquela fase não permite.]

**Leitura:** quando o Terra termina, os cartões saem tão corretos quanto os do Sol, campo a campo. Mas ele falha em 69% das execuções no ciclo de ferramentas do agente e é mais lento nos que terminam. A economia por token não compensa. **Recomendação: manter o Sol no Agente de Registros.** Se a troca voltar a ser considerada, o caminho é primeiro tornar o ciclo do agente tolerante a essa repetição (por exemplo, encerrar quando a ferramenta de proposta já respondeu), o que é mudança de código, e repetir o teste.

## Encerramento determinístico do agente (investigação, 23/12/2026) [código + medido sem modelo]

Pergunta do usuário: se a ferramenta já produziu um cartão válido, por que consultar o modelo de novo para encerrar?

**Com cartão válido, o modelo já não é consultado [código + reprodução].** A ferramenta de proposta devolve `conclude:true` e o laço do agente (`createAgent`, nó `tools` em `src/agents/agent.ts`) encerra na hora, com o cartão como resultado. `scripts/repro-agent-repeat.mjs` (provedor falso) confirma: com cartão, 1 chamada ao modelo, tanto para um modelo que conclui quanto para um que repete a chamada.

**A chamada extra acontece quando a ferramenta não prepara proposta** e devolve uma pergunta (`Nenhuma proposta foi preparada. …`). Aí o laço volta ao modelo para redigir o resultado (2 chamadas). Foi nesse ponto que o Terra falhou: repetiu a mesma chamada da ferramenta com `sourceIds` vazio. O formato daquela fase exige citar a fonte recebida e, sem consultas disponíveis, nem aceita nova chamada; o agente recusa (`invalid_model_response`). A reprodução mostra o mesmo, com e sem consultas.

**As perguntas da ferramenta são de dois tipos [código, `record-contract.ts`]:**
- **para a pessoa:** faltam dados, itens bloqueados (duplicado, cliente existente), opções do catálogo para escolher. O modelo não tem o que corrigir: só repassa;
- **para o agente:** o pedido veio com a forma errada (por exemplo, alvo na criação, ou campos numa inativação). Aqui a segunda rodada serve: o agente corrige e chama de novo.

**Proposta (implementada em 23/12/2026, com a ressalva do usuário no item 4; ver abaixo):**
1. O adaptador marca a pergunta como `para a pessoa` ou `para o agente`.
2. Pergunta para a pessoa encerra o agente por código, com status `clarification` e o texto da ferramenta, sem a segunda chamada (o mesmo caminho do cartão).
3. Pergunta para o agente mantém a rodada de correção.
4. Proteção comum a todos os agentes: a mesma chamada de ferramenta, com o mesmo pedido, repetida no mesmo turno, encerra com o último resultado em vez de falhar.

Efeito esperado: uma chamada de modelo a menos em cada cadastro que termina em pergunta, e o modo de falha do Terra deixa de existir, seja qual for o modelo. Nos 42 pedidos reais com o agente, 24 tiveram 2 chamadas; quantas delas eram perguntas não dá para separar sem os traces (já expirados ou apagados com as conversas). Testável sem custo com provedor falso; o efeito real nos cadastros pede uma rodada paga dos 9 casos.

### Implementação (23/12/2026) [código + testes sem custo]

Decisão do usuário: aprovar os itens 1 a 3; no item 4, não encerrar toda repetição em todos os agentes, porque repetir uma ferramenta pode ser legítimo (estado mudou, dados novos, dependências). Detectar só **repetição sem progresso** e, por enquanto, só no Agente de Registros.

- **Destinatário da pergunta:** `RecordPreparation` ganhou `for:'person'|'agent'` (`src/record-management.ts`). Para a pessoa: dados faltantes ou inválidos (inclusive escolhas do catálogo), itens bloqueados e nenhum item pronto (`record-contract.ts`); nas peças, tipo, anexo, peça em andamento ou mais de uma peça (`pleading-records.ts`). Sem marca vale `agent`: forma errada do pedido e "consulte case_search de novo".
- **Pergunta para a pessoa encerra por código:** a ferramenta de proposta devolve `conclude:'clarify'`, e o laço (`createAgent`) encerra com status `clarification` e o texto da ferramenta, sem a segunda chamada. Diferente do cartão, não é `final`: a Sophia ainda escreve a resposta à pessoa (o texto do servidor não vai direto para a tela).
- **Pergunta para o agente:** segue com a rodada de correção, como antes.
- **Repetição sem progresso (só Registros, `repeatGuard`):** a chamada conta como repetição quando tem a mesma ferramenta e o mesmo pedido (forma canônica, ordem das chaves indiferente) de uma chamada anterior **e** o estado da execução é o mesmo de depois dela (proposta preparada e lote de anexos). O resultado é o da chamada anterior, e o agente encerra com ele como pergunta, em vez de chamar a ferramenta de novo ou falhar. A conferência vem antes do formato da fase, então pega também o caso do Terra (repetir sem citar a fonte ou sem consultas restantes). Os outros agentes não ligam a proteção e seguem como antes.
- **Testes (sem custo):** `tests/agent-ending.test.mjs` (9: pergunta para a pessoa com 1 chamada e não final; cartão continua final; rodada de correção mantida; repetição do Terra encerrada; repetição sem rodadas restantes; outro pedido e estado mudado não são repetição; ordem das chaves; sem proteção, a recusa continua) e 2 em `tests/record-contract.test.mjs` (lead sem canal: o agente faz 1 chamada e a Sophia escreve a pergunta; pedido no formato errado: rodada de correção e repetição encerrada com a ferramenta chamada uma vez). Suíte: 348 testes, 342 passam, nenhuma falha, 6 pulados.
- **Não medido:** o efeito em cadastros reais e se o texto do servidor, reescrito pela Sophia, sai tão bom quanto o que o agente redigia (por exemplo, a pergunta "É do Comercial externo ou do Comercial online?"). Isso pede a rodada paga dos 9 casos, suspensa. O Sol continua no agente.
