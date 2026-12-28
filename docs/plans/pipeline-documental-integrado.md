# Pipeline documental integrado (plano, 23/12/2026)

Plano da reestruturação da arquitetura documental do Edict, pedido pelo usuário em 23/12/2026. Este documento é só o plano. Nada da arquitetura atual muda aqui, nenhuma avaliação paga roda e o banco não é alterado.

**Princípio (decisão do usuário):** extrair uma vez, compartilhar os resultados, validar quando necessário e reinterpretar somente quando houver justificativa.

**Base:** [diagnóstico dos agentes documentais](diagnostico-agentes-documentais.md), com o mapa das chamadas, as repetições, a triagem, a ficha de trabalho e as decisões do usuário. Também: [auditoria dos agentes](auditoria-dos-agentes.md) (H8, H9), [diagnóstico de custos](diagnostico-de-custos-de-ia.md) e [documentos e acervo](../application/19-documentos-e-acervo.md).

Marcações: **[código]** visto no código; **[medido]** medido sem modelo ou lido em `ai.usage`; **[estimativa]** a conferir.

## Ordem das etapas

A ordem proposta pelo usuário foi mantida no conteúdo, mas três dependências técnicas mudam a sequência:

1. **Medir antes de mudar.** A validação da triagem (etapa 2 do usuário) depende da base de avaliação (9) e da medição por etapa (8). Sem elas, não há como saber se o tipo e o titular tirados do texto estão certos, nem quanto se economiza. Por isso, a parte gratuita da avaliação e a medição mínima vêm logo depois do diagnóstico.
2. **Tipos comparáveis antes de compartilhar.** Para uma etapa confirmar ou contestar o tipo de outra, os dois precisam falar a mesma língua. O catálogo de tipos (6) vem antes do compartilhamento (4).
3. **A transcrição na inspeção (5) depende da ficha (3):** o texto transcrito precisa de um lugar comum para ser reaproveitado.

| Nova ordem | Etapa                                 | Origem na lista do usuário | Estado                                                                                      |
| ---------- | ------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------- |
| 1          | Diagnóstico documental                | 1                          | ✅ concluída                                                                                |
| 2          | Base de avaliação e medição por etapa | 8 e 9 (parte gratuita)     | ✅ concluída (sem gasto)                                                                    |
| 3          | Triagem determinística de PDFs        | 2                          | ✅ ligada em 28/12 (bloco 1)                                                                |
| 4          | Ficha documental unificada            | 3                          | ✅ ligada em 28/12 como registro (bloco 1)                                                  |
| 5          | Catálogo de tipos do escritório       | 6                          | ✅ banco aplicado (catálogo vazio); tela e uso no tratamento na etapa 6                     |
| 6          | Compartilhamento entre agentes        | 4                          | ✅ ligado em 28/12 com os 13 tipos do escritório (bloco 2)                                  |
| 7          | Inspeção e transcrição integradas     | 5                          | ✅ ligada em 28/12 (bloco 1)                                                                |
| 8          | Integração com RAG e Peças            | 7                          | 🟡 implementada atrás de `DOCUMENT_EVIDENCE` (desligada) |
| 9          | Avaliação comparativa paga            | 9 (parte paga)             | ✅ executada (US$ 2,96 com a rodada da etapa 10)                                            |
| 10         | Consolidação e ativação               | 10                         | 🟡 blocos 1 e 2 ligados, menos `DOCUMENT_EVIDENCE`                                          |

**Orçamento:** sobra cerca de US$ 1,85 de crédito na OpenAI, e as avaliações pagas estão suspensas. As etapas 2 a 6 avançam sem gasto. Todo gasto fica concentrado na etapa 9, uma rodada por hipótese, com teto e reserva por caso (`evals/run.mjs`).

## Decisões do usuário (23/12/2026, depois do plano)

| Pendência                           | Decisão                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------ |
| Histórico de alterações do catálogo | permanente, enquanto o catálogo existir                                              |
| Nome dos arquivos                   | configurável por tipo, com um padrão global                                          |
| Pendências e divergências           | aparecem na tela; avaliar primeiro se a ficha existente basta, antes de criar tabela |
| Contestação de tipo                 | retém para conferência quando compromete a classificação ou o destino (pasta, nome)  |

**Ressalvas para a etapa 2:**

- o resultado esperado é definido de antemão, porque a visão também erra;
- documento atribuído ao titular errado é falha **crítica**;
- a base precisa ter múltiplos titulares, páginas ausentes, digitalizações ruins e informações contraditórias;
- as métricas saem separadas por tipo de documento e por método de extração;
- **o critério de 95% mede a precisão contra o resultado correto conhecido**, e a concordância com a visão é uma métrica complementar.

## Arquitetura atual [código]

```mermaid
flowchart TD
    A[Arquivo original] --> I{Intenção do anexo<br/>modelo fast}
    I -->|perguntar| R[Leitura de Documentos<br/>texto do PDF + transcrição visual + entendimento]
    I -->|guardar| G[Pasta do cliente]
    I -->|tratar| Q[Qualidade Documental<br/>visão em TODA página]
    Q --> P[Preparo<br/>agrupamento por modelo:<br/>decide o tipo de novo]
    P --> S[Fatos e resumo por documento:<br/>decide o tipo de novo]
    G --> C[Contexto do cliente<br/>entendimento refeito com o cliente]
    R --> X[(Extração do anexo<br/>presa à conversa)]
    S --> M[(Manifesto no Backblaze<br/>clients/.../contexts)]
    C --> M
    M --> V[(documents.sections<br/>trechos + embeddings)]
    M --> T[Peças: leitura já feita +<br/>nova olhada na página original]
    Q -.->|pontos de controle temporários| K[(arquivos de análise<br/>limpos diariamente)]
    P -.-> K
```

- Cada fluxo guarda o próprio resultado: a extração do anexo, a inspeção, os fatos e o manifesto.
- Tipo e titular são decididos três vezes no tratamento.
- A página digitalizada é vista, mas não é transcrita.

## Arquitetura pretendida

```mermaid
flowchart TD
    A[Arquivo original] --> B[Triagem determinística<br/>por página]
    B -->|texto legível| C[Extração de texto<br/>código]
    B -->|dúvida, imagem, digitalizada| D[Inspeção visual<br/>+ transcrição, se aprovada]
    B -->|em branco| E
    C --> E[(Ficha documental<br/>por arquivo, versionada)]
    D --> E
    J[Catálogo de tipos<br/>do escritório] --> P
    E --> P[Agrupamento<br/>confirma ou contesta tipo e titular]
    P --> E
    E --> L[Leitura: fatos e entendimento<br/>com tipo e titular como dados]
    L --> E
    E --> V[Regras do código<br/>titular, retenção, pasta, nome]
    V --> K[Documento processado<br/>manifesto = foto final da ficha]
    K --> RAG[(Trechos e embeddings<br/>do texto da ficha)]
    K --> PEC[Peças<br/>página original só para conferir]
    K --> SO[Sophia]
```

A ficha é uma estrutura de dados, não um serviço novo. As etapas continuam onde estão (`quality.ts`, `agents/document-quality.ts`, `archive.ts`) e passam a ler e escrever nela.

---

## Etapa 1 — Diagnóstico documental ✅

- **Objetivo:** saber onde há repetição de interpretação, o que já é compartilhado e o que pode ser configuração.
- **Resultado:**
  - [diagnóstico documental](diagnostico-agentes-documentais.md);
  - o teste de contagem `tests/document-call-map.test.mjs`: 5, 7 e 11 chamadas por lote;
  - a comparação das páginas retidas, `scripts/compare-review-pages.mjs`: 5 de 6 iguais;
  - os sinais dos PDFs com texto, `scripts/bench-native-signals.mjs`: 32 de 38 páginas sem visão.
- **Limitações registradas:**
  - Qualidade e Preparo não têm uso medido desde que o `ai.usage` existe;
  - os agrupamentos reais não ficam guardados;
  - os PDFs são sintéticos.
