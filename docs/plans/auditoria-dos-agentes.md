# Auditoria arquitetural dos agentes do Edict

23/12/2026, a pedido do usuário. **Etapa de diagnóstico: nada mudou em produção, no banco, na persona ou nos modelos.** Base: leitura do código, consultas somente de leitura, o diagnóstico de custos (`diagnostico-de-custos-de-ia.md`), a rodada dos evals com a variante C (29 casos, 23/12), o experimento de cache, o benchmark de documentos de 11/12 (`modelo-local-em-gpu.md`) e um benchmark gratuito dos serviços determinísticos (`scripts/bench-deterministic.mjs`).

Rótulos: **[código]** visto no código; **[medido]** número obtido em execução real; **[inferência]** dedução a partir do código e das medidas; **[hipótese]** precisa de experimento.

## 1. Resumo

- **[medido]** A Sophia responde por cerca de 80% do gasto, e quase tudo é entrada: cerca de 12 mil tokens por chamada, dos quais a persona é cerca de 6,9 mil. Com a variante C, o custo por pedido caiu 17,6% sem regressões.
- **[código]** Dois dos onze "agentes" não têm IA e são uma casca (`createFlowAgent`) sobre uma única ferramenta: o Administrador de Contexto e o Inspetor de Auditoria. A casca não custa tokens; é só abstração.
- **[código]** Há seis usos de modelo fora do catálogo de agentes: interpretação de anexos, compactação da memória da conversa, treinamentos, fichas de conhecimento, preparo das peças e conferência na página original.
- **[medido]** O preparo das peças (escolha de guias, levantamento de informações e conferências) custou mais que a redação e a revisão juntas (US$ 1,47 contra US$ 0,64) e roda sem agente atribuído.
- **[código]** Há sobreposição em três famílias: leitura de pessoa (`record_search`, `client_context`, `person_context`, Administrador de Contexto), busca de documentos (`client_folder_find`, `document_search`, documentos no contexto da pessoa) e o preparo compartilhado das peças.
- **[medido]** A triagem sem IA antes da visão já foi testada: em 376 páginas digitalizadas, resolveu 0 páginas sem o modelo. A visão como padrão tem fundamento.
- **Onde parece faltar inteligência [hipótese]:** encadear consultas (a Sophia resolve uma rodada de cada vez), recuperar-se de resultados insuficientes e cruzar informações de documentos diferentes de um mesmo cliente.

## 2. Usos de modelo no backend

| Fluxo (`FLOW_MODELS`) | Nível | Onde | Quem usa |
|---|---|---|---|
| sophia | strong | `agents/flows.ts` | Sophia |
| memory | fast | `agents/memory.ts` | compactação da conversa (Sophia) |
| attachmentIntent | fast | `agents/attachment-intent.ts` | classificador antes de ler anexos |
| organizationalKnowledge | balanced | `agents/organizational-knowledge.ts` | Conhecimento Organizacional |
| records | balanced | `agents/record-management.ts` | Registros do Sistema |
| documentExtraction | fast (local) | `document-processing/archive.ts` | transcrição de páginas sem texto |
| documentReading | balanced (local) | `archive.ts`, `case-file.ts`, `pleadings/evidence.ts` | leitura por imagem, autos, conferência das peças |
| documentAnalysis | balanced | `archive.ts`, `quality.ts` | entendimento da transcrição, titular, agrupamento |
| documentQuality | balanced (local) | `document-processing/quality.ts` | inspeção visual por página |
| trainings | balanced | `trainings.ts` | preparar e revisar treinamentos |
| knowledgeContext | fast | `knowledge-files.ts` | ficha de treinamento ou instrução (worker) |
| messagingBriefing | fast | `messaging-briefing.ts` | Resumo de Conversa |
| pleadingPreparation | balanced | `pleadings/generation.ts` | escolha de guias e levantamento das informações |
| pleadingWriting | strong | `pleadings/generation.ts` | Criação de Peças |
| pleadingReview | strong | `pleadings/generation.ts` | Correção de Peças |
| embeddings | — | `archive.ts`, `document_search` | indexação e busca semântica |

"Local" = modelo próprio no pod do RunPod; sem o pod, o provedor em uso atende o mesmo nível (`ModelRouter`). **[medido]** O nível `balanced` (`gpt-5.6-sol`, US$ 5/30 por milhão) custa mais por token que o `strong` (`gpt-5.6-terra`, US$ 2/12), na tabela oficial; mudar isso é decisão de modelos, fora desta etapa.

## 3. Tabela geral

