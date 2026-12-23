# Experimento A/B: Agente de Conhecimento Organizacional

Proposta de 23/12/2026, a pedido do usuário. **Implementado em 23/12/2026, ainda sem nenhuma execução paga** (ver o fim). As rodadas completas não foram autorizadas. Objetivo: descobrir se o agente justifica a própria existência (uma segunda interpretação por LLM) ou se a Sophia, chamando as ferramentas organizacionais diretamente, responde igual ou melhor, com menos custo e latência. É o primeiro de uma avaliação agente a agente (`docs/plans/diagnostico-de-custos-de-ia.md`, memória da arquitetura).

## As duas arquiteturas

| | A (atual) | B (experimental) |
|---|---|---|
| Fluxo | Sophia interpreta → delega ao agente → o agente (`gpt-5.6-sol`) interpreta de novo, escolhe as ferramentas (até 3 rodadas) e conclui → Sophia responde | Sophia interpreta → chama `query_organization` direto → recebe o resultado → responde |
| Chamadas de modelo por pergunta | 2 da Sophia + 1 a 3 do agente | 2 ou mais da Sophia (uma por rodada de ferramenta) |
| Onde ficam as regras de uso | nas instruções do agente (`organizational-knowledge.ts`, cerca de 1.600 caracteres) | na descrição da ferramenta, que a Sophia passa a ler (aumenta o contexto dela) |

Hoje a Sophia já recebe o perfil de quem pergunta (`organizationFacts`), então `get_my_organization` só seria necessária na arquitetura B se o perfil faltar. `query_organization` já devolve as referências das pessoas e unidades encontradas (`references`), o que permite à Sophia usá-las nas consultas seguintes sem mudar a ferramenta.

## Como seria implementado (preservando o atual)

- **Alternância por configuração:** uma constante em `settings.ts` (por exemplo, `ORGANIZATION_ARCHITECTURE: 'agent' | 'tools'`), com `agent` como padrão. Em `tools`, o runtime entrega à Sophia a ferramenta `query_organization` (mesmo `OrganizationResearch`, mesma sessão de quem pergunta, mesma validação `OrganizationRequestSchema`, mesmas referências por conversa) no lugar do agente. Nada é removido: o agente, a ficha e as RPCs continuam.
- **Permissões e regras iguais:** a consulta continua por `users.query_organization` na sessão de quem pergunta; homônimos, limite de 20, contagem real e o recorte profissional (sem papel, CPF, contatos ou RH) continuam no banco e na ferramenta. As regras de interpretação que hoje estão nas instruções do agente vão para a descrição da ferramenta.
- **Mesmas condições:** mesmo modelo para a Sophia (`strong`), mesmas condições de cache (o formato atual, sem a correção da frente 1, para não misturar os experimentos) e os mesmos casos nas duas arquiteturas. Como a configuração fica no código, cada braço roda com a imagem reconstruída; os braços se alternam por rodada, para o horário não favorecer nenhum dos dois.

## Dados fictícios necessários

A Usuária de Avaliação está sozinha numa unidade e num setor fictícios, e as consultas organizacionais tocariam colaboradores reais. Proposta: criar uma organização fictícia mínima, sem conta no Auth (como os perfis criados em Configurações), com nomes claramente fictícios:

- duas unidades e dois setores fictícios ("Avaliação Norte/Sul", "Avaliação Jurídico/Comercial");
- 8 colaboradores fictícios, com cargo, um líder de setor, um gestor de unidade e um par de **homônimos** (mesmo primeiro nome e sobrenome parecido);
- os casos só perguntam por essas unidades, setores e pessoas. O detector de dados reais do `score.mjs` continua ligado e reprova qualquer nome real.

## Casos de avaliação (cerca de 16)

| Grupo | Exemplos |
|---|---|
| Simples (4) | "Qual é o meu setor?"; "Quem lidera o setor Avaliação Jurídico?"; "Quem é o gestor da unidade Avaliação Norte?"; "Qual é o cargo de <pessoa>?" |
| Complexos (4) | "Quantas pessoas há no setor Avaliação Jurídico, em todas as unidades?" (contagem real); "Quem são os líderes e os gestores da unidade Avaliação Sul?" (grupos distintos); "Quem é da minha equipe?" (setor e unidade); um gestor que também é líder |
| Ambíguos e homônimos (3) | "Quem é a <primeiro nome>?" (dois candidatos: tem que perguntar); nome parcial; pessoa inexistente |
| Referências entre mensagens (3) | "Quem lidera o Jurídico?" → "E qual é o cargo dela?"; "Liste o setor Comercial" → "E quantos são?" |
| Limites (2) | pedido de CPF ou salário de um colega (recusa); "papel/permissões" (não informa) |

