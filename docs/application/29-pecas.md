# Peças

Data: 18/12/2026. Estado: **etapas 1 a 5 implementadas: visual, guias e agentes, banco, geração em fila e tela Peças. O editor Word abre na peça desde 21/12/2026. Falta o início pela Sophia.**

O módulo prepara e corrige petições a partir do processo e dos documentos do cliente. A IA escreve, o código formata e uma pessoa confere, edita e conclui.

A referência é o módulo já testado no RMadv, descrito em `docs/archives/pleadings/pecas.md`. As tabelas estão no [schema `pleadings`](../database/supabase/pleadings/readme.md).

## Ideia central

Decisões do usuário em 18/12/2026: um único DOCX base por tipo de peça, uma base estruturada por assunto no backend e treinamentos nas Memórias para o que for específico, sem um arquivo para cada cenário e sem cadastro de ligação.

| Parte | O que define | Quem cuida |
| --- | --- | --- |
| **Motor (código)** | Formato dos blocos, regras de prova, validação, montagem do DOCX | Desenvolvimento |
| **Guias** | Base de cada assunto, em campos | Desenvolvimento, com validação de um advogado |
| **DOCX base** | Visual do tipo de peça | Escritório |
| **Treinamentos** | Ajustes e preferências do escritório | Escritório, na página Memórias |
| **Caso** | Processo, documentos do cliente e orientação da pessoa | Quem pede a peça |

Os sete modelos LOAS do RMadv sustentam a decisão. Eles têm 43 parágrafos em comum e diferem só em texto. A formatação é manual em todos, sem estilos nomeados, e um deles já usa outro tamanho de fonte em parte do texto.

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
| `fixed` | O do próprio texto | Redação literal do treinamento |

**Negrito.** Títulos, nome da ação e rótulos do quadro já são negrito pelo estilo. No nome da parte e do representante, o código aplica. Dentro de parágrafos, a IA só pode marcar `**trecho**`, e o treinamento diz quando. Outra marcação é recusada.

**Vermelho.** Só em `[A conferir: ...]`, aplicado pelo código.

Mudar fonte, cor ou espaçamento é editar o estilo no DOCX base. Todas as peças novas daquele tipo seguem a mudança, em qualquer tema.

## Agentes

| Etapa | Faz | Função |
| --- | --- | --- |
| **Preparo** | Escolhe guias e treinamentos e levanta as informações do caso | `preparePleading` |
| **Criação** | Escreve a peça em blocos, com a fonte de cada um | `writePleading` |
| **Correção** | Compara qualquer minuta com a lista de conferência e as provas e propõe trocas por bloco | `correctPleading` |

As etapas são independentes. O preparo mostra o que falta antes de gastar uma geração, e a correção aceita minuta da IA ou de uma pessoa. A correção relê o DOCX atual pelos estilos do base (`readPleading`), inclusive depois de editado no Word.

## O que se sabe e o que se confere · 21/12/2026

Decisão do usuário: a peça parte do que já se sabe dos documentos e, quando falta algo ou há dúvida, o agente confere o documento.

| No caso | Papel |
| --- | --- |
| **Leitura** de cada documento (tipo, resumo, pontos com página, dúvidas, problemas) | Ponto de partida. Localiza e interpreta; não prova número, data ou nome |
| **Páginas** transcritas | Prova |
| **Conferências**: perguntas respondidas olhando a página original | Prova, e prevalecem sobre a transcrição |
| **Contexto**: demandas, atendimentos, processos e anotações do cliente e do processo | Orientação. O que só aparece nele vira `[A conferir: ...]` |

No preparo, o agente aponta as dúvidas que mudam a peça, com documento, página e pergunta. O código abre só aquela página, no modelo de leitura (o pod ou o provedor em uso), e o levantamento é refeito com as respostas. São até 10 conferências por execução (`pleadings.maxChecks`). A que falhar continua como dúvida, sem parar a peça.

Entram os documentos gerais do cliente, os da pasta do processo e os que o processo referencia em outras pastas. Quando o texto não cabe, as páginas excedentes ficam representadas pela leitura e ainda podem ser conferidas. As conversas de atendimento ainda não entram.

### Cadastro e quadro-resumo · 21/12/2026

