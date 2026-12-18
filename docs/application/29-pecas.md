# Peças

Data: 18/12/2026. Estado: **etapas 1 (visual) e 2 (prompts e núcleo da geração) implementadas no backend, sem banco, rota ou tela. O restante é proposta em revisão.**

O módulo prepara e corrige petições a partir do processo e dos documentos do cliente. A IA escreve, o código formata e uma pessoa confere, edita e conclui.

A referência é o módulo já testado no RMadv, descrito em `docs/archives/pleadings/pecas.md`. As tabelas estão no [schema `pleadings`](../database/supabase/pleadings/readme.md).

## Ideia central

Decisão do usuário em 18/12/2026: um único DOCX base por tipo de peça. As variações ficam em prompts por tema, sem um arquivo para cada cenário.

| Camada | O que define | Exemplo |
| --- | --- | --- |
| **Tipo de peça** | O DOCX base e o prompt geral: ordem das seções e regras de redação | Petição inicial, embargos |
| **Área** | Um prompt com as regras comuns do ramo, dentro do tipo de peça | Inicial previdenciária: INSS, perícia, quesitos |
| **Tema** | Um prompt curto com o que é próprio do benefício ou da ação; opcional | BPC/LOAS à pessoa com deficiência |
| **Caso** | Processo, documentos do cliente e orientação opcional da pessoa | — |

A área e o tipo de ação já estão no processo. Os prompts são somados do geral para o específico e, se houver conflito, vale o mais específico. Uma regra do INSS fica em um só lugar e serve a todos os benefícios. Embargos de declaração, por exemplo, podem dispensar o tema.

Assunto novo é um prompt novo. Tipo de peça novo é um DOCX base e um prompt geral. Nenhum dos dois exige mudança no código.

Os sete modelos LOAS do RMadv sustentam a decisão. Eles têm 43 parágrafos em comum e diferem só em texto: nome da ação, quadro-resumo e blocos do cenário. A formatação é manual em todos, sem estilos nomeados, e um deles já usa outro tamanho de fonte em parte do texto.

## DOCX base

O arquivo tem timbre, cabeçalho, rodapé, margens e os estilos nomeados do Word. O conteúdo entra em cinco marcadores, cada um sozinho no seu parágrafo:

| Marcador | Conteúdo |
| --- | --- |
| `{{enderecamento}}` | Juízo a que a peça se dirige |
| `{{corpo}}` | Blocos, da qualificação ao valor da causa |
| `{{local}}` | Linha de cidade e data, preenchida pelo sistema |
| `{{assinaturas}}` | Quem assina, conforme a configuração do tipo de peça |
| `{{anexos}}` | Blocos depois da assinatura, como quesitos e rol de documentos |

As assinaturas são configuráveis por tipo de peça: quais nomes, em que linha e em que posição. A configuração inicial segue os modelos do escritório: os dois sócios lado a lado e o responsável centralizado abaixo, todos com OAB. O nome e a OAB de colaboradores vêm do cadastro.

Só `{{corpo}}` é obrigatório. O base da petição inicial está em `docs/pleadings/peticao-inicial/base.docx`, com o timbre do M01 em papel A4; o modelo original usava papel Carta.

## Como o visual fica padronizado

A IA não escolhe fonte, cor, tamanho ou espaçamento. Ela devolve uma lista de blocos, e o código aplica a cada um o estilo de mesmo nome no DOCX base.

| Bloco | Estilo no Word | Uso |
| --- | --- | --- |
| `heading` | Edict Título | Seções, com numeração automática do Word (I, II, III), que se refaz na edição |
| `subheading` | Edict Subtítulo | Divisões da seção |
| `action` | Edict Ação | Nome da ação, centralizado em negrito |
| `paragraph` | Edict Parágrafo | Texto corrido |
| `quotation` | Edict Citação | Lei ou julgado, com recuo |
| `letters` | Edict Alínea | Pedidos: a), b), c) |
| `numbers` | Edict Numerada | Quesitos e rol de documentos |
| `summary` | Edict Quadro | Resumo em duas colunas, rótulo e valor |
| `fixed` | O do próprio texto | Redação literal do prompt |