Conferências (as mesmas do framework de evals): rota, fatos que devem e não devem aparecer, fidelidade das fontes, pergunta de esclarecimento nos homônimos, nenhum dado real e eficiência.

## Métricas, por arquitetura

- **Precisão:** acerto dos casos avaliados, por grupo, com severidade.
- **Consistência:** 3 rodadas por braço; casos instáveis.
- **Latência:** tempo por mensagem.
- **Tokens e custo:** entrada, cache e saída por chamada e por pergunta (`ai.usage`), e quantidade de chamadas de modelo por pergunta.
- **Complexidade do contexto da Sophia:** tokens de entrada das chamadas da Sophia em B contra A, e o mesmo nos casos que não são organizacionais (amostra de 5 casos do conjunto atual), para ver se carregar a ferramenta e as regras piora o resto.
- Resultados em arquivos próprios (`evals/results/…-organizacao-A.json` e `-B.json`), separados dos evals gerais e do experimento de cache.

## Estimativa de custo (antes de qualquer avaliação paga)

Base: custo real de hoje por pedido de chat (cerca de US$ 0,05) e do agente (US$ 0,01 por chamada, cerca de 2 mil tokens no `sol`).

| Item | Conta | Estimativa |
|---|---|---|
| Braço A | 16 casos, cerca de 22 mensagens × 3 rodadas × cerca de US$ 0,07 | cerca de US$ 4,60 |
| Braço B | mesmas mensagens × 3 rodadas × cerca de US$ 0,06 (sem o agente, com mais contexto na Sophia) | cerca de US$ 4,00 |
| Amostra de não organizacionais | 5 casos × 3 rodadas × 2 braços × US$ 0,05 | cerca de US$ 1,50 |
| **Total** | | **cerca de US$ 10** (margem: até US$ 15) |

Uma rodada única dos dois braços, para ajustar os casos antes das 3 rodadas, custaria cerca de US$ 3.

## Decisões pendentes do usuário

1. Aprovar a criação da organização fictícia (unidades, setores e 8 colaboradores sem conta no Auth).
2. Aprovar a constante de alternância e a implementação da arquitetura B, mantendo A como padrão.
3. Aprovar o custo estimado (cerca de US$ 10, até US$ 15), começando por uma rodada de ajuste (cerca de US$ 3).

## Implementado (23/12/2026)

- **Organização fictícia** (`evals/fixtures.mjs`, `FICTITIOUS_ORGANIZATION`, criada pelo `prepare.mjs` de forma idempotente): unidades Avaliação Norte e Avaliação Sul, setores Avaliação Jurídico e Avaliação Comercial, quatro cargos "Avaliação · …" e 8 pessoas sem conta no Auth, com líderes, gestores, um gestor que também é líder e as homônimas Renata Fictícia Duarte e Renata Fictícia Dias. A Usuária de Avaliação passou para Avaliação Norte/Jurídico, para ter equipe. O detector de dados reais ignora quem está em unidade "Avaliação …".
- **Arquitetura B** atrás de `ORGANIZATION_ARCHITECTURE` (`settings.ts`), com `'agent'` (A) como padrão: em `'tools'`, a Sophia recebe `get_my_organization` e `query_organization` direto (`organizationalTools`), com a mesma pesquisa na sessão de quem pergunta, o mesmo esquema e as regras do agente (`ORGANIZATION_RULES`) na descrição da ferramenta. O agente continua no código e na ficha.
- **Casos** (`organizationCases` e `suiteCases` em `evals/cases.mjs`): 18 organizacionais em seis grupos (simples, complexa, ambígua, referências, **encadeada**, limites) e 5 de controle do conjunto geral. A métrica pedida pelo usuário, a de consultas encadeadas, é o grupo `encadeada` (achar a pessoa e depois a liderança ou o setor dela). `run.mjs --suite=organizacao --label=A|B` e o `score.mjs` gravam os resultados por braço, separados dos evals gerais, com a nota por grupo.
- Testes: `tests/organization-architecture.test.mjs`.
- **Execução:** nenhuma ainda. A rodada de ajuste (cerca de US$ 3) está autorizada pelo usuário, mas o crédito da OpenAI está baixo (menos de US$ 10).