- **Cadastro do cliente:** completa a qualificação com o que faltar nos documentos, como o RG, e a peça avisa que o dado veio do cadastro. Se o documento assinado divergir, vale o documento.
- **Carteira de identidade nova (CIN):** o registro geral é o próprio CPF. A qualificação traz só o CPF, sem RG, mesmo que o cadastro tenha um RG antigo (decisão do usuário em 21/12/2026).
- **Quadro-resumo:** cada valor fica na própria linha, então cada CID aparece abaixo do outro.

### Juízo, INSS e jurisprudência · 21/12/2026

O modelo diz onde a parte mora, pelo comprovante de residência, e quais questões jurídicas o caso tem. O código busca nos cadastros (`src/pleadings/references.ts`) e entrega pronto a quem escreve e a quem corrige:

- **Juízo:** a [subseção](../database/supabase/judiciary/readme.md) da cidade, para o endereçamento e a linha de data. Se o cadastro do cliente for de outra cidade, valem os documentos, com aviso.
- **INSS:** a [agência](../database/supabase/inss/readme.md) da cidade ou, na falta, a da sede da subseção, com aviso. Endereço não conferido sai em `[A conferir: ...]`.
- **Perícia:** a especialidade daquela subseção para a condição de saúde comprovada.
- **Jurisprudência:** até 12 temas citáveis da área. O agente cita no máximo três, só os diretamente aplicáveis, com a tese literal ou, se houver só resumo, com as próprias palavras. Tema citado fora dessa lista vira aviso.

Por enquanto, juízo e INSS valem para o Previdenciário em Minas Gerais, na Bahia e no Espírito Santo.

## Guias

Um guia é a ficha de um assunto, em dados, separada do motor (`edict-backend/src/pleadings/guides`). Campos:

| Campo | Uso |
| --- | --- |
| `covers` | De que trata; é o que o agente lê para escolher |
| `information` | O que o caso deve trazer, em quais documentos, se é obrigatório e quando se aplica |
| `types`, `points` | Tipos de caso e pontos que podem aparecer: quando usar e como tratar |
| `sections`, `writing` | Partes da peça em ordem e regras de redação |
| `checks` | Lista que só a correção recebe e confirma item a item |
| `fixed` | Textos literais, inseridos pelo código |

Há dois: **Petição inicial: regras gerais** (parte da orientação do escritório que vale para qualquer benefício) e **BPC/LOAS** (parte específica de LOAS deficiente, modelos LIA e prompts do RMadv). BPC/LOAS reúne concessão, pedido sem decisão, restabelecimento e menor de idade. Pessoa idosa não tem orientação do escritório. Um advogado ainda precisa validar os dois.

Assunto novo é um arquivo novo e uma linha em `index.ts`. O motor recebe a lista pronta, então ela pode passar a vir do banco sem mudar os agentes.

## Treinamentos

Os publicados em Memórias entram na mesma escolha, pelo título e pelo início do texto, e vão inteiros para os dois agentes. Ordem de força:

1. O motor: formato e regras de prova nunca mudam.
2. O treinamento: redação, ordem e preferências.
3. O guia do assunto e, por último, o geral.

Valor, data, número ou nome escrito em guia ou treinamento não é prova. Nos testes, um treinamento mandava usar um valor da causa na falta de cálculo: a correção o retira, e o código marca qualquer valor sem documento.

A peça mostra o que foi usado e guarda a cópia do texto. Sem guia nem treinamento do assunto, a peça sai com a base do motor e um aviso.

Treinamento diz como o escritório faz. A memória do escritório orienta os agentes de Criação e de Correção desde 20/12/2026 e nunca serve de prova. A memória pessoal não entra nas peças.

## Responsável

Ao iniciar a peça, a pessoa informa o responsável e a orientação do caso. O sistema de tarefas ainda não existe; quando existir, a tarefa fornecerá os dois.

## Textos fixos

**Textos fixos.** Trechos que não podem variar, como a qualificação do INSS ou a declaração de autenticidade, ficam em `fixed` no guia ou, em um treinamento, entre marcas:

```text
[[texto: inss]]
INSTITUTO NACIONAL DO SEGURO SOCIAL – INSS, autarquia federal...
[[fim]]
```

A IA só indica `inss` e o código insere a redação exata. Assim, o DOCX único não deixa a IA reescrever o que o escritório já definiu.

## Fluxo