**Negrito.** Títulos, nome da ação e rótulos do quadro já são negrito pelo estilo. No nome da parte e do representante, o código aplica. Dentro de parágrafos, a IA só pode marcar `**trecho**`, e o prompt do tipo diz quando. Outra marcação é recusada.

**Vermelho.** Só em `[A conferir: ...]`, aplicado pelo código.

Mudar fonte, cor ou espaçamento é editar o estilo no DOCX base. Todas as peças novas daquele tipo seguem a mudança, em qualquer tema.

## Agentes e conhecimento

| Agente | Faz |
| --- | --- |
| **Criação** (`writer`) | Escreve a peça a partir dos prompts e das provas |
| **Correção** (`reviewer`) | Compara uma minuta com os prompts e as provas e corrige. Revisa toda peça criada e também corrige um rascunho editado por uma pessoa |

A definição do agente fica no código: papel, formato de blocos, regras de prova e validação. O conhecimento fica em **skills, na página Memórias**, ligadas ao agente, ao tipo de peça, à área ou ao tema. Assim, o escritório melhora os agentes editando texto, pela tela ou pelo chat com a Sophia, sem publicar versão do sistema. Cada execução guarda a cópia do texto que usou.

## Responsável

Ao iniciar a peça, a pessoa informa o responsável e a orientação do caso. O sistema de tarefas ainda não existe; quando existir, a tarefa fornecerá os dois.

## Prompts

Um prompt por tipo de peça, um por área dentro dele e um por tema. A revisão usa os mesmos textos, com uma instrução fixa do sistema para comparar a minuta com as regras e as provas. No RMadv, criação e revisão tinham prompts separados que repetiam a maior parte do conteúdo.

O prompt do tema traz, em texto livre:

- quando se aplica e o que confirmar nas provas;
- o que entra no quadro-resumo;
- situações do tema, cada uma em poucas linhas. Em LOAS: Bolsa Família, vínculo encerrado, menor com pensão, pedido sem decisão, restabelecimento;
- fundamentos, pedidos e quesitos próprios.

As situações se combinam. Um menor com pensão e vínculo encerrado usa as duas orientações na mesma peça, o que exigia adaptar um modelo no formato antigo.

**Textos fixos.** Trechos que não podem variar, como a qualificação do INSS ou a declaração de autenticidade, ficam no prompt entre marcas:

```text
[[texto: inss]]
INSTITUTO NACIONAL DO SEGURO SOCIAL – INSS, autarquia federal...
[[fim]]
```

A IA só indica `inss` e o código insere a redação exata. Assim, o DOCX único não deixa a IA reescrever o que o escritório já definiu.

## Fluxo

1. **Início.** No processo, a pessoa escolhe **Nova peça**, o tipo, o responsável e, se quiser, escreve uma orientação. A área vem do processo. O tema já vem selecionado quando só um atende ao tipo de ação.
2. **Provas.** O backend reúne cadastro, processo e documentos da pasta do cliente, lendo os que ainda não têm leitura. O que não puder ser lido vira pendência.
3. **Criação.** A IA recebe os prompts das camadas e as provas e devolve os blocos por região, cada um com documento e página.
4. **Validação.** O código confere blocos, textos fixos e fontes citadas; uma resposta fora do contrato é refeita uma vez. Data, valor em reais, NB ou CPF que não apareça nos documentos vira pendência.
5. **Revisão.** Outra chamada compara os blocos com as provas e propõe trocas por bloco.
6. **Montagem.** O código gera o DOCX a partir do base e dos blocos revisados.
7. **Conferência.** A pessoa vê o documento, as pendências e as fontes, e edita.
8. **Conclusão.** O DOCX vai para a pasta do processo. A atividade do processo continua sendo concluída em Andamento.

A correção lê o rascunho atual de volta em blocos, pelos estilos nomeados, e segue do passo 3. Uma peça feita fora do Edict entra como referência de conteúdo e sai no padrão do escritório.