- **Estado:** concluída.

## Etapa 2 — Base de avaliação e medição por etapa

- **Objetivo:** ter uma referência medida, gratuita e repetível, antes de qualquer mudança: o que cada etapa custa, quantas chamadas faz e se acerta.
- **Problema atual:**
  - O `ai.usage` registra o tratamento como funcionalidade `documents`, por agente (`document_quality`, `document_reading`…), mas sem a etapa (inspeção, agrupamento, fatos, resumo) e sem o documento.
  - Não há base de documentos fictícios com o resultado esperado conhecido; os evals da Sophia cobrem o chat, não o tratamento.
- **Decisões já tomadas:**
  - dados só fictícios;
  - o teste de contagem é a referência das chamadas;
  - separar o que é gratuito do que é pago.
- **Decisões pendentes:** onde gravar a etapa de cada chamada: no próprio `ai.usage` (o que exige mudança no banco) ou só no trace (`traces.steps`, que já existe).
- **Tarefas:**
  1. **Base versionada** `evals/documents/`: PDFs e imagens fictícios gerados por script (sem dados reais), cada um com o esperado (tipo, titular, agrupamento, páginas retidas, fatos com página). Os lotes cobrem:
     - nativo, digitalizado e misto;
     - frente e verso;
     - dois titulares;
     - página em branco, ilegível e girada;
     - contrato assinado;
     - modelos de INSS, banco e tribunal, com aparência de sistema e dados fictícios.
  2. **Avaliador por código** (como o `score.mjs`): compara o resultado com o esperado, campo a campo e por severidade. Misturar titulares é crítico; tipo errado é grave; título diferente é leve.
  3. **Execução com provedor falso** para conferir o próprio avaliador, e com o pod ou o provedor real só na etapa 9.
  4. **Medição por etapa no trace:** os passos já entram em `traces.steps`; marcar a etapa e o documento no nome do passo, sem mudar o banco.
- **Arquivos:** `edict-backend/evals/` (nova pasta `documents/`), `src/document-processing/quality.ts`, `src/agents/document-quality.ts`, `src/traces.ts`.
- **Dependências:** nenhuma.
- **Critérios de conclusão:**
  - a base tem pelo menos 15 lotes com o esperado;
  - o avaliador passa nos próprios testes;
  - uma execução com provedor falso produz o relatório completo (chamadas por etapa, páginas sem visão, campos certos e errados);
  - o detector de dados reais passa.
- **Testes:** testes do avaliador, sem custo; o teste de contagem continua passando.
- **Banco:** nenhuma mudança. Uma coluna de etapa no `ai.usage`, se for decidida, entra na etapa 10.
- **Gasto:** zero.
- **Riscos e reversão:** a base sintética pode não representar PDFs reais. Mitigação: os modelos de INSS, banco e tribunal reproduzem a estrutura real (cabeçalho, logotipo, tabela, assinatura), com dados fictícios. É código novo, sem efeito no tratamento, então reverter é apagar a pasta.
- **Executado (23/12/2026), sem gasto e sem mudança no banco:**
  - **Base:** `edict-backend/evals/documents/cases.mjs` tem 17 lotes, 19 documentos e 29 páginas, com o resultado definido pela construção de cada documento, nunca pela resposta de um modelo. Os lotes:
    - contrato nativo, assinado em imagem e rubricado em traço;
    - RG frente e verso digitalizado;
    - lote misto;
    - comprovante em nome do cônjuge;
    - dois titulares no mesmo lote;
    - certidão do filho com a cliente só na filiação;
    - página em branco no meio;
    - digitalização ruim;
    - página ausente;
    - CPF contraditório: nome da cliente com o CPF de outra pessoa;
    - extrato de banco e sentença com logotipo em todas as páginas;
    - indeferimento do INSS;
    - laudo girado;
    - contracheque;
    - procuração.

    Só pessoas fictícias, conferido em teste.

  - **Gerador:** `build.mjs` monta cada lote como PDF. Fora do container, a digitalizada é uma imagem vazia, suficiente para o provedor falso. No container, a página é renderizada pelo `pdftoppm` e degradada pelo `ffmpeg` (ruim, escura, girada), com texto legível de verdade. Um lote leva de 1,3 a 3,6 s; o layout é simples e não imita o documento real.
  - **Avaliador:** `score.mjs` compara campo a campo, com severidade:
    - crítico: titular trocado, nos dois sentidos;
    - grave: tipo, agrupamento, retenção que faltou, página ausente não apontada, fato sem página;
    - leve: retenção sem necessidade.

    Mede a precisão contra o esperado, por tipo de documento e por método (texto, misto, visão), e a cobertura da transcrição por método.

  - **Provedores falsos:** `providers.mjs` tem o `oracle`, que responde como um modelo perfeito a partir do esperado, e o `noisy`, que injeta 3 erros conhecidos. `run.mjs` roda o código real do tratamento (`preparePdf` e o resumo de cada documento) e recusa o provedor real até a etapa 9.
  - **Testes:** `tests/evals-documents.test.mjs`, 4:
    - o oráculo acerta todos os documentos;
    - o ruído é achado com a severidade certa, e a troca de titular sai crítica;
    - a rota de texto dá as mesmas respostas com menos visão.
- **Resultado com o oráculo:** precisão de 19 de 19 documentos.
  - A única falha é a **página ausente (grave): o tratamento não procura páginas faltando** ("Página 3 de 4" sem a 3). É uma lacuna real, que entra na ficha (etapa 4) como pendência.
  - Chamadas: 29 de inspeção (uma por página), 17 agrupamentos, 17 fatos e 17 resumos.
- **Com a rota de texto ligada (oráculo):** as **inspeções visuais caem de 29 para 9**; 20 páginas sem visão. Por método: 11 documentos pelo texto, 1 misto e 7 pela visão, todos certos. O oráculo não mede a qualidade do tipo tirado do texto, porque responde certo de qualquer jeito. Isso só a etapa 9 mede.
- **Medição por etapa:** já existe em produção. Cada chamada de modelo entra em `traces.steps` com o nome do contrato (`document_quality_pages`, `document_quality_grouping`, `document_treatment_facts`, `document_treatment_summary`), o modelo e os tokens (`ModelRouter`). **Falta** ligar cada chamada ao documento, que hoje fica implícito no pedido. Isso continua pendente, sem banco (nome do passo ou entrada do trace).
- **Atribuição das chamadas (23/12/2026, pedido do usuário):** `src/document-processing/attribution.ts`.
  - Cada etapa do tratamento vira um passo do trace (`document.inspection`, `document.grouping`, `document.holder_check`, `document.facts`, `document.summary`), com o lote (`source`), as páginas e, quando é de um documento só, a posição dele no lote (`document`).
  - As chamadas de modelo ficam dentro do passo, com o modelo, os tokens e a duração, como o `ModelRouter` já grava.
  - **O custo fica só na chamada**, então uma chamada de vários documentos (lote de inspeção, agrupamento) é contada uma vez e marcada `shared`. Repartir por documento é decisão do relatório, nunca um segundo registro.
  - O resultado **reaproveitado** dos pontos de controle vira um passo `reused` sem chamada. As páginas lidas por código (rota de texto, em branco) viram um passo com `method`.
  - Só ids e números de página, sem texto do documento.
  - Sem mudança no banco: fica em `traces.steps`, que já existe. `captureTrace` (`traces.ts`) roda um trabalho num trace em memória, para os evals e os testes.
- **Relatório por etapa** (`run.mjs`): passos, chamadas, tokens, custo, duração, reaproveitados, compartilhados e páginas sem modelo. O custo vem do `MODEL_PRICES`, sem o desconto de cache, porque o trace não guarda os tokens em cache: é o limite superior. Fica `null` quando o modelo não tem preço, como nos provedores falsos, nunca estimado.
  - Com a rota de texto e o oráculo: 9 chamadas de visão e 20 páginas sem modelo na inspeção; 17 agrupamentos compartilhados; 17 fatos e 17 resumos, um por documento entregue.