| Componente | Natureza atual | IA necessária? | Custo | Latência | Qualidade | Redundâncias | Alternativa | Recomendação |
|---|---|---|---|---|---|---|---|---|
| Sophia | Orquestrador (LLM, rodadas de delegação) | Sim | 80% do gasto [medido]; US$ 0,038 por pedido com C | 9,1 s por mensagem [medido] | 96,2% nos evals com C [medido] | catálogo com capacidades sobrepostas | layout C, catálogo estável, encadeamento | **Simplificar** o contexto e **aumentar a autonomia** de encadeamento, com experimento |
| Conhecimento Organizacional | Agente com ferramentas (LLM, até 3 rodadas) | A provar | 1% do gasto; cerca de US$ 0,01 a 0,02 por uso [medido] | segunda interpretação (+1 a 3 chamadas) [inferência] | sem medida isolada | interpreta de novo o que a Sophia já interpretou | ferramentas direto na Sophia (B, pronto) | **Investigar** (A/B pronto) |
| Registros do Sistema | Agente híbrido (LLM + adaptadores + confirmação) | Sim, para o mapeamento | 3,8% do gasto [medido] | 1 a 2 chamadas `sol` | cadastros 100% nos evals [medido] | `record_search`/`client_context` | Sophia preenchendo os contratos; híbrido | **Manter**; investigar o híbrido |
| Administrador de Contexto | Serviço determinístico embrulhado em agente | Não | sem modelo; cerca de 950 tokens entregues [medido] | 0,9 a 1,2 s [medido] | — | sobrepõe `client_context`/`person_context` | expor como ferramenta | **Converter em ferramenta** (só abstração) e consolidar a leitura de pessoa |
| Inspetor de Auditoria | Serviço determinístico embrulhado em agente | Não | sem modelo; 350 a 860 tokens [medido] | 0,9 a 1,6 s [medido] | — | — | expor como ferramenta | **Converter em ferramenta** (só abstração) |
| Qualidade Documental | Pipeline com LLM visual por página | Sim (visual) [medido] | depende do pod/provedor por página | 4 chamadas paralelas | — | também roda dentro do Preparo | triagem prévia (testada: 0/376) | **Manter**; investigar a triagem só em PDF nativo |
| Preparo de Documentos | Pipeline híbrido (visão + análise + regras) | Sim, para agrupar e titular | por página + análise | longo (lote) | — | inclui a inspeção de qualidade | regras configuráveis para nome e pasta | **Tornar mais híbrido**: nomes e pastas por configuração do escritório |
| Leitura de Documentos | Pipeline híbrido (texto nativo, visão, análise, embeddings) | Sim quando não há texto | 1,6% do gasto; 96% de cache [medido] | — | fatos com página | reaproveita a leitura por hash [código] | — | **Manter**; medir reprocessamento |
| Criação de Peças | Pipeline híbrido (preparo LLM + redação LLM + validação em código) | Sim | cerca de US$ 2,12 por peça [medido, com ressalva] | minutos | — | preparo compartilhado com a correção | escolha de guias determinística; recuperação seletiva | **Investigar**: o preparo pesa mais que a redação |
| Correção de Peças | Pipeline com LLM (revisão completa) | A provar | cerca de US$ 0,31 por peça [medido] | 1 chamada `strong` longa | sem medida de erros corrigidos | — | validações determinísticas antes | **Manter** até medir o valor da revisão |
| Resumo de Conversa | Pipeline com LLM (fast) | A provar | baixo (fast) [inferência] | 1 chamada | — | — | composição determinística | **Investigar** (barato) |

## 4. Diagnóstico por componente

### 4.1 Sophia [código, medido]

- **Responsabilidade:** entender o pedido, escolher agentes e ferramentas, conversar e responder com fontes. `agents/flows.ts` (`sophiaFlow`: `prepareMemory → coordinate → consultSpecialists`, até 3 rodadas com até 3 delegações), `agents/runtime.ts` (monta as capacidades do turno), `agents/sophia-persona.ts`.
- **Entrada:** persona (cerca de 6,9 mil tokens), modo voz, catálogo de cerca de 25 capacidades, resumo, mensagens, dados do turno, memórias (10 pessoais e 10 do escritório mais recentes) e resultados das delegações. **Saída:** decisão estruturada (responder, perguntar, delegar, não poder, rascunho de encaminhamento) com fontes.
- **Decide o modelo:** o tipo da decisão, quem chamar e com que pedido, quando parar e o texto. **Decide o código:** quais capacidades existem no turno, a validação da decisão (schema e, na variante C, fontes, capacidades e esquemas), limites, autorização a cada etapa, confirmação humana das escritas e as conferências finais.
- **Memória:** compactação em `memory.ts` (fast) a partir de 8 voltas ou 24 mil caracteres; memórias confirmadas por data, não por relevância.
- **Falhas:** uma correção quando a decisão é inválida; fases 1 a 3 de idempotência; traces e `failures`.
- **Limitações:** delegações em sequência dentro da rodada; agentes recebem só o objetivo, sem a conversa; catálogo grande e variável por turno (limita o cache, como mostrou a medição C); encadeamento só rodada a rodada.
- **Medido:** 1,4 chamada de capacidade por caso; 3 dos 29 casos sem nenhuma chamada (conversa); 0 decisões recusadas na rodada C.

### 4.2 Conhecimento Organizacional [código]