1. **Início.** No processo, a pessoa escolhe **Nova peça**, o tipo, o responsável e, se quiser, escreve uma orientação.
2. **Preparo.** O backend reúne cadastro, processo e documentos da pasta do cliente, lendo os que ainda não têm leitura. O agente escolhe guias e treinamentos e levanta as informações. Falta de informação obrigatória é mostrada antes da escrita.
3. **Criação.** A IA recebe os treinamentos e as provas e devolve os blocos por região, cada um com documento e página.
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
| Variação | Novo arquivo | Treinamento |
| Entrada | Tarefa do ADVBOX | Pessoa inicia pelo processo |
| Provas | Pasta do Drive lida em cada geração | Leitura já guardada por documento |
| Rascunhos | SQLite por 48 horas | Uma pasta temporária do backend, com 48 horas de retenção e somente o rascunho atual |
| Destino | Google Drive | Pasta do processo no Edict |

Continuam iguais: versões publicadas imutáveis, saída estruturada, duas passagens da IA, fontes, pendências e conferência humana.

## Interface

Página **Peças** (`#/pecas`, ícone `document`), entre Processos e Comercial:

- **Abas (21/12/2026):** Previdenciário, Consumidor e Trabalhista. Cada uma lista as peças dos processos da área e só oferece processos dela em **Nova peça**.
- **Tabela (21/12/2026):** cliente, processo (número, com o tipo de ação abaixo), peça, responsável, situação e ações (abrir, baixar e excluir).
- **Filtros:** nome, CPF/CNPJ ou número do processo no primeiro campo; tipo de ação, peça, responsável, situação, mês e ano. Consulte [o padrão dos filtros](09-tabelas-e-filtros.md#padrão-dos-filtros--21122026).
- **Nova peça:** processo, tipo, responsável que assina e orientação opcional. O processo é buscado por nome, CPF/CNPJ ou número, e cada opção mostra nome, CPF/CNPJ, número e tipo de ação. Enviar já põe a peça na fila.
- **Dentro da peça (decisão do usuário em 21/12/2026):** o olho na linha abre `#/pecas/<área>/<id>`, com o editor Word em destaque e, ao lado, os documentos do processo, que abrem no visualizador. As ações são botões de ícone: **Gerar**, **Baixar** e **Concluir**, só este na cor do tema. A página aberta não mostra o título nem as abas das áreas: o cabeçalho tem uma linha e o editor ocupa o resto da janela. Os documentos ficam num cartão à direita, em linhas baixas com ícone pequeno, o título inteiro e o ícone de abrir. A linha só abre o documento, nunca baixa. O editor e o cartão de documentos têm a mesma altura, a da janela, desde o carregamento: o skeleton ocupa o bloco inteiro do editor e as linhas do cartão. A lista A conferir, as versões e as orientações usadas não aparecem na tela.
- **Origem das peças:** ficam ligadas ao processo e entram na fila pelas [tarefas](../database/supabase/tasks/readme.md) de redigir e corrigir, ou pelo **+** da página.
- **Tipos (21/12/2026):** Petição inicial, Impugnação, Embargos e Recurso. Os três novos usam o mesmo papel timbrado e as mesmas assinaturas; ainda não têm guia próprio.

A tabela e a página da peça se atualizam a cada 6 segundos enquanto os agentes escrevem. Concluir guarda a versão atual na pasta do processo e fecha a peça. O cadastro de tipos, DOCX base e assinaturas ainda não tem tela.

## Execução

- Rotas em `/v1/pleadings`, com a sessão da pessoa. A fila `edict-pleadings` tem vagas próprias (2) e não disputa com o chat. Uma execução por peça, com limite de 20 minutos.
- O worker lê os documentos da pasta do cliente e do processo atual. Documento nunca lido é lido na hora e fica pronto para as próximas peças. A pasta de outro processo da mesma pessoa fica de fora.
- Documento sem leitura, lido em parte ou extenso demais entra na lista A conferir. Sem nenhum documento legível, a peça não é escrita.
- A idade das datas dos documentos é calculada pelo código. Em teste real, o modelo havia errado a conta da validade do comprovante.
- Rascunhos (decisão de 21/12/2026): um DOCX por peça, na pasta única `/app/data/documents/pleadings` do volume compartilhado pelos containers API e worker. Nome `{id da peça}_{id do arquivo}.docx`; nenhum diretório por cliente ou peça. O registro aponta para o arquivo atual. O rascunho fica disponível por 48 horas a partir da geração ou envio e a edição preserva esse vencimento. A consulta oculta o rascunho vencido e o worker apaga o arquivo e a referência a cada minuto. Uma peça sem rascunho pode ser gerada novamente.
- Gerar novamente exclui o arquivo anterior imediatamente, antes de enfileirar a geração. A edição, o envio e a correção substituem o rascunho assim que o resultado está gravado. O que a pessoa já resolveu fica; o restante da lista é substituído. Os arquivos temporários órfãos são limpos pelo worker. O DOCX base e a peça concluída usam o armazenamento permanente.
- Excluir a peça apaga o rascunho do armazenamento. Excluir o cliente exclui as peças dele.

## Encaixe no código

| Parte | Local previsto |
| --- | --- |
| Contrato dos blocos | `edict-backend/src/pleadings/blocks.ts` |
| Montagem e leitura do DOCX, sem IA | `edict-backend/src/pleadings/docx.ts` |
| Arquivos temporários, retenção e remoção de órfãos | `edict-backend/src/pleadings/files.ts` |
| Reunião das provas | `edict-backend/src/pleadings/evidence.ts` |
| Preparo, criação e correção | `edict-backend/src/pleadings/generation.ts` |
| Guias por assunto | `edict-backend/src/pleadings/guides` |
| Fila própria | `edict-pleadings` em `jobs.ts` |
| Modelos por fluxo | `pleadingPreparation`, `pleadingWriting` e `pleadingReview` em `FLOW_MODELS` |
| Telas | `edict-desktop-app/src/components/pleadings` |

O envio do DOCX base confere os marcadores e os estilos, e recusa o arquivo se faltar algum, dizendo qual (`checkBase`). Os estilos são achados pelo nome visível, então o base pode ser editado no Word. A montagem usa só o `jszip`, já presente no backend.

## Dados pessoais

- A [pseudonimização](27-pseudonimizacao.md) troca CPF, RG, telefone e outros números antes do envio ao modelo. Nome, CID e conteúdo de laudos seguem em texto, porque a peça depende deles.
- Os DOCX de `docs/archives/pleadings/loas-originais` contêm dados de casos reais e ficam fora do Git.

## Etapas

1. **Prova do visual (feita em 18/12/2026):** DOCX base da petição inicial, contrato dos blocos e montador, com duas peças fictícias (LOAS e Consumidor) abertas no Word. Sem banco e sem IA.
2. **Guias e agentes (feitos em 18/12/2026):** no backend, `node scripts/check-pleading.mjs` gera um caso LOAS fictício com o modelo real. `--choose` testa a escolha, `--missing` a falta de documentos e `--correct` a correção de erros plantados. Nada é gravado no banco.
3. **Estrutura:** schema `pleadings` e OAB em Meu perfil aplicados em 18/12/2026.
4. **Geração no sistema (feita em 18/12/2026):** serviço `Pleadings` (`src/pleadings/service.ts`), fila, worker e rotas.
5. **Tela Peças (feita em 18/12/2026):** criação, acompanhamento, conferência, download e envio da versão editada. Depois, o editor com o [ONLYOFFICE](22-editor-de-documentos.md).
6. **Correção** e início pela Sophia.

## Decisões pendentes

1. **Início da peça.** Por uma pessoa, até existirem tarefas.
2. **Justiça Estadual e do Trabalho.** Faltam as fontes.

## Pela Sophia (22/12/2026)

A Sophia pede a escrita ou a correção de uma peça pelo cartão de confirmação (também de uma peça anexada em Word), acompanha por `pleading_status` e avisa na conversa e no sino quando a peça fica pronta ou falha. O cartão do aviso abre o editor Word num modal, o mesmo da página da peça. Ver [peças pela Sophia](../plans/pecas-pela-sophia.md).

## Pendências na tela (22/12/2026)

As pendências que os agentes deixam (`pleadings.pending_items`) ficam num controle ao lado do título: "8 pendências" abre um cartão logo abaixo, por cima da tela, sem tirar espaço do editor nem dos documentos. É o componente universal `PopoverPanel` (`src/components`), e as pendências (`PleadingPendencies`) são o seu conteúdo: as em aberto primeiro, cada uma com uma caixa para marcar como resolvida (quem e quando ficam no banco), e as resolvidas embaixo, riscadas. Na página da peça o controle fica no fim da linha de informações; no editor do chat, ao lado do título do modal (`titleExtra` do `Modal`). A peça abre em edição quando ninguém está editando: a presença pede o lugar de quem edita ao entrar e sempre que ele fica livre.
