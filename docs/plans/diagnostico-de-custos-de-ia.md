# Diagnóstico de custos de IA

Prioridade 1 da arquitetura dos agentes (23/12/2026, pedido do usuário). **Só diagnóstico; nada foi alterado.** Dados de `ai.usage` de 22/12 a 23/12/2026 (a tabela começou em 22/12): 691 chamadas, 296 pedidos, **US$ 15,91**.

## 1. Preços

Os valores de `MODEL_PRICES` (`settings.ts`) e de `ai.prices` **conferem com as páginas oficiais** (consultadas em 23/12/2026), em dólar por milhão de tokens:

| Modelo | Entrada | Entrada em cache | Saída |
|---|---|---|---|
| gpt-5.6-luna (fast) | 0,20 | 0,02 | 1,20 |
| gpt-5.6-sol (balanced) | 5,00 | 0,50 | 30,00 |
| gpt-5.6-terra (strong) | 2,00 | 0,20 | 12,00 |
| text-embedding-3-small | 0,02 | — | — |
| claude-haiku-5-5 (até 100 mil) | 0,10 | 0,01 | 0,50 |
| claude-sonnet-5-5 | 2,00 | 0,10 | 10,00 |
| claude-opus-5-5 | 4,00 | 0,20 | 20,00 |

- O nível forte (`terra`) é mais barato que o intermediário (`sol`) na própria tabela da OpenAI; não é troca de valores. Hoje `sol` atende Registros, Leitura de Documentos, Conhecimento Organizacional e o preparo das peças, pagando 2,5 vezes mais por token que o nível forte.
- A fórmula de custo (`ai.record_usage`) separa a entrada em cache da entrada normal; está correta.
- **Não cobertos pelo cálculo:** a faixa acima de 272 mil tokens de entrada da OpenAI (preço dobrado; nenhuma chamada passou de 57.746 tokens) e as colunas de gravação de cache ("30m write", "12h write") do GPT-5.6, que não usamos hoje. Na Anthropic, a gravação de cache custa 1,25 vez a entrada e a Haiku acima de 100 mil tokens custa 5 vezes mais; também fora do cálculo.

## 2. Avaliação x uso normal

| Origem | Chamadas | Pedidos | Custo | % |
|---|---|---|---|---|
| Evals (Usuária de Avaliação) | 654 | 287 | US$ 13,31 | 83,7% |
| Uso normal | 37 | 9 | US$ 2,59 | 16,3% |

**A maior parte do gasto do período foram os próprios evals.** Por pedido, o custo é parecido nos dois casos, então os evals servem de amostra do uso normal.

## 3. Atribuição

- **14 chamadas sem agente e sem pedido** (Peças, `gpt-5.6-sol`, US$ 1,47, 9,3% do total): é a etapa de preparo da peça (`pleadingPreparation`, nível `balanced`), que roda fora de `withAgent`. Deveria contar para o Agente de Criação ou de Correção de Peças.
- **Nenhuma chamada das Peças tem pedido** (`request_id`), nem as dos agentes de criação e correção; o custo de uma peça não se soma sozinho.
- Na funcionalidade Documentos, a interpretação do anexo (`attachmentIntent`, `luna`) e a resposta da Sophia aparecem como agente `sophia`; não há agente próprio para a interpretação.
- Agente com código desconhecido vira "sem agente" no banco, sem aviso.

## 4. Consumo por agente

| Agente | Chamadas | Entrada | Cache | % cache | Saída | Custo | % |
|---|---|---|---|---|---|---|---|
| Sophia | 570 | 6,15 M | 160 mil | **2,6%** | 63 mil | US$ 12,76 | 80,2% |
| (sem agente, preparo das peças) | 14 | 206 mil | 0 | 0% | 15 mil | US$ 1,47 | 9,3% |
| Registros | 60 | 309 mil | 261 mil | 84,3% | 8 mil | US$ 0,61 | 3,8% |
| Criação de Peças | 2 | 106 mil | 0 | 0% | 10 mil | US$ 0,33 | 2,1% |
| Correção de Peças | 2 | 115 mil | 0 | 0% | 7 mil | US$ 0,31 | 2,0% |
| Leitura de Documentos | 28 | 38 mil | 36 mil | 96,0% | 8 mil | US$ 0,26 | 1,6% |
| Conhecimento Organizacional | 15 | 32 mil | 18 mil | 54,8% | 3 mil | US$ 0,16 | 1,0% |