- `createAgent` com `get_my_organization` e `query_organization` (`users.query_organization` na sessão de quem pergunta), `gpt-5.6-sol`, até 3 rodadas, regras em `ORGANIZATION_RULES`.
- **Sobreposição:** a Sophia já recebe o perfil de quem pergunta (`organizationFacts`); o agente interpreta de novo o pedido que a Sophia já interpretou.
- **Natureza real:** agente com ferramentas, de domínio estreito. **[hipótese]** O valor dele está nas consultas encadeadas (achar a pessoa e depois a liderança); nas simples, é uma chamada a mais. O A/B está pronto (`experimento-conhecimento-organizacional.md`).

### 4.3 Registros do Sistema [código, medido]

- `RecordManagementTurn` (`agents/record-management.ts`) com `createAgent`, adaptadores por entidade (`record-adapters.ts`), ferramentas `prepare_*_change` que validam e montam o cartão; a escrita só acontece na confirmação humana (`RecordManagement.confirm`, idempotente).
- **Modelo decide:** a entidade, os campos e a busca de referências. **Código decide:** validação, bloqueios (CPF de cliente, duplicidade), versão da proposta, lote, aplicação.
- **Medido:** cadastros 100% na rodada C; 84% de cache (o formato da 1ª rodada é estável).
- **Inferência:** os contratos são grandes; levar todos os esquemas `prepare_*` para o catálogo da Sophia aumentaria o contexto dela em cada pedido, mesmo nos que não cadastram nada. O especialista isola esse peso.

### 4.4 Administrador de Contexto [código, medido]

- `contextManagerAgent` = `createFlowAgent` em volta de `person_context` (`context-manager.ts`): busca a pessoa, cadastro de cliente e leads, contexto em camadas, documentos com estado, processos e pendências, tudo por código.
- **Medido (benchmark gratuito, cliente fictício):** 0,93 s (CPF) e 1,18 s (nome com foco) de mediana; cerca de 920 a 960 tokens entregues. A latência é quase toda ida e volta ao banco.
- **Sobreposição:** `client_context` (usado pelos Registros), `person_context` (a mesma leitura, exposta como ferramenta) e `record_search`.
- **Conclusão:** não precisa de IA. A abstração de agente não custa tokens, mas faz o trace e o catálogo tratá-lo como agente.

### 4.5 Inspetor de Auditoria [código, medido]

- `auditInspectorAgent` = casca sobre `audit_query` (`audit-inspector.ts`): resumo, eventos, história de um registro e falhas, na sessão de quem pergunta, sem modelo.
- **Medido:** 1,6 s (resumo do mês) e 0,9 s (movimentações filtradas); 350 a 860 tokens.
- **Conclusão:** mesma situação do Administrador de Contexto.

### 4.6 Qualidade Documental [código, medido]

- `documentQualityAgent` (`agents/document-quality.ts`) e `DocumentQuality` (`document-processing/quality.ts`): achata formulários, preserva PDF assinado, inspeciona cada página com visão (`documentQuality`, pod), 4 chamadas simultâneas (`single-4`), e reaproveita páginas já inspecionadas.
- **Medido (11/12):** a triagem com texto nativo e Tesseract resolveu 0 de 376 páginas digitalizadas; na versão final, todas foram para a visão. Um PDF digital foi resolvido por texto nativo em teste controlado.
- **Hipótese:** em PDFs nativos (gerados por sistema), parte das verificações (página em branco, resolução, rotação por texto) dispensa a visão.

### 4.7 Preparo de Documentos [código]

- `documentPreparationAgent`: junta o lote num PDF, inspeciona (a mesma Qualidade Documental), agrupa por documento lógico e titular (`documentAnalysis`), gira, converte, nomeia (`documentType`) e guarda na pasta (`client-folders.ts`); mantém PDF assinado intacto.
- **Determinístico hoje:** junção, rotação aplicada, conversão, conferência do titular (CPF com dígitos ou nome), regra de pasta, nome do arquivo. **Com IA:** leitura das páginas, tipo do documento, agrupamento e titular.
- **Inferência:** nomes de tipos e pastas são candidatos naturais a configuração estruturada do escritório.

### 4.8 Leitura de Documentos [código, medido]

- `DocumentArchive.process` e `clientContext` (`document-processing/archive.ts`): texto nativo quando existe; páginas sem texto pela visão (`documentExtraction`); entendimento pelo texto (`documentAnalysis`); autos e PA por leitura própria (`case-file.ts`); trechos com embeddings para o RAG. A leitura é guardada e só é refeita se o arquivo mudar (hash).
- **Medido:** 96% de cache na leitura; 1,6% do gasto no período.
- **Falta medir:** quantas leituras foram refeitas sem necessidade (consulta de leitura em `documents.documents`).

### 4.9 Criação de Peças [código, medido]