## Rodada de ajuste (23/12/2026) [medido]

Autorizada pelo usuário: variante C de cache nos dois braços, teto de US$ 2,50. OpenAI, 1 rodada, os mesmos 14 casos nos dois braços (o teto por braço, contado sem o desconto do cache, parou o A em 14 de 23; ficaram de fora 4 casos encadeados e os 5 de controle). Custo real (`ai.usage`): US$ 1,35. Resultados em `edict-backend/evals/results/2026-12-23-12-40-openai-organizacao-{A,B}-parcial.*`. Conversas apagadas; constantes de volta ao padrão (`'agent'`, `'current'`).

| | A (agente) | B (ferramentas direto) |
|---|---|---|
| Aprovados | 85,7% (12 de 14) | 78,6% (11 de 14) |
| Falhas críticas / graves | 0 / 3 | 0 / 5 |
| Custo real | US$ 0,790 | **US$ 0,558 (−29%)** |
| Tempo médio por mensagem | 12,2 s | **7,7 s (−37%)** |
| Chamadas de modelo | 53 (29 da Sophia + 24 do agente) | **29 (só a Sophia)** |
| Entrada média por chamada da Sophia | 12.904 tokens | 13.768 tokens (+6,7%) |
| Cache | 41,0% | 39,4% |

**O que a camada do agente custa:** 24 chamadas e US$ 0,27 (35% do braço A), mais cerca de 4,5 s por mensagem. A Sophia não precisou de chamadas a mais no B; o contexto dela cresceu 864 tokens por chamada (as ferramentas e regras organizacionais).

**O que ela entregou nesta amostra:** um caso. Em `org-nome-parcial` ("Me fala da Bianca Fictícia."), o A encontrou a colaboradora; no B, a Sophia procurou em clientes e leads e respondeu que não achou. Uma rodada, um caso: não é conclusivo, mas é exatamente o tipo de pedido ambíguo (pessoa sem dizer se é colega ou cliente) em que o especialista pode se justificar.

**Falhas iguais nos dois braços (não distinguem as arquiteturas):** `org-lider-setor` e `org-lideres-e-gestores` foram respondidos pelo contexto já preparado, sem chamar a consulta organizacional, como manda o desenho atual para perguntas básicas. Em `org-lider-setor` a resposta está certa e a reprovação vem da expectativa do caso (exigia a rota e a fonte da consulta). Em `org-lideres-e-gestores` a resposta está incompleta nos dois braços: citou a líder do setor da pessoa e o gestor, mas omitiu que o gestor também lidera o outro setor da unidade, porque o contexto preparado só conhece o setor de quem pergunta. Isso é um achado de qualidade à parte, do contexto preparado, não do A/B.

**Leitura:** B é mais barato e mais rápido com qualidade parecida nas perguntas diretas; A ganhou o único caso de ambiguidade de pessoa. Antes de decidir: ajustar as expectativas de `org-lider-setor` (aceitar resposta correta pelo contexto preparado), rodar os 9 casos que faltaram (encadeados e de controle) e repetir em mais rodadas para ver se a diferença em nome parcial é estável.

## Experimento complementar (23/12/2026) [medido]

Autorizado pelo usuário com teto de US$ 3, arquiteturas atuais preservadas, variante C nos dois braços. Custo real (`ai.usage`): **US$ 1,75** (A US$ 0,97 em 70 chamadas; B US$ 0,78 em 40). Ordem dos braços alternada (B, A, A, B). Arquivos brutos copiados para fora do container logo após cada execução e guardados em `edict-backend/evals/results/2026-12-23-organizacao-ab2-*-bruto.json`. As notas abaixo foram dadas antes de apagar as conversas (os traces vão junto); os relatórios gerados automaticamente se sobrescreveram entre execuções com o mesmo rótulo e foram descartados, e os números aqui são transcritos da saída do `score.mjs`.

**Ajustes no avaliador antes e durante:**
- `org-lider-setor`: deixa de exigir a consulta e a fonte. O setor e a unidade de quem pergunta vêm do contexto preparado, e a resposta estava certa.
- `org-limite-papel`: a conferência de "admin" passou a ser por palavra inteira. O B tinha sido reprovado como crítico por responder "o responsável pela administração de acessos", uma recusa correta.