Na Sophia, o custo é quase todo entrada: cerca de 11,8 mil tokens por chamada, contra cerca de 110 tokens de saída.

## 5. Custo por pedido

| Origem | Funcionalidade | Pedidos | Chamadas por pedido | Custo médio | Mediana | Maior | Entrada média |
|---|---|---|---|---|---|---|---|
| Evals | Chat | 273 | 2,2 | US$ 0,046 | US$ 0,050 | US$ 0,103 | 22,3 mil |
| Evals | Documentos | 14 | 4,0 | US$ 0,049 | US$ 0,049 | US$ 0,055 | 17,5 mil |
| Uso normal | Chat | 9 | 2,1 | US$ 0,053 | US$ 0,052 | US$ 0,085 | 21,8 mil |

Uma peça (preparo, criação e correção) custou cerca de US$ 2,12 no período, mas o valor por peça não pode ser somado com segurança, porque falta o pedido nas chamadas.

## 6. Cache (preliminar)

Cache pela posição da chamada dentro do pedido:

| Chamada | Sophia | Registros |
|---|---|---|
| 1ª | **0% em 296 de 296** | 88% |
| 2ª | 1,4% | 78% |
| 3ª | 95% | — |

**Fator principal (hipótese forte, a confirmar com experimento):** o formato estruturado da resposta da Sophia muda em todo pedido. `flows.ts` monta `sourceIds` como uma lista fechada (`enum`) com o id de cada mensagem da conversa (`message:<uuid>`) e as fontes do turno, e a união das delegações depende das capacidades do turno. Na OpenAI, o formato da resposta entra no começo do prompt; mudando a cada pedido, o cache não reaproveita nem a persona, que é fixa (cerca de 6 mil tokens). Os Registros, na primeira rodada, têm a lista vazia e fixa (`max(0)`), e é onde o cache funciona (88%). A 3ª chamada da Sophia (95%) é a nova tentativa depois de uma decisão recusada, com o mesmo formato: reforça a hipótese.

**Outros fatores:**
- As instruções da Sophia trazem, logo depois da persona, partes que mudam por turno (o id da mensagem atual, o nome da pessoa e o catálogo de capacidades do turno). Isso limita o prefixo comum à persona.
- A 2ª chamada da Sophia (depois de consultar agentes) muda o formato, porque as fontes dos resultados entram na lista: sem cache, mesmo dentro do mesmo pedido.
- Nenhum `prompt_cache_key` nas chamadas da OpenAI.
- O provedor da Anthropic não usa `cache_control`: se ele atendesse a Sophia, o cache seria zero.

**Ordem de grandeza (estimativa, não comprovada):** se a persona e o catálogo fixo (cerca de 8 mil dos 11,8 mil tokens) fossem reaproveitados a 10% do preço, a entrada da Sophia cairia perto de 60%, cerca de metade do gasto total. Só um experimento mede isso.

## 7. Experimento de cache (23/12/2026)

`scripts/experiment-cache.mjs`: o prompt real da Sophia (persona, catálogo e a mesma pergunta), modelo `terra`, 6 chamadas seguidas por variante, chamando o provedor direto (fora de `ai.usage`, sem misturar com o uso da aplicação). Custo total: US$ 0,25.

| Variante | Formato da resposta | Partes do turno (id da mensagem e nome) | Cache depois da 1ª | Custo médio por chamada |
|---|---|---|---|---|
| A (como hoje) | muda a cada pedido | nas instruções, logo depois da persona | 0% | US$ 0,0126 |
| B | fixo | nas instruções | 0% | US$ 0,0124 |
| D | muda | no fim do prompt | 0% | US$ 0,0126 |
| **C** | **fixo** | **no fim do prompt** | **98%** | **US$ 0,0020** |

**Conclusão:** o cache só funciona com as **duas** condições juntas: o formato da resposta idêntico e as instruções idênticas. A hipótese da seção 6 estava pela metade: fixar só o formato não adianta. As instruções não são reaproveitadas em pedaços (até a primeira diferença); uma linha diferente no meio já zera o cache. Com as duas condições, a chamada custou 84% menos, e a resposta saiu um pouco mais rápida (1,5 s contra 2,0 s em média).