- `generatePleading` (`pleadings/generation.ts`): `chooseKnowledge` (balanced, escolhe guias e instruções pelo título), `gatherInformation` (balanced, levanta cada informação que o guia pede e as dúvidas), `lookAtOriginal` por dúvida (`documentReading`), `writePleading` (strong), `correctPleading` (strong), `finishPleading` (código: textos fixos, pendências, DOCX). Datas e idades calculadas pelo código.
- **Medido:** 14 chamadas de preparo (`sol`, sem agente nem pedido, US$ 1,47) contra 2 de redação (US$ 0,33) e 2 de revisão (US$ 0,31) no período. O custo por peça (cerca de US$ 2,12) é aproximado, porque falta o pedido nas chamadas.
- **Hipótese:** os guias já estão ligados ao assunto; a escolha por modelo (`chooseKnowledge`) pode virar regra pelo tipo de peça, com o modelo só para as instruções do escritório.

### 4.10 Correção de Peças [código, medido]

- `correctPleading`: segunda leitura completa da minuta contra os documentos, guias e instruções; devolve as mudanças com motivo; `validate` confere fontes e textos fixos.
- **Não medido:** quantos erros a revisão corrige, quantos deixa passar e quantos introduz. Sem isso, não há base para mexer.

### 4.11 Resumo de Conversa [código]

- `prepareMessagingBriefing` (`messaging-briefing.ts`, fast): até 7 pontos sobre a pessoa da conversa, cada um com a fonte no cadastro, sem antecipar direito ou prazo.
- **Hipótese:** boa parte dos pontos é composição de fatos do cadastro, que o código monta sozinho; o modelo agregaria só a seleção do que importa.

### 4.12 Usos de modelo fora do catálogo

| Uso | Natureza | Observação |
|---|---|---|
| `attachmentIntent` (fast) | Classificador | decide o que fazer com os anexos antes de ler; na falha, lê tudo |
| `compactContext` (fast) | Pipeline com LLM | resumo da conversa a partir de 8 voltas ou 24 mil caracteres |
| `trainings` (balanced) | Pipeline com LLM | preparar e revisar o texto de um treinamento |
| `knowledgeContext` (fast) | Pipeline com LLM | ficha de treinamento ou instrução, em segundo plano |
| preparo das peças (balanced) | Pipeline com LLM | sem agente atribuído (ver diagnóstico de custos) |
| conferência na página original | Pipeline com LLM visual | por dúvida das peças |

## 5. Diagramas

### 5.1 Arquitetura atual

```mermaid
flowchart TD
  P[Pessoa: chat ou voz] --> R[AgentRuntime]
  R --> AI[attachmentIntent - fast]
  R --> S[Sophia - strong]
  S --> MEM[compactContext - fast]
  S -->|delega| OK[Conhecimento Organizacional - sol]
  S -->|delega| RG[Registros do Sistema - sol]
  S -->|delega| CM[Administrador de Contexto - sem IA]
  S -->|delega| AU[Inspetor de Auditoria - sem IA]
  S -->|delega| DQ[Qualidade Documental - visão]
  S -->|delega| DP[Preparo de Documentos - visão + análise]
  S -->|ferramentas| T[record_search, record_statistics, case_search, client_folder_*, document_search, memórias...]
  OK --> QO[query_organization]
  RG --> PR[prepare_*_change] --> CARD[Cartão: confirmação humana]
  CM --> PC[person_context]
  AU --> AQ[audit_query]
  DP --> DQ
  R --> DR[Leitura de Documentos]
  PG[Página Peças / tarefa / Sophia] --> PREP[Preparo da peça - sol, sem agente]
  PREP --> CR[Criação de Peças - strong]
  CR --> CO[Correção de Peças - strong]
  PREP --> EV[Conferência na página - visão]
  MSG[Página Conversas] --> BR[Resumo de Conversa - fast]
```

### 5.2 Arquitetura alternativa proposta (a validar por experimento)

```mermaid
flowchart TD
  P[Pessoa] --> R[AgentRuntime]
  R --> S[Sophia - layout C, catálogo estável]
  S -->|ferramenta| PCX[Contexto da pessoa: uma leitura única]
  S -->|ferramenta| AQ[Auditoria]
  S -->|ferramenta ou agente, conforme o A/B| QO[Organização]
  S -->|especialista| RG[Registros do Sistema] --> CARD[Cartão: confirmação humana]
  S -->|pipelines| DOC[Documentos: leitura, qualidade, preparo]
  DOC --> CFG[Configuração do escritório: nomes, pastas, obrigatórios]
  PG[Peças] --> SEL[Guias por regra do tipo de peça + instruções por relevância]
  SEL --> GATH[Levantamento das informações - modelo] --> CR[Criação] --> CHK[Validações por código] --> CO[Correção, se medir valor]
```

## 6. Matriz de dependências

