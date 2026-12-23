# Etapa 9: avaliação comparativa com modelos reais (proposta, 23/12/2026)

Proposta definitiva da medição paga do [pipeline documental integrado](pipeline-documental-integrado.md): o pipeline atual contra o experimental, com modelos reais. **Nada foi executado e nenhuma funcionalidade nova foi implementada.** Escopo congelado (decisão do usuário): esta etapa só mede; ligar ou descartar fica para a etapa 10.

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
| Precisão | **B ≥ 95% contra o resultado certo** (decisão do usuário) e B ≥ A menos 1 documento |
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

## O que falta antes de executar (sem gasto)

1. **Liberar o provedor real no `run.mjs` da base documental.** Hoje ele recusa tudo que não seja o oráculo ou o ruído. Isso é uma mudança pequena de infraestrutura dos evals: rodar dentro do worker, com o provedor do Edict, as chaves por parâmetro e o orçamento central. Não é funcionalidade do produto.
2. Ligar as chaves de B **só no processo da avaliação**, por parâmetro do executor, sem mudar `settings.ts` nem o comportamento de produção.
3. Com a opção 1, garantir o pod desligado durante a rodada e registrar isso no relatório.
4. Gravar os brutos fora do container (lição dos experimentos anteriores) e comparar com o avaliador existente.

## Decisões pedidas ao usuário

1. **Caminho do modelo com imagem:** opção 1 (OpenAI, recomendada) ou opção 2 (pod).
2. **Teto de US$ 5,00** e a regra de parada no primeiro lote.
3. Autorização para o passo 1 (liberar o provedor real no executor dos evals) antes da execução paga.