## O que muda em relação ao RMadv

| Assunto | RMadv | Edict |
| --- | --- | --- |
| Modelo | Um DOCX por cenário, com cerca de 40 campos | Um DOCX por tipo de peça, com 5 marcadores |
| Variação | Novo arquivo | Prompt do tema |
| Entrada | Tarefa do ADVBOX | Pessoa inicia pelo processo |
| Provas | Pasta do Drive lida em cada geração | Leitura já guardada por documento |
| Rascunhos | SQLite por 48 horas | Backblaze, com cada versão preservada |
| Destino | Google Drive | Pasta do processo no Edict |

Continuam iguais: versões publicadas imutáveis, saída estruturada, duas passagens da IA, fontes, pendências e conferência humana.

## Interface

- **Processos:** ação **Peças** na linha, com as peças daquele processo e **Nova peça**.
- **Página Peças:** tabela de todas as peças.
- **Conferência:** documento ao centro; pendências e fontes ao lado.
- **Tipos e prompts:** lista de tipos, cada um com o DOCX base, o prompt geral, os de área e os temas. Editar cria rascunho; publicar passa a valer para as próximas peças.

Todas usam `WorkspacePage`, `DataTable`, `Modal` e o toaster globais, com as partes específicas na pasta da rota.

## Encaixe no código

| Parte | Local previsto |
| --- | --- |
| Contrato dos blocos | `edict-backend/src/pleadings/blocks.ts` |
| Montagem e leitura do DOCX, sem IA | `edict-backend/src/pleadings/docx.ts` |
| Reunião das provas | `edict-backend/src/pleadings/evidence.ts` |
| Criação e revisão | `edict-backend/src/pleadings/generation.ts` |
| Fila própria | `edict-pleadings` em `jobs.ts` |
| Modelos por fluxo | `pleadingWriting` e `pleadingReview` em `FLOW_MODELS` |
| Telas | `edict-desktop-app/src/components/pleadings` |

O envio do DOCX base confere os marcadores e os estilos, e recusa o arquivo se faltar algum, dizendo qual (`checkBase`). Os estilos são achados pelo nome visível, então o base pode ser editado no Word. A montagem usa só o `jszip`, já presente no backend.

## Dados pessoais

- A [pseudonimização](27-pseudonimizacao.md) troca CPF, RG, telefone e outros números antes do envio ao modelo. Nome, CID e conteúdo de laudos seguem em texto, porque a peça depende deles.
- Os DOCX de `docs/archives/pleadings/loas-originais` contêm dados de casos reais e ficam fora do Git.

## Etapas

1. **Prova do visual (feita em 18/12/2026):** DOCX base da petição inicial, contrato dos blocos e montador, com duas peças fictícias (LOAS e Consumidor) abertas no Word. Sem banco e sem IA.
2. **Prompts e núcleo (feitos em 18/12/2026):** os três primeiros prompts ficam em `docs/pleadings/peticao-inicial`, escritos a partir da orientação do escritório. `generatePleading` escreve, valida, revisa e devolve o conteúdo do DOCX. `node scripts/check-pleading.mjs`, no backend, gera um caso LOAS fictício com o modelo real, sem gravar no banco.
3. **Estrutura:** SQLs de `pleadings` escritos e testados; falta aplicar, junto com a OAB em Meu perfil.
4. **Geração no sistema:** reunir as provas do processo, fila, gravação da peça e das pendências.
5. **Telas:** tipos e temas, peças e conferência; primeiro com baixar e reenviar o DOCX, depois com o [ONLYOFFICE](22-editor-de-documentos.md).
6. **Correção** e início pela Sophia.

## Decisões pendentes

1. **Início da peça.** Por uma pessoa, até existirem tarefas.
2. **Rascunhos após a conclusão.** Recomendação: guardar todos, para comparar o texto da IA com o final e melhorar os prompts.
3. **Agências do INSS e jurisdições.** Recomendação: trazer os cadastros do RMdata, ligados a `geo` pelo código IBGE. Sem eles, o endereçamento sai sempre para conferência.