| Chama → | Sophia | Org. | Registros | Contexto | Auditoria | Qualidade | Preparo | Leitura | Criação | Correção | Resumo |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Sophia | — | delega | delega | delega | delega | delega | delega | usa a leitura dos anexos | pede pelo cartão | pede pelo cartão | — |
| Registros | — | — | — | usa `client_context` | — | — | — | lê anexos do lote | enfileira (cartão de peça) | enfileira | — |
| Preparo | — | — | — | — | — | inclui | — | reaproveita a leitura | — | — | — |
| Criação | — | — | — | usa `readPersonContext` | — | — | — | usa a leitura + conferência | — | passa a minuta | — |
| Correção | — | — | — | usa `readPersonContext` | — | — | — | usa a leitura | — | — | — |
| Resumo | — | — | — | usa `context.timeline` | — | — | — | — | — | — | — |

## 7. Sistema de instruções (três categorias)

| Categoria | Executor | Consumidores | Seleção | Precedência |
|---|---|---|---|---|
| Regras obrigatórias de negócio | código e banco (CHECK, FK, validações, adaptadores) | todos, sem passar pelo modelo | sempre aplicadas | **1ª**: nada as sobrescreve |
| Configurações estruturadas do escritório | código lendo dados validados | Preparo (nomes, pastas), Peças (assinaturas, endereçamento), Registros (padrões) | por chave (tipo de documento, tipo de peça) | **2ª** |
| Orientações interpretativas | LLM | Sophia (diretrizes), Peças (estilo, argumentação), Resumo | por relevância ao pedido e ao escopo declarado | **3ª**: orientam, nunca provam fatos nem mudam regras |

- **Conflitos:** uma orientação que contradiz regra é descartada no código, antes do prompt, e registrada; uma configuração inválida é recusada na gravação.
- **Tokens:** hoje as memórias do escritório entram pela data e todas as instruções aplicáveis entram inteiras nas peças. A proposta é selecionar pela ficha de contexto que já existe (`knowledgeContext`).
- **Testes:** casos com orientação contraditória, desatualizada (versão anterior) e irrelevante, conferindo que a regra prevalece e que a irrelevante não entra.
- **Escopo, autoria e versão:** cada item com dono, escopo (agente ou funcionalidade), versão e data; a ficha diz quando usar.
- **Não implementado:** a distribuição automática de instruções pelos agentes continua suspensa.

## 8. Gargalos comprovados

1. **[medido]** Entrada da Sophia: cerca de 12 mil tokens por chamada; a persona é cerca de 58% disso. Cache de 0% na primeira chamada no layout atual; 39% com C.
2. **[medido]** O cache com C fica limitado pela parte variável (histórico, dados e o catálogo com os esquemas, que aumentou a entrada em 10%).
3. **[medido]** O preparo das peças custou 2,3 vezes a redação e a revisão juntas, sem atribuição nem pedido.
4. **[medido]** Os serviços determinísticos gastam quase todo o tempo em ida e volta ao banco (us-west-2, cerca de 230 ms por viagem).
5. **[medido]** O nível `balanced` custa mais por token que o `strong`.

## Decisões do usuário (23/12/2026)

- **H2:** conversão em ferramentas aprovada conceitualmente, aguardando a validação da Sophia.
- **H8:** manter a implementação atual e considerar métricas de releitura.
- **H9:** investigar a detecção de página em branco e os títulos configuráveis, mantendo a visão como alternativa.
- Experimentos pagos suspensos; nenhuma mudança definitiva na arquitetura.

## 9. Hipóteses, experimentos e custo estimado

Custos estimados a partir dos valores medidos (pedido de chat com C: US$ 0,038; chamada do Conhecimento Organizacional: cerca de US$ 0,02; peça completa: cerca de US$ 2,12). São estimativas, não medidas.

| # | Hipótese | Experimento | Custo estimado |
|---|---|---|---|
| H1 | O Conhecimento Organizacional só agrega nas consultas encadeadas | A/B pronto, 23 casos, com C nos dois braços: rodada de desenvolvimento | cerca de US$ 2 (final em 3 rodadas: cerca de US$ 6) |
| H2 | Contexto e Auditoria como ferramentas mantêm o mesmo resultado | Teste de equivalência sem modelo (mesma saída) + 4 casos dos evals | gratuito + cerca de US$ 0,20 |
| H3 | Um catálogo estável no começo do prompt aumenta o cache da Sophia além dos 40% | Variante C2 (catálogo fixo e ordenado, esquemas fora do fim) nos evals gerais | cerca de US$ 1,20 por rodada |
| H4 | A Sophia preenchendo os contratos de cadastro direto piora a precisão ou pesa no contexto | A/B/C dos Registros, cerca de 14 casos (simples, lote, incompleto, contraditório, duplicado, de documento) | cerca de US$ 1,50 (desenvolvimento) |
| H5 | A escolha de guias por regra do tipo de peça dá o mesmo resultado que o modelo | Comparar `chooseKnowledge` com a regra. **[medido]** Só há 1 geração gravada, e `pleadings.generation_instructions` guarda as instruções escolhidas, não os guias. Rodar só a etapa de escolha, que é barata, em casos fictícios | cerca de US$ 0,20 (10 casos, só a escolha) |
| H6 | A revisão das peças corrige mais do que introduz | Diferença antes e depois da revisão + leitura humana de uma amostra. **[medido]** As mudanças da revisão não são gravadas (`pleadings.generations` não tem esse campo), então é preciso gerar peças de teste guardando a minuta antes e depois | cerca de US$ 2 por peça; 3 peças fictícias: cerca de US$ 6 |
| H7 | Parte do Resumo de Conversa é composição determinística | A/B/C com cerca de 10 conversas fictícias | cerca de US$ 0,10 |
| H8 | Há leituras de documento refeitas sem necessidade | Consulta de leitura em `documents.documents` (hash, contagem de processamentos) | gratuito |
| H9 | Em PDF nativo, parte da qualidade documental dispensa a visão | Benchmark local com PDFs sintéticos nativos | gratuito (pod só se comparar com a visão) |
| H10 | Encadear operações numa mesma rodada (mais autonomia) melhora pedidos compostos | Casos compostos nos evals, layout atual contra uma rodada extra permitida | cerca de US$ 1 |

