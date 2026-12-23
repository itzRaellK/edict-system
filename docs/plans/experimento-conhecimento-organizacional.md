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