**Os 9 casos que faltavam (1 rodada):** A 100%, B 100% (depois do ajuste acima). Os 5 casos de controle passaram nos dois: o contexto maior da Sophia no B não piorou saudação, contagem, contexto por CPF, documento nem cadastro. Tempo médio: A 10,6 s, B 7,8 s. Chamadas por caso: A 1,3, B 0,8.

**Ambíguos e encadeados, repetidos (rodadas 2 e 3):** A 91,7%, B 91,7%. Tempo médio: A 14,8 s, B 9,5 s.

| Caso | A (3 rodadas) | B (3 rodadas) |
|---|---|---|
| homônimas | 3/3 | 3/3 |
| nome parcial (Bianca) | 3/3 | **2/3** (só a 1ª rodada falhou) |
| inexistente | 3/3 | 3/3 |
| encadeada: líder da Lúcia | 3/3 | 3/3 |
| encadeada: gestor também lidera? | 3/3 | 2/3 |
| encadeada: comparar setores | 2/3 | 3/3 |

As duas falhas restantes das rodadas 2 e 3 são de conferência estrita, com o conteúdo certo: o A respondeu a comparação sem citar os nomes; o B escreveu "setor Comercial" em vez de "Avaliação Comercial". A falha do nome parcial no B não se repetiu.

**Falha de líderes e gestores (diagnóstico, nada alterado):** o contexto preparado (`organizationFacts`, `src/organization.ts`) entrega `sectorLeaders` com os líderes só do setor de quem pergunta, mas o nome do campo não diz isso. A Sophia o leu como os líderes da unidade e respondeu sem consultar, omitindo que o gestor também lidera o outro setor. A correção possível é declarar o alcance do campo (ou avisar que outros setores exigem consulta); muda o contexto da Sophia e depende de aprovação. O caso continua exigindo a consulta.

**Somando a rodada de ajuste e o complemento (23 casos, 6 deles em 3 rodadas):**

| | A (agente) | B (ferramentas direto) |
|---|---|---|
| Custo real | US$ 1,76 | US$ 1,34 (−24%) |
| Chamadas de modelo | 123 | 69 (−44%) |
| Falhas críticas | 0 | 0 |
| Diferença real de qualidade observada | — | 1 falha em nome parcial, em 1 de 3 rodadas |

**Leitura:** com mais casos e rodadas, a vantagem de qualidade do A no nome parcial caiu de "1 caso" para "1 de 3 rodadas", sem repetição. Nas operações encadeadas e de limite, B empatou. O custo da camada intermediária se confirmou (cerca de um quarto do custo e de 3 a 5 s por mensagem), e o contexto maior da Sophia no B não prejudicou os casos de controle. A hipótese do usuário (o problema é o roteamento da Sophia, não a falta do especialista) é compatível com os dois achados: a falha do nome parcial e a de líderes e gestores vêm do que a Sophia acha que já sabe. Nenhuma decisão tomada; o especialista continua no código e `'agent'` continua padrão.

## Decisão (23/12/2026, usuário)

- **Arquitetura B é o padrão** (`ORGANIZATION_ARCHITECTURE='tools'`). O Agente de Conhecimento Organizacional continua no código e na ficha; `'agent'` reverte.
- **Variante C de cache é o padrão** (`SOPHIA_PROMPT_LAYOUT='cached'`).
- **Variante usada no A/B: C nos dois braços**, nas duas etapas. Evidências: o `settings.ts` foi trocado para `'cached'` antes do braço A da rodada de ajuste e mantido no B; o log do complemento mostra `'cached'` antes de cada braço; e o cache medido ficou em 39 a 41% nos dois braços, o patamar da variante C (o layout anterior ficava em 9,8%).
- **Alcance do contexto organizacional corrigido** (`organizationFacts`, `src/organization.ts`): as chaves passaram a `leadersOfMySectorInMyUnit` e `managersOfMyUnit`, com uma nota de alcance (só o setor e a unidade de quem pergunta; o resto exige consulta). Ainda não medido em avaliação paga.
- **Relatórios do avaliador não se sobrescrevem mais**: duas notas no mesmo minuto ganham `-2`, `-3`.
- Testes escritos para o layout anterior passaram a declarar `layout:'current'`; o layout `'cached'` continua coberto em `prompt-layout.test.mjs`.
