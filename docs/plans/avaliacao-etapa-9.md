# Etapa 9: avaliação comparativa com modelos reais (executada em 23/12/2026)

Medição paga do [pipeline documental integrado](pipeline-documental-integrado.md): o pipeline atual contra o experimental, com modelos reais. Executada com autorização do usuário; os [resultados](#resultados-23122026) estão no fim. Nenhuma funcionalidade nova foi implementada e o comportamento de produção não mudou. Escopo congelado (decisão do usuário): esta etapa só mede; ligar ou descartar fica para a etapa 10.

## O que se compara

| Configuração | Chaves | O que representa |
|---|---|---|
| **A, atual** | todas desligadas | o tratamento de hoje |
| **B, experimental** | `NATIVE_TEXT_TRIAGE`, `DOCUMENT_DOSSIER`, `DOCUMENT_SHARING` (com o catálogo fictício de 3 tipos), `INSPECTION_TRANSCRIPTION` e `DOCUMENT_EVIDENCE` ligadas | as etapas 3, 4, 6, 7 e 8 juntas |

A comparação por chave isolada (só a triagem, só a transcrição) não entra nesta rodada, para caber no orçamento. Se B mostrar regressão, uma rodada isolada da chave suspeita (cerca de US$ 0,50) localiza a causa antes da etapa 10.

## Cenários

Usa a base versionada da etapa 2 (`edict-backend/evals/documents/`), sem caso novo:
- 17 lotes, 19 documentos e 29 páginas, com o resultado certo definido de antemão;
- contrato nativo, assinado e rubricado;
- RG frente e verso digitalizado;
- lote misto;
- comprovante do cônjuge;
- dois titulares;
- certidão do filho com a mãe só na filiação;
- página em branco;
- digitalização ruim;
- página ausente;
- CPF contraditório;
- extrato e sentença com logotipo;
- indeferimento do INSS;
- laudo girado;
- contracheque;
- procuração.

Para os modelos reais, as páginas digitalizadas são geradas no container com o `pdftoppm` e degradadas com o `ffmpeg` (`--raster=poppler`), com texto legível de verdade. Só dados fictícios; o detector de dados reais dos evals continua valendo.

**Fora desta rodada (custo):**
- **Peças com modelo real:** uma peça custa cerca de US$ 2 (diagnóstico de custos). A regra da etapa 8 para as Peças já tem teste sem custo.
- **Busca semântica com embeddings reais:** os embeddings custam frações de centavo. Entra só se sobrar orçamento, numa rodada curta.

## Caminho do modelo com imagem: decisão necessária

`LOCAL_DOCUMENTS` está ligado. A inspeção, a transcrição e a leitura com imagem vão primeiro ao **modelo próprio no pod da RunPod** e só caem no provedor (OpenAI) quando o pod não responde. É preciso escolher:

| Opção | Prós | Contras |
|---|---|---|
| **1. OpenAI** (pod desligado durante a rodada) | custo por chamada medido no `ai.usage`; resultado reproduzível; é o caminho de reserva de produção | não mede o modelo próprio |
| **2. Pod da RunPod** | mede o caminho principal de hoje | o custo é por hora de GPU, não por chamada, e fica no saldo da RunPod; o resultado depende do pod estar de pé |

**Recomendação:** opção 1 para esta comparação. Ela isola o efeito do pipeline (A × B) num modelo estável e com custo por documento. O modelo próprio pode ser medido depois com a mesma base.

## Métricas (do avaliador existente)

| Grupo | Métrica | De onde |
|---|---|---|
| Qualidade | precisão contra o resultado certo (documento com agrupamento, tipo, titular e retenção certos), por tipo e por método (texto, misto, visão) | `score.mjs` |
| | falhas críticas (titular trocado), graves e leves | `score.mjs` |
| | página ausente apontada | ficha (B) |
| | fatos com a página certa | `score.mjs` |
| Transcrição (B) | CER, WER, campos críticos exatos, incertos e errados; página ilegível completada por palpite | `transcription.mjs` |
| Concordância | tipo da visão × tipo do texto e divergências registradas | ficha (B) |
| Custo | tokens de entrada, saída e cache; custo por chamada, por etapa, por documento e por documento certo | `ai.usage` (real) + atribuição por etapa no trace |
| Desempenho | latência por lote e por etapa; mediana; chamadas de visão; visões evitadas | trace (`document.*`) |
| Confiabilidade | recuos para a visão e motivos; falhas e novas tentativas | trace e `failures` |

O custo vem do **`ai.usage` real**, que é o valor que o painel da OpenAI deve conferir. O trace dá a divisão por etapa.

## Rodadas

- **1 rodada completa de A e 1 de B** sobre os 17 lotes, com a ordem trocada (B antes de A), para o cache não favorecer o segundo.
- **2ª rodada só de B** nos 6 lotes críticos (dois titulares, CPF contraditório, certidão do filho, digitalização ruim, laudo girado, misto), para medir a estabilidade onde a falha é crítica.
- A **ficha** e as **divergências** só existem em B; em A ficam como "não se aplica".

## Critérios de aprovação, por chave, para a etapa 10

| Critério | Regra |
|---|---|
| Sem regressão crítica | B com **zero** falha crítica. Se A tiver falha crítica e B não, fica registrado como ganho |
| Precisão | **B ≥ 95% contra o resultado certo** (decisão do usuário) e B ≥ A menos 1 documento. Com 19 documentos, 95% exige **19 de 19**: 18 de 19 são 94,74% (observação do usuário). Um único erro reprova o critério, e o relatório mostra o documento que errou |
| Estabilidade | na 2ª rodada, os lotes críticos de B com o mesmo resultado da 1ª |
| Transcrição | CER ≤ 5% e WER ≤ 10% nas páginas legíveis; ≥ 98% dos campos críticos exatos, com o resto marcado incerto e nunca errado; **zero** página ilegível completada por palpite |
| Custo | custo por documento de B ≤ A; meta de −30% nas chamadas de visão dos lotes com texto |
| Latência | mediana por lote de B ≤ A + 20% |
| Atribuição | toda chamada de modelo com etapa e documento no trace |

**Decisão por chave:**
- a **triagem** passa se o tipo dos documentos lidos pelo texto atingir 95% contra o certo;
- a **transcrição**, se cumprir os critérios dela;
- o **compartilhamento**, se não houver documento retido sem motivo ("contestado" com tipo certo);
- a **ficha** e a **evidência** dependem da etapa 10, porque só registram nesta rodada.

## Orçamento [estimativa, a conferir no primeiro lote]

Preços do nível `balanced` (`gpt-5.6-sol`): US$ 5 por milhão de tokens de entrada e US$ 30 por milhão de saída. Estimativas por chamada, sem cache:

| Chamada | Entrada / saída (tokens) | Custo |
|---|---|---|
| Inspeção de uma página | ~3.500 / ~300 | ~US$ 0,027 |
| Inspeção com transcrição | ~3.500 / ~1.000 | ~US$ 0,048 |
| Agrupamento de um lote | ~3.000 / ~300 | ~US$ 0,024 |
| Fatos de um documento | ~2.000 / ~400 | ~US$ 0,022 |
| Resumo de um documento | ~1.500 / ~300 | ~US$ 0,017 |

| Rodada | Conta | Estimativa |
|---|---|---|
| A completa | 29 inspeções + 17 agrupamentos + 17 × (fatos + resumo) | ~US$ 1,9 |
| B completa | 9 inspeções com texto (20 páginas pelo texto) + 17 agrupamentos + 17 × (fatos + resumo) | ~US$ 1,5 |
| B, 2ª rodada nos 6 lotes críticos | | ~US$ 0,6 |
| **Total** | | **~US$ 4,0** |

**Teto proposto: US$ 5,00**, com o orçamento central dos evals (`--experiment --budget`, reserva por caso). Sobra margem do saldo de US$ 9,41. O primeiro lote mede o custo real; se passar de 1,5 vez a estimativa, a rodada para e a proposta é revista antes de continuar.

## Decisões do usuário (23/12/2026)

- **Modelo com imagem: OpenAI.** O pod da RunPod é ignorado na avaliação: o executor troca o pedido `{provider:'local'}` pelo nível equivalente no provedor padrão, então o pod não é chamado nem ligado, esteja como estiver.
- **Teto de US$ 5,00** e a regra de parada no primeiro lote (mais de 1,5 vez a estimativa).
- **Provedor real no executor:** aprovado e preparado (abaixo).
- **Execução paga:** só depois da preparação, com autorização própria.
- **Regressão: identificar a chave antes de descartar.** A × B mede o ganho conjunto. Se B regredir em algum critério, antes de descartar qualquer chave roda-se B com uma chave desligada por vez, só nos lotes que regrediram e dentro do mesmo teto, para achar a chave responsável.

## Executor real (preparado, sem gasto)

`evals/documents/real.mjs`, rodado dentro do worker:

```
docker exec -w /app edict-backend-worker-1 node /app/evals/documents/real.mjs --config=B --experiment=etapa9 --budget=5 --out=/tmp/etapa9-B.json [lote,lote]
```

- `--config=A` deixa as chaves como em produção (desligadas); `--config=B` liga triagem, ficha, catálogo fictício, transcrição e evidência **só nesse processo**, sem mudar `settings.ts`.
- Usa a mesma trava dos evals (uma avaliação por vez), o orçamento central no Redis (`evals:spent:<experimento>`, com reserva de `--estimate` por lote, padrão US$ 0,15) e um arquivo de saída exclusivo por execução (recusa arquivo existente).
- O custo de cada lote é calculado pelos preços do código, sem o desconto de cache (lado seguro); o custo real fica no `ai.usage`.
- O relatório traz, por lote, custo, tempo, chamadas e tokens, e no total a nota do avaliador, as etapas, as rotas da triagem e a atribuição das chamadas.
- **Conferido sem gasto:** com teto de US$ 0,01, o executor parou antes do primeiro lote, sem chamar modelo, e o orçamento do experimento voltou a zero.

## Antes de executar

1. Gravar os brutos fora do container logo depois de cada rodada (lição dos experimentos anteriores).
2. Ordem: B completa, A completa, B nos 6 lotes críticos.

## Resultados (23/12/2026)

Execução autorizada pelo usuário: OpenAI exclusiva, teto de US$ 5,00 com as investigações incluídas, A e B como no plano, produção sem mudança e brutos preservados. A imagem local do backend foi reconstruída a partir da `main` (a anterior era de 20/12, sem o código das etapas 3 a 8), com as chaves desligadas como em produção; B liga as chaves só no processo da avaliação.

**Brutos** em `edict-backend/evals/results/documents/`: relatório (`.json`, regravado a cada lote), todas as chamadas com a resposta do modelo (`.calls.jsonl`) e o console (`.console.txt`).

| Execução | Lotes | Falhas | Gasto |
|---|---|---|---|
| `etapa9-B-1` (outra máquina; só o cabeçalho foi gravado) | 1 de 17 | parou no 2º lote | ~US$ 0,12 |
| `etapa9-B-2`, B completa | 17 | 1 (`contrato-assinado`) | US$ 0,7285 |
| `etapa9-A-1`, A completa | 17 | 2 (`contrato-assinado`, `digitalizacao-ruim`) | US$ 1,1436 |
| `etapa9-B-3`, B nos 6 lotes críticos | 6 | 0 | US$ 0,2801 |
| **Total do experimento** | | | **US$ 2,27 de 5,00** |

O executor foi corrigido antes da rodada válida: só gravava no fim e uma exceção perdia tudo (foi o que aconteceu em `B-1`). Agora grava cada lote, registra cada chamada com a resposta bruta e segue para o próximo lote quando um falha, contando o custo da falha.

### Defeito real encontrado: agrupamento recusado

Nos três lotes que falharam, o modelo pôs a mesma página num documento **e** em `reviewPages` (por exemplo, `{"documents":[{"pages":[1,2]}],"reviewPages":[2]}` no contrato com a página assinada). A conferência de `preparePdf` (`quality.ts`) exige cada página uma única vez e recusa o lote inteiro com `invalid_model_response`. Em produção, o tratamento todo falharia. Acontece em A e em B, sempre em lotes com página ilegível ou assinada. **Precisa de correção antes da ativação** (etapa 10): a página em dúvida deveria ficar para conferência, não derrubar o lote.

### Comparação

| Critério | A (atual) | B (experimental) | Regra | Resultado |
|---|---|---|---|---|
| Falhas críticas (titular trocado) | 0 | 0 | B = 0 | ✅ |
| Precisão contra o certo, pelo avaliador | 13 de 19 (68,4%) | 13 de 19 (68,4%) | B ≥ 95% (19/19) e B ≥ A − 1 | ❌ 95%; ✅ B ≥ A − 1 |
| Estabilidade dos 6 lotes críticos | — | mesmo resultado nas duas rodadas | igual | ✅ |
| Transcrição (páginas pelo texto) | — | CER 0, WER 0, 53/53 campos exatos | | ✅ |
| Transcrição (visão) | sem transcrição (CER 44%, WER 68% da identificação) | CER 3,2%, WER 3,4%, 13/13 campos exatos | CER ≤ 5%, WER ≤ 10%, ≥ 98% exatos | ✅ |
| Ilegível completado por palpite | — | 0 (as duas páginas ruins saíram com `[ilegível]`) | 0 | ✅ |
| Custo por documento | US$ 0,060 | US$ 0,038 (−36%) | B ≤ A | ✅ |
| Chamadas | 80 | 52 (−35%) | | |
| Chamadas de visão | 26 | 8 (−69%; 19 de 27 páginas sem visão) | −30% | ✅ |
| Mediana por lote | 11,7 s | 7,3 s (−38%) | B ≤ A + 20% | ✅ |
| Atribuição | 0 chamadas órfãs | 0 chamadas órfãs | todas | ✅ |

**Os erros não são do mesmo tipo.** Dos 6 erros de B, 4 vêm do avaliador ou da configuração, não do modelo:
- **3 RG retidos "sem necessidade"**: o catálogo fictício tem `reviewBackSide:true` no RG, e o código retém de propósito o RG de uma página só (motivo `back_side`). A base esperava sem retenção. É o comportamento configurado.
- **1 tipo por grafia**: "Notificação **de** indeferimento" contra "Notificação **do** indeferimento" esperado. A também erra assim.
- Restam o `contrato-assinado` (defeito do agrupamento) e a `digitalizacao-ruim`, que foi para `reviewPages` (conferência) em vez de documento retido. O avaliador conta como agrupamento errado.

Os erros de A são do modelo: a página em branco sumiu do contrato (agrupou [1,3] e não reteve), a página ausente não foi apontada, dois tipos com nomes variados ("Contrato de honorários advocatícios", "Conta de energia elétrica"; em B o catálogo normaliza) e os dois lotes recusados.

Com as equivalências acima, B fica com 17 de 19 e A com 14 de 19. Nenhum chega a 19/19 enquanto o agrupamento puder ser recusado.

### Decisão por chave

| Chave | Situação | Motivo |
|---|---|---|
| Triagem (`NATIVE_TEXT_TRIAGE`) | pronta, se a grafia "de/do" for aceita | tipo pelo texto: 10 de 11 (90,9%); o único erro é a grafia, que A também comete |
| Transcrição (`INSPECTION_TRANSCRIPTION`) | **pronta** | cumpriu todos os critérios |
| Compartilhamento e catálogo (`DOCUMENT_SHARING`) | **pronta** | nenhuma retenção por contestação; as retenções vieram do `reviewBackSide` configurado; 6 divergências entre agrupamento e leitura registradas, sem reter |
| Ficha (`DOCUMENT_DOSSIER`) | pronta como registro | apontou a página ausente que A perdeu; as divergências ficam registradas |
| Evidência (`DOCUMENT_EVIDENCE`) | sem medição real | Peças com modelo real ficaram fora por custo; vale o teste sem custo da etapa 8 |
| **Agrupamento (todas)** | **bloqueia a ativação** | página em documento e em `reviewPages` derruba o lote, em A e em B |

### Pendências para a etapa 10

1. Corrigir o agrupamento (página repetida em `reviewPages` vai para conferência) e repetir só os 3 lotes que falharam (~US$ 0,15).
2. Decisões do usuário sobre o avaliador: aceitar variações de grafia do tipo, contar `reviewPages` como retenção e esperar a retenção do RG quando o catálogo pede o verso.
3. Sobram US$ 2,73 do teto para a nova medição depois da correção.

## Rodada depois da correção (28/12/2026, etapa 10)

Feita com a decisão do usuário de corrigir o agrupamento, ajustar o avaliador e rodar B uma vez.

**Mudanças:**
- **Agrupamento sem recusa** (`settleGrouping` em `quality.ts`): página num documento e em `reviewPages` fica no documento, retido com `grouping_doubt`; página esquecida vai para conferência; página em dois documentos ou inexistente manda o lote todo para conferência.
- **Avaliador** (`score.mjs`), medindo o que a pessoa vê:
  - página em `reviewPages` conta como documento retido, sem tipo a julgar;
  - a retenção esperada segue o catálogo (tipo com `reviewBackSide` retém o documento de uma página);
  - tipo comparado sem acento, maiúsculas e "de/do/da/dos/das/e"; outra palavra continua sendo outro tipo.
- **Relatório** guarda, por lote, o que o avaliador recebeu (`scoreInput`); `evals/documents/rescore.mjs` recalcula a nota sem chamar modelo.

**Resultado (`etapa9-B-4`, US$ 0,6846; experimento em US$ 2,96 de 5,00):**

| Critério | B-2 (23/12) | B-4 (28/12) |
|---|---|---|
| Lotes recusados | 1 | **0** |
| Precisão | 13 de 19 | **17 de 19** (89,5%) |
| Falhas críticas | 0 | 0 |
| Tipo pelo texto (triagem) | 10 de 11 | **11 de 11** |
| Campos críticos | 66/66 | 70/70 exatos, nenhum palpite |
| Custo por documento | US$ 0,038 | US$ 0,036 |
| Mediana por lote | 7,3 s | 6,1 s |

**O que ainda erra:**
- 2 retenções sem necessidade (leves, do lado seguro): o contrato com a página assinada e a procuração rubricada. O modelo põe a página com traço desenhado em conferência, e o documento fica retido para a pessoa confirmar.
- 2 fatos sem a página certa (graves, na etapa de fatos, iguais em A): "trinta por cento" no contrato e "carência" no indeferimento. Não entram na precisão e não dependem das chaves.
- **CER da visão transcrita em 6,45%** (limite 5%): vem só das duas páginas com assinatura ou rubrica sobre o texto (29% e 22%, por ordem de linhas; campos exatos). Essas páginas têm camada de texto, e o tratamento usa a camada antes da transcrição (`preparedEvidence`), então o CER delas não chega às etapas seguintes. Nas digitalizações, CER 0.

**Decisão (etapa 10):** bloco 1 ligado (triagem, transcrição e ficha). A precisão geral fica abaixo dos 95%, mas os dois erros restantes são retenções do lado seguro, vindas do agrupamento, e não das chaves ligadas.

**Riscos que ficam:**
- digitalização de papel assinado (sem camada de texto) não está na base: lá a transcrição seria o texto usado;
- a transcrição foi medida na OpenAI; com o pod de volta, medir o modelo local.