## 10. Ordem recomendada

1. **Gratuitos:** H2 (equivalência), H8 e H9. Não gastam crédito e já decidem parte dos componentes.
2. **H1** (A/B do Conhecimento Organizacional, cerca de US$ 2): já autorizado e pronto; com C nos dois braços, se o usuário decidir ligar C.
3. **H3** (catálogo estável, cerca de US$ 1,20): pode aumentar a economia de todos os testes seguintes.
4. **H4** (Registros, cerca de US$ 1,50).
5. **H7 e H10** (cerca de US$ 1,10 juntos).
6. **Peças:** H5 primeiro (só a etapa de escolha, cerca de US$ 0,20); H6 e os A/B/C completos (cerca de US$ 2 por peça e variante) depois, quando houver crédito.

## 11. Impacto esperado (estimativas, a confirmar)

- **Custo:** a maior alavanca continua sendo o contexto da Sophia (H3, em cima dos −17,6% já medidos com C); em seguida, o preparo das peças (H5).
- **Qualidade:** os serviços determinísticos e os pipelines visuais não devem mudar; o ganho de qualidade provável está no encadeamento (H10) e na seleção de instruções por relevância.
- **Desempenho:** menos uma chamada por consulta organizacional simples (H1) e, nos serviços determinísticos, latência ligada à distância do banco (a migração para `sa-east-1` já está prevista para a produção).

## 12. Resultados dos experimentos gratuitos (23/12/2026)

### H2: Administrador de Contexto e Inspetor de Auditoria como ferramentas [medido]

`scripts/check-tool-equivalence.mjs`, banco real, Usuária de Avaliação, só leitura, 5 repetições com a ordem alternada:

| Consulta | Mesmo texto | Mesmas fontes | Ferramenta | Agente | Diferença |
|---|---|---|---|---|---|
| Contexto (CPF) | sim | sim | 957 ms | 947 ms | −10 ms |
| Contexto (nome, com foco) | sim | sim | 1.209 ms | 1.208 ms | −1 ms |
| Auditoria (resumo) | sim | sim | 1.611 ms | 1.604 ms | −7 ms |
| Auditoria (história de um cliente) | sim | sim | 1.187 ms | 1.187 ms | +1 ms |

**Conclusão:** a saída é idêntica byte a byte, e a casca de agente não custa tempo mensurável (diferença dentro do ruído). O que muda ao convertê-los é só o rótulo: como aparecem no catálogo da Sophia (agente ou ferramenta), o tipo do passo no trace e a atribuição em `ai.usage` (sem modelo, nada a atribuir). O desktop não depende desses ids. O único efeito possível é o modelo tratar "ferramenta" de outro jeito que "agente" no catálogo, o que só uma rodada de evals mede (casos de contexto e auditoria, cerca de US$ 0,20, suspensa). **Recomendação:** converter em ferramenta é seguro e reduz abstração, sem ganho de custo ou latência.

**Implementado em 23/12/2026 (decisão do usuário), desligado:** constante `DETERMINISTIC_SERVICES` em `settings.ts` (`'agent'` padrão, `'tools'` liga). `contextManagerTool` e `auditInspectorTool` oferecem o mesmo serviço com o mesmo id, esquema, descrição e saída, como ferramenta. Achado no caminho: como agente, cada chamada passa por `executeAgentTask`, que autoriza mais uma vez além da autorização da própria ferramenta; como ferramenta, a chamada autoriza uma vez só (economia esperada de uma ida e volta, cerca de 236 ms por chamada [estimativa pela medida da seção 13]). Testes sem custo (`tests/deterministic-services.test.mjs`): mesma saída e fontes, uma autorização em vez de duas, sessão recusada para antes do banco nos dois caminhos, e pela Sophia, nos dois layouts, a fonte é aceita e o passo aparece no trace com o mesmo nome (como `tool` ou `subagent`). Falta a rodada paga com a Sophia real (cerca de US$ 0,20), suspensa.

### H8: leituras de documento refeitas [medido + código]