- **Testes:** mais 2 em `tests/evals-documents.test.mjs`:
  - toda chamada pertence a uma só etapa, cada página é inspecionada exatamente uma vez e o agrupamento é compartilhado;
  - na segunda execução com pontos de controle, a inspeção e o agrupamento saem como reaproveitados, sem chamada e com custo zero.
- **Limite:** a duração dos passos com provedor falso é perto de zero. A latência real só aparece com o modelo real (etapa 9) ou em produção.
- **Estado:** concluída.

## Etapa 3 — Triagem determinística de PDFs

- **Objetivo:** dispensar a visão nas páginas de PDF gerado por sistema que se leem pelo texto, sem perder qualidade.
- **Problema atual:** toda página vai para a visão (estratégia `'visual'`). Um contrato de texto de 4 páginas gasta 4 chamadas de visão de 7 [medido].
- **Decisões já tomadas:**
  - rota de texto atrás de `NATIVE_TEXT_TRIAGE` (desligada), na dúvida a visão;
  - o modelo continua no agrupamento;
  - o digitalizado não muda.
- **Já feito (`e255202`):**
  - `src/document-processing/native-pages.ts` e a integração em `quality.ts`;
  - 9 testes;
  - a conferência com o Poppler no container.
- **Decisões pendentes:** os critérios de ativação abaixo e se a rota começa por tipo de lote (só lotes 100% nativos) ou por página.
- **Tarefas:**
  1. Rodar a base da etapa 2 com a chave ligada e desligada, com provedor falso: conferir as rotas por página e as chamadas.
  2. Medir, nos modelos de INSS, banco e tribunal, quantas páginas cada um manda para a visão, e por quê. Logotipo, rodapé com imagem e tabela são os riscos.
  3. Comparar o tipo e o titular tirados do texto com os da visão: rodada paga, na etapa 9.
- **Critérios de ativação (propostos):**
  - Na base: nenhuma falha crítica (titular trocado ou documento de outra pessoa aceito) e o tipo do documento final igual ao do caminho visual em pelo menos 95% dos documentos.
  - Pelo menos 50% menos chamadas de visão nos lotes nativos.
  - Toda página na rota de texto com o motivo registrado no trace.
- **Retorno à visão (já no código):**
  - texto não extraído, invisível ou danificado;
  - página ou texto girado;
  - menos de 80 caracteres;
  - imagem que não se repete em todas as páginas, curva, campo ou anotação;
  - dois ou mais CPFs na página;
  - falha da leitura do texto.
- **Arquivos:** `src/document-processing/native-pages.ts`, `quality.ts`, `triage.ts` (a lista de títulos continua para a rota antiga), `src/settings.ts`.
- **Dependências:** etapa 2.
- **Testes:**
  - `tests/native-pages.test.mjs` e `tests/document-call-map.test.mjs`, com a chave ligada como caso novo;
  - a base da etapa 2.
- **Banco:** nenhuma mudança.
- **Gasto:** zero até a etapa 9. A rodada comparativa fica na etapa 9 [estimativa: 15 lotes × 2 caminhos, perto de US$ 1, a conferir].
- **Riscos e reversão:**
  - um titular de outra pessoa sem CPF na página passaria despercebido. A visão também falha quando não lê o titular, mas é preciso medir os dois;
  - reverter é desligar a chave.
- **Executado sem custo (23/12/2026):**
  - **Registro de cada decisão** (pedido do usuário): um passo `document.triage` por lote no trace, com:
    - a rota e o motivo de cada página;
    - os sinais lidos (caracteres, proporção de letras, imagens, imagens repetidas, maior imagem em fração da página, curvas, anotações, rotação, texto girado, invisível, danificado e desenhado);
    - o tempo da triagem;
    - o recuo para a visão: "leitura do texto indisponível" ou "número de páginas diferente", que manda todas as páginas para a visão;
    - as chamadas de visão evitadas: uma por página no perfil padrão.

    Página já guardada aparece como `kept`; dois ou mais CPFs, como visão. Só números e sinais, sem texto do documento, conferido em teste.

  - **Relatório da triagem nos evals** (`run.mjs`): páginas por rota e motivo, visões evitadas, recuos e tempo.
  - **Base no container, com digitalizadas de verdade (`--raster=poppler`) e a rota ligada:**
    - 20 de 29 inspeções visuais evitadas (69%), nenhum recuo;
    - motivos: 19 pelo texto, 1 em branco, 7 digitalizadas, 1 assinatura em imagem, 1 rubrica em traço;
    - os logotipos do extrato e da sentença não mandaram as páginas para a visão;
    - com o oráculo, a precisão ficou igual: 19 de 19.
  - **Tempo:** 6 ms nos 17 lotes com a extração pronta. Com o `pdftotext`, 263 ms nas 29 páginas: mediana de 14 ms e no máximo 23 ms por lote.
  - **Defeito achado pelos testes e corrigido:** o `pdftotext` não recebia a codificação. No Windows, os acentos viravam `�`, e a página com texto era tomada como "texto danificado" e mandada para a visão. Agora é `-enc UTF-8`, explícito.
  - **Testes:** 3 novos em `tests/native-pages.test.mjs`:
    - a decisão completa no trace;
    - o recuo sem a leitura do texto, que onde o Poppler está instalado confere a leitura;
    - nenhum registro com a chave desligada.

    Suíte: 370, 364 passam, nenhuma falha.
- **O que falta para ligar:** a qualidade real do tipo e do titular tirados do texto, contra o resultado certo, na etapa 9 (paga, suspensa). Também faltam PDFs reais de sistemas, com dados fictícios: os modelos da base imitam a estrutura, não o arquivo real.
- **Estado:** parte gratuita concluída; a chave continua desligada em produção.

## Etapa 4 — Ficha documental unificada

- **Objetivo:** um formato único, versionado, que todas as etapas leiam e enriqueçam, em vez de cada uma guardar o seu.
- **Problema atual:** a informação está espalhada:
  - a extração do anexo, presa à conversa;
  - a inspeção e o agrupamento, em pontos de controle temporários limpos diariamente;
  - os fatos e o resumo, no manifesto do Backblaze.

  Nenhum desses formatos registra quem produziu cada campo nem se outra etapa discordou.

- **Decisões já tomadas:**
  - o desenho da ficha foi aprovado;
  - a confiança vai em categorias (`confirmado`, `inferido`, `incerto`, `contestado`), não em números;
  - começar sem tabela nova.
- **Decisões pendentes:**
  - a retenção da ficha no meio do tratamento: hoje os pontos de controle são diários;
  - se a tela vai mostrar pendências e divergências. Se for, isso pede uma tabela.
- **Estrutura (versão 1):**

```text
ficha (chave: sha256 do arquivo + versão do formato)
├─ versao: número do formato
├─ origem: id do documento, nome, sha256, total de páginas, área (chat ou cliente)
├─ paginas[] (chave: hash do conteúdo da página, como pageKeys)
│   ├─ rota: texto | visao | em_branco, com o motivo
│   ├─ texto: {valor, metodo: pdf | visao | ocr, cobertura}
│   ├─ inspecao: {tipo, identificacao, problemas[], rotacao}
│   └─ pessoas: [{nome, documento, papel: titular | filiacao | parte | outra}]
├─ documentos[]: {tipo (id do catálogo ou texto proposto), paginas[], titular, retencao: motivos[]}
├─ fatos[]: {texto, paginas[]}
├─ entendimento: {tipo, resumo, pontos[], incertezas[]}
├─ pendencias[]: {o_que, paginas[], motivo}
├─ divergencias[]: {campo, valores: [{valor, etapa}], resolvido_por}
└─ cada campo: {confianca, autoria: {etapa, modelo, versao_do_contrato, em}}
```