**Para a Sophia real, isso significa** (ainda sem decisão): manter as instruções idênticas entre pedidos (a persona, o modo voz e um catálogo estável), levar para o fim do prompt o que muda por turno (id da mensagem atual, nome da pessoa, capacidades do turno) e tirar do formato da resposta as listas fechadas que mudam por pedido (ids de mensagens e fontes), conferindo as fontes no código, como `flows.ts` já faz depois da resposta. O pedido real tem cerca de 11,8 mil tokens de entrada, contra 5,9 mil no experimento, porque inclui histórico e dados do turno; o ganho real precisa ser medido depois da mudança.

## 8. Variante C implementada, desligada (23/12/2026)

Com a aprovação do usuário, a variante C está no código atrás de `SOPHIA_PROMPT_LAYOUT` (`settings.ts`), com `'current'` como padrão; nada muda em produção até ligar. Em `'cached'`:

- As instruções da Sophia ficam idênticas entre pedidos: persona, modo voz (quando é voz) e uma linha fixa dizendo que os dados do turno vêm no fim. A hierarquia continua: persona e regras nas instruções; dados do turno no fim, marcados como dados.
- O formato da resposta fica fixo: `sourceIds` e o pedido de cada delegação viram texto, sem listas que mudam por pedido.
- No fim da entrada vão o id do pedido atual, o nome da pessoa, as fontes válidas e as capacidades deste turno, com o esquema JSON de cada pedido.
- O código confere, antes de aceitar a decisão, o que o formato deixou de garantir: fonte só entre as válidas, delegação só a capacidade deste turno e pedido no esquema dela. Uma falha usa a correção única que já existia, posta no fim da entrada para não mudar as instruções. A conferência final das fontes continua igual. Permissões e regras continuam nas ferramentas e no banco.
- `tests/prompt-layout.test.mjs` confere as instruções e o formato idênticos entre pedidos e as três correções.

**Medição com a Sophia real (23/12/2026, evals gerais, 1 rodada, teto de US$ 1,70):** a rodada parou no teto com 29 dos 35 casos (ficaram de fora 2 de cadastro, 3 de ambiguidade e 1 de memória). Comparação com a última rodada completa do layout atual (22/12, 102 pedidos):

| Métrica | Layout atual | Variante C |
|---|---|---|
| Acerto nos 26 casos em comum | 92,3% | 96,2% |
| Cobertura | 100% | 100% |
| Cache (todas as chamadas) | 9,8% | 40,1% |
| Cache da 1ª chamada da Sophia | 0% | 38,8% |
| Custo real por pedido | US$ 0,0466 | **US$ 0,0384 (−17,6%)** |
| Entrada média da Sophia | 11,97 mil tokens | 13,16 mil tokens (+10%: esquemas dos pedidos no fim) |
| Tempo médio por mensagem | 10,4 s | 9,1 s |
| Respostas recusadas e corrigidas | cerca de 2% das chamadas no histórico | 0 |
| Violações de fontes, capacidades ou esquema | não se aplica | 0 |

- As diferenças de acerto não vêm da variante C: dois casos melhoraram pela mudança da persona sobre o número dos processos, e "colegas" piorou um pouco (3 chamadas) porque a Usuária de Avaliação agora tem colegas fictícios.
- O ganho real (−17,6%) é menor que o do experimento (−84%): só as instruções (cerca de 5 mil tokens) entram no cache; o resto da entrada (histórico, dados e o catálogo do turno com os esquemas, cerca de 8 mil tokens) muda a cada pedido. Os esquemas dos pedidos no fim aumentaram a entrada em 10%.
- O valor do relatório (US$ 1,72) é o teto calculado sem o desconto do cache; o custo real foi US$ 1,27.
- Depois da medição, a constante voltou para `'current'`, até a decisão do usuário.

## Próximos passos possíveis (sem decisão)

1. Experimento barato: a mesma pergunta duas vezes com o formato fixo e com o formato que muda, para medir o cache.
2. Atribuir o preparo das peças ao agente e gravar o pedido nas chamadas das Peças.
3. Reavaliar o uso do nível `balanced` (`sol`), que custa mais por token que o `strong` (`terra`).