- **Dados:** 14 documentos ativos, todos de cliente e já lidos, sem nenhum conteúdo repetido (sha256). Na trilha de auditoria, nenhum dos 276 documentos históricos passou de 4 atualizações; o ciclo normal tem 2 ou 3 (reservar a leitura e concluir).
- **Código:** documento lido não é lido de novo (`clientContext` e `process` voltam cedo em `ready`); a leitura do anexo vira o contexto do arquivo guardado (`linkClientContext`, `clientContextFromReading`); a inspeção reaproveita páginas já vistas; a ficha de conhecimento só é refeita quando o conjunto muda (hash); a leitura de autos guarda etapas (`TreatmentCheckpoints`).
- **Conclusão:** nenhum reprocessamento redundante observado. **Duas lacunas:** (1) não há reaproveitamento por conteúdo entre documentos diferentes (o mesmo arquivo enviado duas vezes seria lido duas vezes; possível, não observado); (2) o banco não registra quantas vezes cada documento foi lido (`documents` tem log próprio, sem cópia do registro nem detalhe da mudança), então essa conferência depende do padrão das atualizações.

### H9: triagem sem visão em PDF nativo [medido]

`scripts/bench-triage.mjs` no container (Poppler), 12 PDFs nativos sintéticos com dados fictícios, sem modelo:

| Resultado | Documentos |
|---|---|
| Resolvidos sem visão (4) | comprovante de residência, situação cadastral no CPF, notificação de indeferimento, contracheque sem CNPJ |
| Para a visão, corretamente (6) | contracheque com CNPJ do empregador, certidão com filiação, declaração com declarante, contrato, laudo, procuração |
| Para a visão sem necessidade aparente (2) | página em branco (o código poderia detectar); conta de energia (título fora da lista fixa) |

- 12 de 12 conforme o esperado; 11 a 50 ms por página na máquina local.
- **Conclusão:** em PDF nativo, a triagem funciona como desenhada, mas cobre poucos tipos, porque a lista de títulos é fixa e as regras são conservadoras (um único número de documento, sem filiação ou declarante). Em documentos digitalizados, ela já tinha resolvido 0 de 376 páginas (11/12). O ganho real depende da proporção de PDFs nativos nos lotes, que não foi medida.
- **Oportunidades sem modelo:** detectar página em branco antes da visão e levar a lista de títulos para a configuração do escritório (categoria 2 da seção 7).
- **Atenção:** a triagem confirma tipo e titular, mas não avalia a qualidade da imagem (devolve `findings` vazio). Em PDF nativo isso é razoável, porque não há digitalização; em imagem, não.

## 13. Latência dos serviços determinísticos (23/12/2026) [medido]

`scripts/bench-latency.mjs`, dentro do container do worker (mesmo caminho de rede da produção), Usuária de Avaliação, só leitura; medianas de 5 execuções. O tempo do servidor vem de `EXPLAIN ANALYZE` repetido na mesma identidade, em sessão desfeita.

| Medida | Valor |
|---|---|
| Ida e volta ao banco (`SELECT 1` numa conexão aberta) | 228 ms |
| Obter conexão já aberta do pool | 0 ms |
| Abrir uma conexão nova (TLS + autenticação no pooler) | 1.331 ms |
| Autorização da Sophia a cada etapa (perfil + pedido ainda ativo, em paralelo) | 236 ms |

| Operação | Total | Obter conexão | Abrir sessão (autorização do serviço) | Comandos | SQL no servidor | Rede e protocolo | Aplicação e serialização |
|---|---|---|---|---|---|---|---|
| Contexto (CPF) | 973 ms | 0 | 465 ms | 3 | 33 ms | cerca de 940 ms | 0,8 ms |
| Contexto (nome, com foco) | 1.236 ms | 0 | 469 ms | 4 | 61 ms | cerca de 1.170 ms | 1,0 ms |
| Auditoria (resumo) | 1.631 ms | 0 | 468 ms | 4 | 467 ms | cerca de 1.160 ms | 0,3 ms |
| Auditoria (história de um registro) | 1.212 ms | 0 | 466 ms | 3 | 301 ms | cerca de 910 ms | 0,3 ms |

Sequencial e concorrente (leitura de contexto, pool de 4 por processo): 8 em sequência levaram 7.543 ms (943 ms cada); 8 ao mesmo tempo, 3.180 ms, com espera mediana de 1.517 ms (maior: 2.244 ms) para obter a conexão. As que não acharam conexão aberta tiveram de abrir uma nova (cerca de 1,3 s).