- **Persistência:**
  - **durante o tratamento:** nos arquivos de análise (`TemporaryDocuments 'analysis'`), no lugar dos pontos de controle, com a mesma chave por página;
  - **ao concluir, documento de cliente:** a ficha vira o manifesto que já existe (`clients/{cliente}/contexts/{documento}.json`, `extracted_key`), com páginas, pendências e divergências a mais. O manifesto já guarda transcrição, localizadores e análise;
  - **anexo do chat:** a ficha segue a retenção da conversa, como a extração de hoje.
- **Compatibilidade:** o manifesto antigo continua legível. A leitura aceita as duas versões (sem `versao` = versão 0), e documento antigo só ganha ficha completa se for reprocessado (critérios na etapa 6). Nenhuma conversão em massa.
- **Pedido do usuário (23/12/2026):** incluir a detecção de páginas ausentes e de numeração inconsistente ("Página 3 de 4" sem a 3, "1 de 3" seguida de "1 de 2"). Medida pela base da etapa 2, em que o lote `pagina-ausente` hoje falha como grave.
- **Tarefas:**
  1. Tipos TypeScript e validação (zod) da ficha, num arquivo próprio em `src/document-processing/`.
  2. Leitura das duas versões do manifesto.
  3. Gravação da ficha pelos pontos de controle atuais, sem mudar quem decide o quê. A ficha nasce como registro.
  4. **Páginas ausentes e numeração inconsistente** (ressalva do usuário: considerar reinícios de numeração, anexos e números que parecem paginação sem ser, como "Cláusula 3", "art. 4º", datas, valores e números de processo; só conta como paginação o padrão de página com posição de cabeçalho ou rodapé, e um reinício em "1 de N" abre uma nova sequência, como um anexo): por código, a partir do texto da página ("Página N de M", "fl. N", "N/M"). Uma sequência com buraco, repetição ou total diferente vira pendência na ficha e motivo de retenção. Na página digitalizada, depende do texto vindo da etapa 7, ou da identificação da inspeção enquanto ela não existir.
- **Arquivos:** `src/document-processing/archive.ts` (manifesto, `TreatmentCheckpoints`), `quality.ts`, `agents/document-quality.ts`.
- **Dependências:** etapa 2, para medir que nada piorou.
- **Critérios de conclusão:**
  - todo tratamento da base grava uma ficha válida;
  - o manifesto antigo continua sendo lido;
  - as chamadas de modelo ficam iguais às da referência (só registro, sem mudar decisão).
- **Testes:** validação da ficha, leitura das duas versões do manifesto e o teste de contagem inalterado.
- **Banco:** nenhuma mudança. O `extracted_key` já aponta para o manifesto.
- **Gasto:** zero.
- **Riscos e reversão:**
  - o manifesto cresce, e a ficha guarda texto pessoal: segue a retenção do documento, como hoje;
  - reverter é parar de gravar os campos novos; o leitor ignora o que não conhece.
- **Estado:** pendente.

- **Implementado (23/12/2026), experimental, sem banco e sem efeito nas decisões:** `edict-backend/src/document-processing/dossier.ts`, atrás de `DOCUMENT_DOSSIER` (desligada). Os seis requisitos do usuário:
  - **Versionamento:** a ficha tem `version: 1`, e cada etapa tem a versão do seu contrato (`STAGE_VERSIONS`). `readDossier` lê a ficha atual e converte o manifesto antigo do contexto do documento numa ficha de legado: texto e entendimento com autor `legacy` e confiança `inferido`. O que não se lê é recusado.
  - **Rastreabilidade:** cada informação é um campo com valor, confiança, autor (etapa, versão e data) e evidência (páginas), mais as etapas que a confirmaram.
  - **Confiança:**
    - `confirmado` quando outra etapa concorda, ou quando é fato de código (rota, texto do PDF, regras);
    - `inferido` quando vem de um modelo sozinho;
    - `incerto` para a página ilegível ou o resumo pendente;
    - `contestado` quando há divergência.
  - **Divergências:** valor diferente nunca sobrescreve, nem quando vem da etapa dona do campo. Vira registro em `divergences` (o valor mantido e o oferecido, com as etapas), e o campo passa a `contestado`. Hoje, a inspeção confirma ou contesta o tipo dado pelo agrupamento, e a leitura também: é a repetição do diagnóstico, agora com rastro.
  - **Reprocessamento seletivo:** `invalidate` limpa só o que a mudança afeta e devolve o que limpou:
    - página alterada → a página, os documentos dela e o que veio deles;
    - contrato novo de uma etapa → só o que ela escreveu com a versão antiga, e o que depende disso (fatos novos refazem o entendimento).

    `staleSlots` lista o que ficou para trás.

  - **Integridade:** o original e as páginas são só referência (id, nome, sha256, total). Página fora do arquivo e documento não agrupado são recusados.
- **Páginas ausentes e numeração inconsistente** (`paginationGaps`):
  - só contam marcas de página nas três primeiras e nas três últimas linhas ("Página 3 de 4", "Pág. 3/4", "3/4" sozinho na linha, "fl. 12" sozinho);
  - "1 de N" ou um total novo abre outra sequência, como um anexo;
  - apontam pendência: o buraco, a página repetida ou voltando, a sequência que termina antes do total e a que começa depois do 1;
  - cláusula, artigo, data, valor, número de processo e "página 3 de 4" no meio do texto não contam (testado).
- **No tratamento:** `preparePdf` monta a ficha a partir do relatório da inspeção, do agrupamento, do titular e da retenção, e grava nos pontos de controle (`dossier-v1` + sha256). O agente acrescenta a leitura de cada documento (`recordReadings`: tipo, fatos com página e entendimento). Nenhuma decisão lê a ficha ainda: isso é a etapa 6.
- **Na base da etapa 2** (`--dossier`):
  - com o oráculo e a rota de texto, **nenhuma falha**: a página ausente, antes uma lacuna grave, agora é apontada, sem alarme falso nos outros 16 lotes, e nenhuma divergência;
  - com os erros injetados, o tipo errado do contracheque ("Recibo") aparece como divergência entre o agrupamento e a inspeção, sem sobrescrever.
- **Testes:**
  - `tests/dossier.test.mjs`, 9: autoria, confirmação, divergência, invalidação por página e por versão, ficha de legado, integridade, páginas ausentes, anexo, numeração inconsistente e números que não são paginação;
  - mais 2 em `tests/evals-documents.test.mjs`.

  Suíte: 381, 375 passam, nenhuma falha.

- **Limites:**
  - a ficha ainda não substitui o manifesto do Backblaze (fica nos pontos de controle temporários);
  - a marca de página em cabeçalho é lida pelas linhas do texto, não pela posição na página;
  - na página digitalizada, a numeração depende da identificação da inspeção até a etapa 7.

## Etapa 5 — Catálogo de tipos do escritório

- **Objetivo:** o tipo de documento, a pasta, o nome e o reconhecimento viram configuração do escritório, fora do código.
- **Problema atual:** três listas fixas no código:
  - `preparedCategory` (pasta por palavras, em `client-documents.ts`);
  - os títulos da triagem (`triage.ts`);
  - o tipo em texto livre do modelo no agrupamento.
- **Decisões já tomadas:**
  - sinônimos ligados a um tipo canônico;
  - qualquer usuário ativo edita, sem permissões;
  - auditoria com autor, data, valor anterior e novo;
  - retenção para conferência configurável por tipo, sem passar por cima das regras obrigatórias;
  - regras de segurança, integridade e isolamento só no código.
- **Decisões pendentes:**
  - a política de retenção do histórico de alterações;
  - se o padrão de nome do arquivo é configurável por tipo ou continua único (`{CPF/CNPJ} - {título}.{ext}`);
  - em que página da tela o catálogo fica (Configurações?).
- **Desenho (primeiro em Markdown, no readme do schema `documents`; SQL só depois):**

| Tabela                            | Colunas                                                                                                                                                                                                                                                                                         | Observação                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `documents.document_types`        | `id`, `name` (único, é o título), `description`, `category` (`personal`, `office`, `financial`), `triage_markers` (frases de reconhecimento sem visão; vazio = sempre visão), `review_rule` (quando reter para conferência: validade, verso obrigatório; formato a definir), colunas universais | escrita direta, RLS, `audit.log_change()` |
| `documents.document_type_aliases` | `id`, `type_id` (FK), `alias` (único), colunas universais                                                                                                                                                                                                                                       | sinônimo → tipo canônico                  |

- **Histórico, valor anterior e novo:** o `audit.log_change()` já grava o autor, a data e a foto do estado novo (`audit.event_snapshots`, 90 dias), com a lista dos campos alterados. Para ter o antes e depois, há duas opções:
  1. a foto da alteração passa a incluir o valor anterior dos campos alterados, uma mudança no trigger comum que vale para todas as tabelas;
  2. o catálogo ganha a retenção do seu histórico.

  A política de retenção é decisão pendente (sugestão: o histórico do catálogo sem expirar, porque é configuração, não dado pessoal).

- **Uso no pipeline:**
  - o agrupamento recebe os nomes do catálogo e escolhe um; tipo novo fica como texto proposto;
  - a pasta vem do tipo, e `preparedCategory` fica como reserva;
  - a triagem antiga usa `triage_markers`;
  - a retenção junta a regra do tipo com as obrigatórias.
- **Arquivos:** `docs/database/supabase/documents/readme.md`, os SQLs nas sete categorias, `src/client-documents.ts`, `triage.ts`, `quality.ts`, e uma tela nova em Configurações (`CatalogPage`).
- **Dependências:** o desenho não depende de nada; o uso no agrupamento depende da etapa 4.
- **Critérios de conclusão:**
  - o catálogo está documentado e aprovado;
  - as tabelas estão criadas com auditoria;
  - a pasta e os títulos saem do catálogo;
  - a base da etapa 2 mostra o mesmo resultado ou melhor no tipo e na pasta.
- **Testes:**
  - SQL de verificação com o papel `edict_backend`;
  - o agrupamento com catálogo, com provedor falso;
  - a reserva para tipo fora do catálogo.
- **Banco:** **sim**, duas tabelas novas e, talvez, a mudança no trigger comum. Isso exige aprovação explícita antes.
- **Gasto:** zero, exceto na validação da etapa 9.
- **Riscos e reversão:**
  - um catálogo mal preenchido muda as pastas. Mitigação: a reserva do código e o histórico;
  - reverter é voltar a ler as listas do código, que continuam até a etapa 10.
- **Estado:** pendente (conceito aprovado).