**Onde está o tempo:**
1. **Rede, de longe:** cada comando custa cerca de 228 ms de ida e volta até us-west-2. A leitura de contexto faz de 3 a 4 comandos, e só cerca de 3% a 5% do tempo é SQL.
2. **Abertura da sessão (autorização do serviço):** cerca de 465 ms, quase o dobro de uma ida e volta, embora seja um único envio (`BEGIN`, identidade e `current_actor_id`). Vale investigar por que custa duas viagens.
3. **SQL relevante só na auditoria:** 467 ms no resumo e 301 ms na história de um registro. Ali há espaço de otimização (índices ou contagens).
4. **Aplicação e serialização:** cerca de 1 ms; desprezível.
5. **Conexões novas:** 1,3 s cada. Com mais de uma operação ao mesmo tempo, o pool de 4 (com uma só aquecida) força aberturas.
6. **Autorização da Sophia a cada etapa:** 236 ms em cada passo de modelo ou ferramenta (a primeira etapa é dispensada e as simultâneas são compartilhadas). Num pedido com 4 a 6 etapas, isso soma cerca de 1 a 1,4 s, só de autorização. **[inferência]** É o custo determinístico mais repetido por pedido.

**Hipóteses de otimização (não implementadas):** juntar os comandos de cada serviço numa ida e volta só; entender as duas viagens da abertura da sessão; reaproveitar a autorização por alguns segundos dentro do mesmo pedido; ajustar o pool (mais conexões aquecidas); otimizar as consultas da auditoria; e, a mais efetiva, a migração do banco para `sa-east-1`, já prevista para a produção (a ida e volta deve cair para dezenas de milissegundos; estimativa, não medida).

### 13.1 Investigação das três causas (23/12/2026, decisão do usuário) [medido]

Decisões: investigar agora o agrupamento de comandos, a abertura da sessão e as consultas da auditoria; aquecimento do pool depois; **sem cache de autorização por enquanto** (não comprometer a atualização das permissões nem o cancelamento); `sa-east-1` continua prevista para a produção. Nada foi alterado.

**Abertura da sessão (465 ms): causa encontrada.** A abertura em si é uma ida e volta (225 ms, `scripts/bench-session.mjs`; `current_actor_id` leva 0,4 ms no servidor). O excesso vem da leitura anterior: em `withSession` (`record-management.ts`), a sessão somente leitura dispara `COMMIT` sem esperar e devolve a conexão ao pool logo em seguida. A próxima sessão pega a mesma conexão e o comando dela fica na fila atrás desse `COMMIT`. Medido (`scripts/bench-commit.mjs`): duas leituras seguidas abrem em 461 ms (mediana); com 400 ms de pausa entre elas, em 231 ms. Ou seja, cada chamada de serviço logo depois de outra paga uma ida e volta a mais (cerca de 228 ms). Correção possível, não feita: esperar o `COMMIT` antes de devolver a conexão, ou mandar o `COMMIT` junto do último comando.

**Consultas da auditoria: causa encontrada.** A função `audit.event_action(event_type)` tem `SET search_path`, o que impede o Postgres de embuti-la na consulta; ela roda como chamada separada para cada evento. Medido no mês (11.163 eventos): contar 2 ms; contar com `event_action` 423 ms; agrupar por origem 9 ms sem ela e 109 ms com ela (`scripts/bench-audit-sql.mjs` e consulta direta). No resumo, `event_counts` (202 ms) e `event_breakdown` (271 ms) gastam quase tudo nessa função; na história de um registro, a busca pelo nome varre `events_overview` inteira (269 ms, 11.163 linhas), que também calcula a ação por evento. A consulta seguinte da história leva 12 ms. Correção possível, não feita (DDL, exige aprovação): tornar `event_action` embutível (sem `SET search_path`, operadores qualificados) ou gravar a ação numa coluna. O tempo cresce com o volume de eventos.

**Agrupamento de comandos [contagem + estimativa]:** o resumo da auditoria faz 3 consultas independentes, em sequência, depois da abertura (`event_counts`, `event_breakdown`, `failures.summary`); a história, 2; a leitura de contexto, de 3 a 4. Juntar as consultas de cada serviço num único envio economizaria cerca de (n − 1) × 228 ms: até cerca de 450 ms no resumo e de 450 a 700 ms no contexto [estimativa pela ida e volta medida]. Somado à correção do `COMMIT`, uma chamada de serviço cairia para perto de duas idas e voltas (abertura + consultas).

## 14. Próximas investigações pedidas pelo usuário

- **Capacidades da Sophia:** Planning (planejar e encadear operações), Recovery (perceber resultado insuficiente e buscar alternativa) e Context Engineering (selecionar o conhecimento relevante a cada situação). São as hipóteses H10, H3 e a seleção por relevância da seção 7; vão para um desenho próprio, com casos e custo, antes de qualquer execução.

## 15. Casos de avaliação

Versionados em `edict-backend/evals/cases.mjs`: 35 casos gerais e 23 do A/B organizacional (com o grupo de consultas encadeadas), com dados fictícios. Os conjuntos de H4, H7 e H10 estão descritos acima e serão escritos quando cada experimento for autorizado. Falha de ferramenta, de infraestrutura, cancelamento e execução repetida já têm cobertura nos testes e scripts de idempotência (`check-run-recovery.mjs`, `check-run-attempt.mjs`, `check-database-resilience.mjs`).