- **Desenho (23/12/2026), para aprovação, sem SQL:** [readme do schema `documents`](../database/supabase/documents/readme.md#proposta-catálogo-de-tipos-de-documento-etapa-5-do-pipeline-documental-23122026-não-aplicada).
  - **Separação pedida pelo usuário:**
    - **tipo de documento**: o que ele é (`document_types`, `document_type_aliases`, `document_type_markers`);
    - **configuração do escritório**: o que fazer com cada tipo (`document_type_settings`, opcional: pasta, padrão de nome, retenção por frente e verso e por validade);
    - **regras de processamento**: só no código, como titular, isolamento, retenção mínima, CPF/CNPJ e nome limpo.
  - Também ficaram definidos: o identificador estável (uuid, sem `code`), o histórico permanente (proposta de antes → depois na foto do audit, com retenção por tabela), a ativação e inativação, a compatibilidade sem conversão em massa (ligação na ficha e busca por nome e sinônimo) e os tipos desconhecidos (tipo proposto na ficha, com pendência e a regra do código para a pasta).
- **Ressalvas do usuário sobre a ficha, já implementadas (`dossier.ts`, sem banco):**
  - **Confirmação independente:** a concordância só conta quando nenhuma das duas etapas recebeu a saída da outra (`basis`). Concordar com o que recebeu é reaproveitamento (`reusedBy`) e não sobe a confiança. No tratamento, o agrupamento recebe a inspeção e a leitura recebe o tipo, então a concordância delas é reaproveitamento.
  - **Resolução das divergências:** `resolveDivergence`, por uma regra ou por uma pessoa (com quem decidiu). O histórico guarda os dois valores e a resolução. O campo recebe o valor escolhido (`kept`, `offered` ou outro, como correção), assinado por quem decidiu; resolver duas vezes é recusado. `openDivergences` lista as abertas.
  - **Testes:** 2 novos em `tests/dossier.test.mjs`. Suíte: 383, 377 passam, nenhuma falha.

- **SQL (23/12/2026), aprovado, não aplicado:** escrito nos sete arquivos do schema `documents`, com as ressalvas do usuário: sinônimo ambíguo, conflito de marcadores, versão do catálogo para a ficha e padrão de nome validado. Conferido no banco real numa transação sempre desfeita: 23 de 23 (`edict-backend/scripts/check-document-catalog.mjs`). Detalhes no [readme do schema](../database/supabase/documents/readme.md#sql-escrito-23122026-não-aplicado).
- **Diagnóstico da auditoria (antes e depois, retenção por tabela):** no [readme do audit](../database/supabase/audit/readme.md#diagnóstico-valor-anterior-e-novo-e-retenção-por-tabela-23122026-nada-alterado). As fotos de alteração são 3% do total, e o acréscimo estimado fica abaixo de 1% do volume. A atomicidade já existe. O ponto de atenção é o valor antigo de dado pessoal: o prazo permanente fica numa lista fechada no SQL, só para configuração. Nada foi alterado.

- **Aplicado em 23/12/2026** (decisão do usuário: banco de testes, mudança versionada e reversível):
  - **Catálogo:** as quatro tabelas, as views, os triggers, o RLS e os grants. Os tipos inativos deixaram de travar sinônimos e marcadores, e a reativação confere os conflitos. Conferência: 27 de 27.
  - **Auditoria:** valor anterior só dos campos alterados; dado pessoal mascarado no antes e no depois; credenciais fora; foto permanente só para o catálogo e 90 dias para o resto. Conferência: 14 de 14, com regressão, atomicidade, retenção, compatibilidade e desempenho (cerca de 0,25 ms a mais por gravação auditada). As fotos anteriores, sem máscara, somem em até 90 dias. Os nomes de pessoas ficam sem máscara, à espera da confirmação do usuário.
  - **Falta da etapa 5:** a tela do catálogo em Configurações e o uso do catálogo no tratamento (agrupamento, pasta, marcadores), que entra com a etapa 6.

## Etapa 6 — Compartilhamento entre agentes

- **Objetivo:** Qualidade, Preparo e Leitura leem e escrevem a ficha, sem reinterpretar o que já foi decidido, salvo com justificativa.
- **Problema atual [código]:**
  - o tipo e o titular são decididos na inspeção, no agrupamento e no resumo;
  - quem pergunta sobre um anexo e depois o guarda paga o entendimento duas vezes;
  - não há registro de divergência entre as etapas.
- **Decisões já tomadas:**
  - aprovada a implementação experimental de passar o tipo e o titular adiante;
  - confirmar ou contestar, nunca sobrescrever em silêncio;
  - o modelo continua no agrupamento.
- **Decisões pendentes:** se a contestação de um tipo por uma etapa posterior retém o documento para conferência ou só registra a divergência.
- **Tarefas:**
  1. O agrupamento e o resumo recebem o tipo e o titular como dados, com o campo `contestacao` no contrato (valor e motivo, ou nulo), atrás de uma chave desligada.
  2. **Regra de escrita:** cada campo tem um dono (tabela "quem escreve o quê" do diagnóstico). Uma etapa que não é dona só confirma ou contesta, e o código grava a divergência.
  3. **Invalidação:** um campo é refeito só quando mudar o arquivo (sha256 da página), a versão do contrato da etapa dona ou um dado de que ele depende, por exemplo o tipo, quando o catálogo muda. Os outros campos são preservados, como já faz a chave `grouping-v5`.
  4. **Verificações independentes que continuam:**
     - o titular decidido por código (`documentHolder`);
     - a retenção por página em branco, ilegível ou de rotação incerta;
     - a leitura com o cliente em vista no contexto do cliente (parentesco, condição), que é outra pergunta, não repetição.
  5. O caminho "perguntar e depois guardar" reaproveita o entendimento geral do anexo; o contexto do cliente acrescenta só a parte do cliente.
- **Arquivos:** `quality.ts` (agrupamento), `archive.ts` (`summarizeTreatment`, `clientContextFromReading`), `agents/document-quality.ts`.
- **Dependências:** etapas 4 (ficha) e 5 (tipos comparáveis).
- **Critérios de conclusão:**
  - na base, o tipo e o titular finais iguais ou melhores que a referência;
  - nenhuma divergência sem registro;
  - menos tokens no resumo (o tipo vem pronto);
  - o teste de contagem atualizado com o novo número.
- **Testes:**
  - contestação registrada, com provedor falso;
  - invalidação por campo;
  - documento antigo sem ficha continua funcionando.
- **Banco:** nenhuma mudança.
- **Gasto:** zero até a validação da etapa 9 [estimativa: a mesma base, perto de US$ 1].
- **Riscos e reversão:**
  - o erro da inspeção passa a valer para todas as etapas. Mitigação: contestação e página original disponível;
  - reverter é desligar a chave.
- **Estado:** pendente.

- **Implementado (23/12/2026), atrás de `DOCUMENT_SHARING` (desligada), sem gasto.** Os cinco requisitos do usuário:
  - **A ficha como contrato:** cada documento registra o tipo do catálogo (`catalogTypeId`), a versão do catálogo usada (`source.catalogVersion`) e a pendência "tipo fora do catálogo". A inspeção e a leitura confirmam ou contestam o tipo com rastro (etapa 4).
  - **Sem reinterpretação redundante:**
    - o agrupamento recebe os tipos e sinônimos do catálogo e as páginas que o código já reconheceu pelos marcadores (`catalogType`);
    - o sinônimo vira o nome canônico por código (`resolveType`);
    - a pasta e o padrão de nome vêm da configuração do tipo, sem modelo.

    O titular continua decidido por código. Não há chamada nova: o tipo dado pela leitura é um campo da mesma chamada de resumo.

  - **Contestação independente preservada:** a leitura continua dizendo o tipo pelo conteúdo. Quando aponta **outro tipo do catálogo**, o documento fica retido para conferência (`contested`, decisão do usuário: compromete a classificação ou a pasta). Um tipo fora do catálogo fica só como divergência na ficha. A confirmação da pessoa (`acceptHeld`) guarda como está.
  - **Catálogo vazio:** o tratamento é igual ao de chave desligada, com as mesmas chamadas e os mesmos resultados (testado).
  - **Editar sem reconstruir o backend:** `CatalogReader` (`src/document-processing/catalog.ts`) lê `documents.document_catalog` com cache de 1 minuto. Numa falha de leitura, fica com o último catálogo bom ou com o vazio. A versão do catálogo entra na chave do plano de agrupamento guardado.
  - **Também:**
    - retenção quando só chega um lado (`back_side`), para o tipo configurado;
    - padrão de nome (`{tipo}`, `{titular}`, `{data}`);
    - pasta da entrega (`category` no `deliverPrepared`).
- **Tela** (`#/configuracoes/tipos-de-documento`, antes de Secrets):
  - tabela com nome, sinônimos, pasta, status, atualizado em e ações (editar, histórico, ativar/inativar, excluir);
  - modal com nome, descrição, pasta padrão, padrão de nome, validade e "reter quando só chegar um lado";
  - depois de salvo, sinônimos e frases de reconhecimento (frase e lugar) gravados um a um, com chips para remover.

  **Validação de conflitos:** o padrão de nome é conferido antes de gravar, com a mesma regra do banco. A frase curta não habilita o botão. Nome, sinônimo ou frase de outro tipo ativo é recusado pelo banco e vira aviso dizendo a regra. O histórico (`documents.document_type_history`, nova view) mostra quem mudou o quê e quando, com o antes e o depois.

  A view `documents.document_types_overview` passou a devolver os ids dos sinônimos, dos marcadores e da configuração.

- **Testes:**
  - backend: `tests/document-catalog.test.mjs`, 8 (sinônimo, marcador mais longo e empate, padrão de nome, cache e falha do leitor, contestação, catálogo vazio igual a desligado, integração com o tratamento). Suíte: 391, 385 passam, nenhuma falha;
  - desktop: `tests/core/document-types.test.mjs`, 5 (ponte), e um teste de interface em `tests/users.spec.ts` com o caminho completo da tela.
  - **Testes antigos de Configurações (investigados em 23/12/2026):** "catalog tabs follow the agreed order" e "catalog pagination" falhavam antes deste trabalho. O primeiro tinha duas causas: a lista de abas desatualizada e o servidor falso dos testes (`tests/users-fixture.ts`) ainda respondia só às RPCs antigas (`save_catalog`), sem as escritas diretas que os catálogos usam desde 06/12. O segundo esperava 100 linhas depois de limpar os filtros, mas o cache de navegação devolve as 105 já carregadas, sem buscar de novo. Os dois foram corrigidos e passam.
  - **Os outros 5 testes antigos de `users.spec.ts` (investigados e corrigidos em 23/12/2026, a pedido do usuário):**
    - "users reuses settings" e "admin form": o servidor falso não aceitava as escritas diretas de usuários (POST, PATCH com campos, DELETE), usadas desde 06/12. Ganhou essas rotas, com a mesma montagem de linha da RPC antiga (`saveUser`).
    - "only the updating row": o teste cobrava o esqueleto por célula, que virou uma barra única por linha em 22/12 (`TableSkeletonRow`). Também mediu a geometria antes da rolagem lateral que o clique do teste provoca numa janela estreita. As conferências foram atualizadas para o desenho atual, e as de geometria continuam. **Ele achou um defeito real:** a barra de carregamento ficava 0,5 px mais alta que a linha que substitui. Com bordas recolhidas, a linha conta metade da borda, e a barra somava 1 px inteiro; agora usa a mesma borda, transparente (`skeleton.css`), e a altura bate.
    - "global table and option skeletons": esperava 20 barras na paginação, mas a decisão de 11/12 é uma barra só no fim.
    - "settings reads views directly": pedia as opções do filtro por nome, que virou busca digitada em 21/12; a ponte recusava, como deve. Passou a usar um filtro que existe (status).

    Resultado: `users.spec.ts` com 26 de 26 e `test:core` com 113 de 113.
  - **Os outros arquivos de interface** (clientes, comercial, peças, login e janela): 74 passam e **23 falham, todos também no código sem a mudança do CSS** (conferido rodando os 23 sem ela). São falhas antigas, sobretudo do chat da Sophia, da barra da janela, de Conversas e de Clientes, e ficam para uma revisão à parte.

- **Limites:**
  - a validade em dias é guardada e mostrada, mas ainda não retém: falta a data do documento, que virá da leitura;
  - ~~salvar um tipo grava o tipo e depois a configuração~~ **corrigido em 23/12/2026:** o tipo e a configuração são gravados numa única transação por `documents.save_document_type` (SECURITY INVOKER, com o mesmo RLS, os mesmos grants e o mesmo audit), a única escrita do catálogo por função, a pedido do usuário. Um padrão de nome recusado não deixa o tipo pela metade (conferido no banco e no teste de interface).

## Etapa 7 — Inspeção e transcrição integradas

- **Objetivo:** a página digitalizada, quando passa pela visão, sai com o texto, que fica na ficha e serve à leitura, à busca e às Peças.
- **Problema atual [código]:**
  - o contrato da inspeção (`pageReview`) não tem texto;
  - o resumo de uma página digitalizada parte só da identificação;
  - o contexto fica com cobertura parcial;
  - as Peças olham a imagem de novo (`lookAtOriginal`).
- **Decisões já tomadas:** preparar o experimento; nada ligado sem medição.
- **Decisões pendentes:** se a transcrição entra no mesmo pedido da inspeção, com mais tokens de saída, ou num pedido próprio só para as páginas que a leitura vai precisar.
- **Tarefas:**
  1. Variante do contrato da inspeção com o campo `text`, atrás de uma chave.
  2. Comparação na base da etapa 2:
     - (a) inspeção atual mais transcrição separada (`document_transcription`);
     - (b) inspeção com texto;
     - (c) sem transcrição (hoje).

     Medir a fidelidade do texto (contra o texto conhecido do documento fictício), as omissões, os tokens, o custo e a latência.

  3. **Critério para segunda leitura:** página com texto `incerto` ou com problema (`blurred`, `dark`, `cropped`), ou pedido das Peças sobre um ponto ilegível.
- **Arquivos:** `quality.ts` (`pageReview`, `reviewInstructions`), `archive.ts` (`transcribe`), `pleadings/evidence.ts`.
- **Dependências:** etapas 2 e 4.
- **Critérios de conclusão:** a variante escolhida pela medição, com fidelidade igual ou melhor e custo total menor que (a); o texto reaproveitado pela leitura sem nova chamada.
- **Testes:** o contrato novo com provedor falso; o reaproveitamento do texto pela leitura e pela busca.
- **Banco:** nenhuma mudança.
- **Gasto:** a comparação é paga, na etapa 9 [estimativa: base digitalizada × 3 variantes, US$ 1 a 2, a conferir; fica para quando houver crédito].
- **Riscos e reversão:**
  - saída maior pode truncar. O código já tem a nova tentativa curta (`document_quality_page_brief`);
  - reverter é desligar a chave.
- **Estado:** pendente (experimento a preparar).

- **Implementado (23/12/2026), atrás de `INSPECTION_TRANSCRIPTION` (desligada), sem gasto.** Os cinco requisitos do usuário:
  - **Fidelidade:** com a chave, a inspeção visual pede também `text`, na mesma chamada, com regras fixas (`transcriptionRules` em `quality.ts`). Nomes, números, datas, valores, CPF, CNPJ, números de processo e outros identificadores saem exatamente como estão escritos, sem corrigir, completar, reformatar ou resumir.
  - **Incerteza:** cada trecho que não dá para ler sai como `[ilegível]`, no lugar dele, sem palpite. Na ficha, o texto da visão com `[ilegível]` ou com problema visual (ilegível, desfocado, escuro, cortado) fica com confiança `incerto`.
  - **Rastreabilidade:** o texto fica na página da ficha com a origem (`method: 'visao'`), a etapa (`inspection`), a versão e a página. O original continua só como referência. O texto do PDF, quando existe, tem precedência (`extraction`).
  - **Reaproveitamento:**
    - a leitura do documento (`preparedEvidence`) usa a transcrição da inspeção quando a página não tem texto, sem chamada de visão a mais; o número de chamadas fica igual (testado);
    - o documento conta como completo quando nada foi marcado ilegível;
    - a inspeção com texto é guardada à parte da sem texto (`visual-page-v6+text`) e reaproveitada na próxima vez.
  - **Recuo para a visão:** `needsVisualCheck` (ficha) diz quando a página precisa ser vista de novo antes de o texto servir de prova: sem texto, incerta, contestada ou com `[ilegível]`. Quem usa é a etapa 8 (Peças), no lugar de olhar sempre a imagem.
- **Métricas nos evals** (`evals/documents/transcription.mjs`, `--transcription`):
  - **CER e WER** contra o texto com que a página foi montada (Levenshtein por caractere e por palavra);
  - **campos críticos** (CPF, CNPJ, número de processo, data, valor, CID, CEP): exatos, incertos (faltando onde há `[ilegível]`) e errados;
  - na página ilegível, a transcrição sem `[ilegível]` é "completada por palpite" (grave), e o campo crítico diferente é grave;
  - relatório por método: texto do PDF, visão transcrita e visão.
- **Na base, com o oráculo:** rota de texto com CER 0 e 55 de 55 campos exatos; visão transcrita com CER 0 e 15 de 15. O ruído injetado (um dígito do CPF trocado) sai como grave, e o palpite numa página ilegível também. Os números reais só vêm da etapa 9.
- **Testes:** `tests/transcription.test.mjs`, 7. Suíte: 398, 392 passam, nenhuma falha, 6 pulados.
- **Limites:**
  - a saída da inspeção fica maior (o texto da página), e o custo dessa saída só a etapa 9 mede, comparando com a transcrição separada de hoje (`document_transcription`, do anexo no chat);
  - a transcrição do anexo no chat (`archive.transcribe`) continua separada: a integração vale para o tratamento.

## Etapa 8 — Integração com RAG e Peças

- **Objetivo:** a busca e as Peças usam o texto e as páginas da ficha, sem extrair nem gerar embeddings de novo, e sem perder a conferência na página original.
- **Problema atual [código]:**
  - os trechos (`sections`) e os embeddings saem da extração (`archive.ts`, em blocos de 32);
  - a página digitalizada sem transcrição tem pouco texto indexado;
  - as Peças partem da leitura e do contexto e olham a página original quando há dúvida (`pleadings/evidence.ts`).
- **Decisões já tomadas:**
  - isolamento da busca por cliente e processo (22/12/2026, `document-processing/access.ts`);
  - a conferência na página original continua obrigatória na dúvida;
  - guia e instrução nunca são prova.
- **Decisões pendentes:** nenhuma de produto; a regra de reindexação é técnica.
- **Tarefas:**
  1. Os trechos passam a sair do texto das páginas da ficha, com a página de cada trecho preservada.
  2. **Reindexar só quando** muda o texto de alguma página (hash do texto); uma mudança só no entendimento não reindexa.
  3. As Peças consultam primeiro o texto da página na ficha e olham a imagem só se o texto for `incerto` ou faltar.
  4. Medir quantas olhadas na página original são evitadas.
- **Arquivos:** `archive.ts` (`sections`, `embed`), `extract.ts`, `pleadings/evidence.ts`, `pleadings/service.ts`, `access.ts`.
- **Dependências:** etapas 4 e 7.
- **Critérios de conclusão:**
  - nenhum documento reindexado sem mudança de texto;
  - o isolamento por cliente coberto pelos testes de hoje;
  - as Peças com o mesmo resultado e menos chamadas de visão.
- **Testes:**
  - reindexação por hash, sem custo;
  - os testes de isolamento atuais;
  - a referência à página nos trechos.
- **Banco:** nenhuma mudança prevista. `documents.sections` já guarda os trechos.
- **Gasto:** embeddings só quando o texto muda; a validação das Peças fica na etapa 9.
- **Riscos e reversão:**
  - um índice desatualizado se o hash falhar. Mitigação: reindexação completa sob pedido;
  - reverter é voltar a indexar pela extração.
- **Estado:** pendente.

- **Implementado (23/12/2026), atrás de `DOCUMENT_EVIDENCE` (desligada), sem gasto e sem mudar o banco.** Os seis requisitos do usuário:
  - **Reaproveitamento:** a busca e as Peças usam o texto que o tratamento já pôs na ficha e no manifesto: o texto do PDF ou, desde a etapa 7, a transcrição da inspeção. Também usam a leitura do documento (tipo, resumo, fatos com página), sem ler de novo.
  - **Indexação seletiva:** `embedSections` (`archive.ts`) reaproveita o embedding já gravado de cada trecho cujo texto não mudou, no mesmo documento. Publicar ou ler de novo só calcula o que mudou; com o mesmo texto, nenhum embedding novo. Uma mudança só no resumo não reindexa nada, porque os trechos vêm do texto. Sem a chave, todo trecho é recalculado como antes; só o texto repetido dentro do mesmo documento passou a ser calculado uma vez.
  - **Rastreabilidade:** cada trecho continua com a página de origem (`unit_label`) e o documento. Nas Peças, cada informação continua com documento e página (`sources`).
  - **Confiabilidade:**
    - **busca:** o trecho com `[ilegível]` volta com `incerto: true`, e a resposta avisa para não tratá-lo como fato confirmado e conferir a página;
    - **Peças:** a página sem texto ou com `[ilegível]` vai marcada (`incerta: true`) com um aviso no caso. Depois do levantamento, **o código** escolhe uma conferência na página original para cada dado que só páginas incertas sustentam (`uncertainDoubts`), mesmo quando o modelo não pediu. Se nenhuma conferência respondida confirmar, o dado vira conflito com o motivo (`holdUncertain`), e nunca fato confirmado.
  - **Conferência visual:** pela consulta à página original que as Peças já tinham (`lookAtOriginal`), agora acionada também pelo código. A ficha diz quando é preciso (`needsVisualCheck`, etapa 7).
  - **Isolamento:** inalterado. A busca continua presa ao cliente e ao processo, e as Peças leem só os documentos do processo. Os testes de isolamento que já existiam continuam passando.
- **Testes:** `tests/document-evidence.test.mjs`, 7:
  - conferência escolhida pelo código e conflito sem confirmação;
  - confirmação pela página original;
  - página legível sem conferência forçada;
  - sem a chave, igual a antes;
  - embedding reaproveitado e só o novo calculado;
  - trecho incerto marcado na busca.
  
  Suíte: 405, 399 passam, nenhuma falha.
- **Limites:**
  - o reaproveitamento é por texto igual e **pelo mesmo modelo de embedding** (ressalva do usuário, aplicada em 23/12/2026: coluna `documents.sections.embedding_model`, gravada pelas duas funções que escrevem trechos; os 96 trechos anteriores ficaram sem modelo e nunca são reaproveitados); um trecho com uma letra diferente é recalculado;
  - **diagnóstico do armazenamento** (manifesto no Backblaze × trechos no banco): [documento próprio](diagnostico-armazenamento-documental.md), sem mudança na arquitetura;
  - "incerto" é decidido pela marca `[ilegível]` e pela página sem texto, não pela confiança da ficha campo a campo, porque o manifesto ainda não guarda a ficha (etapa 10);
  - **obrigatório na etapa 10** (decisão do usuário): levar os estados de confiança da ficha à busca e às Peças;
  - a qualidade e a economia reais só a etapa 9 mede.

## Etapa 9 — Avaliação comparativa paga

- **Objetivo:** confirmar com o modelo real o que as etapas 3, 6, 7 e 8 mediram sem custo.
- **Problema atual:** sem crédito (cerca de US$ 1,85) e com as avaliações suspensas.
- **Decisões já tomadas:**
  - uma execução por vez, com trava;
  - orçamento central com reserva por caso;
  - dados só fictícios;
  - comparar o caminho atual com o experimental nos mesmos lotes, alternando a ordem.
- **Decisões pendentes:** o orçamento por hipótese e a ordem.
- **Rodadas previstas:**
  - triagem (etapa 3);
  - tipo e titular compartilhados (etapa 6);
  - transcrição na inspeção (etapa 7);
  - Peças (etapa 8).

  Cada rodada mede:
  - tipo, titular, agrupamento, páginas retidas, fidelidade dos fatos e referência às páginas;
  - isolamento entre titulares;
  - custo por documento, por página e por etapa, e latência.

- **Critérios de conclusão:** cada hipótese com resultado medido e decisão registrada.
- **Banco:** nenhuma mudança.
- **Gasto [estimativa]:** de US$ 4 a 6 para as quatro rodadas, a conferir na primeira.
- **Estado:** executada em 23/12/2026, com US$ 2,27 de US$ 5,00. Resultados e decisão por chave em [avaliacao-etapa-9.md](avaliacao-etapa-9.md#resultados-23122026).

## Etapa 10 — Consolidação e ativação

- **Objetivo:** ligar o que provou melhorar, remover o que ficou redundante e atualizar a documentação.
- **Tarefas:**
  1. Relatório de ganhos e regressões por etapa, com os números da etapa 9.
  2. **Ativação gradual,** uma chave por vez, nesta ordem:
     1. triagem;
     2. ficha (só registro);
     3. compartilhamento;
     4. transcrição;
     5. RAG e Peças.

     Cada uma fica alguns dias ligada, com as falhas e o custo acompanhados em `failures` e `ai.usage`.

  3. **Rollback:** cada etapa tem a sua chave, e o manifesto antigo continua legível.
  4. Remover os caminhos redundantes **só depois** da validação: as listas fixas, os pontos de controle antigos, a triagem antiga se a nova cobrir os mesmos casos.
  5. Observabilidade permanente:
     - a etapa e o documento em cada chamada (no trace ou, se aprovado, uma coluna no `ai.usage`);
     - as páginas sem visão, o reaproveitamento, os reprocessamentos com motivo, as divergências e as falhas.
  6. Atualizar o doc 19, o readme do schema `documents`, o AGENTS.md e as fichas dos agentes.
- **Critérios de conclusão:** todas as chaves ligadas ou descartadas com motivo; documentos antigos funcionando; a documentação atualizada.
- **Banco:** só o que as etapas 5 e 10 aprovarem.
- **Ativação em dois blocos (decisão do usuário em 28/12/2026),** no lugar de uma chave por vez: com cerca de 14 documentos por mês, alguns dias por chave quase não geram dados.
  - **Bloco 1, ligado em 28/12:** triagem, transcrição e ficha, depois da correção do agrupamento (`settleGrouping`) e da [rodada de conferência](avaliacao-etapa-9.md#rodada-depois-da-correção-28122026).
  - **Bloco 2, ligado em 28/12 (menos a evidência):** os 13 tipos do escritório cadastrados (pastas decididas pelo usuário, nenhum retém por falta do verso, "Processo" aceito como pasta padrão no banco) e `DOCUMENT_SHARING` ligado. Junto, duas correções da retenção: o que já foi guardado não é salvo de novo na confirmação, e a outra parte de um documento retido espera com ele. Falta `DOCUMENT_EVIDENCE`, acompanhado no uso real das Peças.
- **Remoção dos caminhos antigos:** depois de `DOCUMENT_EVIDENCE`.
- **Estado:** falta só `DOCUMENT_EVIDENCE`.

---

## Observabilidade em todas as etapas

A etapa 8 da lista do usuário (observabilidade e custos) foi distribuída: a medição mínima entra na etapa 2, e a permanente na etapa 10. O que medir:

| Medida                                         | Onde, hoje ou proposto                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Custo por documento, por página e por etapa    | `ai.usage` (custo e agente) + etapa e documento no trace [proposto]                                    |
| Chamadas de modelo e tokens                    | `ai.usage` [existe]                                                                                    |
| Latência                                       | `traces.steps` [existe]                                                                                |
| Páginas sem visão e motivo                     | `scope.inspectionRoutes` e `report.textPages` [existe, sem gravação] → trace [proposto]                |
| Reaproveitamento (página, plano, fatos, ficha) | contagem nos pontos de controle [proposto]                                                             |
| Reprocessamentos e motivo                      | autoria da ficha [proposto]                                                                            |
| Divergências                                   | `divergencias[]` da ficha [proposto]                                                                   |
| Falhas e recuperações                          | `failures` [existe]                                                                                    |
| Atribuição ao componente                       | `withAgent` [existe]. O preparo das Peças roda sem agente (diagnóstico de custos): corrigir na etapa 8 |

## O que este plano não faz

- Não cria um serviço ou um agente novo: a ficha é dado, e as etapas continuam onde estão.
- Não troca o agrupamento por regras (decisão do usuário).
- Não reintroduz permissões no catálogo.
- Não converte documentos antigos em massa.
- Não liga nada sem a medição da etapa 9.
