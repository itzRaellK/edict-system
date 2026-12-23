# Diagnóstico dos agentes documentais (23/12/2026)

Pedido do usuário: investigar juntos Qualidade Documental, Preparo de Documentos e Leitura de Documentos. Foco: se repetimos trabalho de interpretação entre eles, se dá para compartilhar resultados intermediários e quais decisões deveriam ser configurações do escritório, sem modelo. Só diagnóstico e testes sem custo; nada foi alterado.

Marcações: **[código]** lido no código; **[medido]** lido em `ai.usage` ou medido sem modelo; **[hipótese]** a testar.

## Dados de uso [medido]

Desde o início do `ai.usage` (22/12), só a Leitura aparece: 17 pedidos, 34 chamadas do `document_reading` (`gpt-5.6-sol`, 93,6% de cache, US$ 0,32). Qualidade e Preparo não rodaram nesse período, então não há custo medido deles. Tudo abaixo sobre os dois vem do código.

## Mapa das chamadas de modelo por fluxo [código]

| Fluxo | Chamadas, em ordem | Arquivos |
|---|---|---|
| Pergunta sobre um anexo no chat | intenção do anexo (`fast`) → texto do PDF por código → transcrição visual das páginas sem texto (`documentExtraction`) → entendimento por partes e consolidação (`documentAnalysis`) | `attachment-intent.ts`, `archive.ts` (`transcribe`, `analysis`) |
| Guardar como está | intenção → gravação na pasta → contexto do cliente: se o anexo já tinha leitura, reaproveita a transcrição e refaz só o entendimento, agora com o cliente em vista (`clientContextFromReading`); se não tinha, lê o arquivo guardado do zero | `runtime.ts` (`linkContexts`), `archive.ts` |
| Conferir qualidade | inspeção visual por lote de páginas (`document_quality_pages`, `documentQuality`): tipo, identificação, titular, problemas, rotação; titular do passaporte quando é passaporte | `quality.ts` |
| Tratar | intenção → inspeção visual (reaproveitada se a página já foi inspecionada) → agrupamento em documentos (`document_quality_grouping`, só texto) → para cada PDF: fatos por bloco e resumo (`document_treatment_facts`, `document_treatment_summary`) → o resumo vira o contexto do cliente, sem nova leitura | `agents/document-quality.ts`, `archive.ts` (`summarizeTreatment`, `linkClientContext`) |
| Processo (PA, autos) | leitura própria (`readCase`), com a página de cada achado | `case-file.ts` |

## O que já é compartilhado, sem repetir [código]

- **Inspeção de página:** guardada pela chave da página (`inspectionKey`, `pageKeys`). Conferir a qualidade e depois tratar não inspeciona de novo.
- **Plano de agrupamento e fatos por bloco:** guardados nos pontos de controle do tratamento (`checkpoints`). Uma nova tentativa não refaz esse trabalho.
- **Transcrição do chat:** o tratamento usa a transcrição completa do anexo, quando existe, e só extrai o texto do PDF quando ela falta. O contexto do cliente reaproveita a transcrição do anexo.
- **Documento pronto:** não é lido de novo (`clientContext` devolve o que já existe).
- **Resumo do tratamento:** vira o contexto do documento guardado, sem nova leitura (`linkClientContext`).

## Onde há repetição de interpretação

1. **Tipo e titular interpretados três vezes no tratamento [código].** A inspeção decide tipo, identificação e titular por página; o agrupamento decide de novo o tipo de cada documento; o resumo decide outra vez o tipo (`kind`), os nomes e o assunto. Cada passo vê evidências diferentes (imagem, inspeção, texto), mas o tipo e o titular da inspeção poderiam entrar como dados nos passos seguintes, em vez de serem inferidos de novo [hipótese: chamadas só de texto, economia pequena, ganho de consistência entre título do arquivo e resumo].
2. **Entendimento feito duas vezes** quando a pessoa pergunta sobre um anexo e depois o guarda: uma no chat e outra no contexto do cliente, que reaproveita a transcrição [código]. É de propósito: a segunda leitura tem o cliente em vista (de quem é, parentesco, condição). O custo é um entendimento a mais, só nesse caminho.
3. **A página digitalizada é vista pelo modelo e não transcrita no tratamento [código].** A inspeção visual não devolve o texto da página (o esquema não tem esse campo). O resumo de uma página sem camada de texto parte só da identificação feita pela inspeção, e o contexto do cliente fica com cobertura parcial. Como documento pronto não é relido, uma leitura mais funda depois (por exemplo, a conferência de página das Peças, `pleadings/evidence.ts`) olha a imagem de novo. Uma única passagem visual poderia servir às duas coisas se a inspeção também transcrevesse [hipótese: mais tokens de saída na inspeção, menos uma passagem visual depois e contexto completo].
4. **Não há transcrição comum por página [código].** Hoje, cada fluxo guarda o próprio resultado: a leitura do chat guarda a extração do anexo, a qualidade guarda inspeções, o tratamento guarda fatos e resumo, e as Peças consultam a página original. Um artefato único por página (pela chave do conteúdo), com texto, tipo, titular, problemas e rotação, poderia servir a todos [hipótese de desenho; muda armazenamento e precisa de decisão].

## Decisões que poderiam ser configuração do escritório [código]

| Decisão | Hoje | Proposta [hipótese] |
|---|---|---|
| Pasta do documento tratado (pessoais, escritório, financeiro) | lista de palavras no código (`preparedCategory`, `client-documents.ts`) | tabela do escritório: tipo de documento → pasta |
| Títulos reconhecidos sem visão em PDF nativo | lista fixa (`triage.ts`; a conta de energia ficou de fora, H9) | mesma tabela de tipos de documento |
| Vocabulário dos títulos (CNH, RG, Comprovante de residência...) | texto livre do modelo no agrupamento | catálogo de tipos do escritório; o modelo escolhe da lista e só cria um novo quando não houver |
| Páginas retidas para conferência (`reviewPages`) | decididas pelo modelo no agrupamento | regra por código a partir dos problemas da inspeção (ilegível, em branco, cortada), com o modelo só para os casos sem regra |
| Nome do arquivo `{CPF/CNPJ} - {título}.{ext}` | constante no código | já é determinístico; pode ir para a configuração se o escritório quiser outro padrão |
| Pasta padrão de imagem, áudio e vídeo | regra no código (`defaultCategory`) | mesma tabela |

O que continua exigindo modelo: ver a página (tipo, legibilidade, rotação, titular), transcrever o que não tem texto, juntar frente e verso quando não é óbvio e entender o conteúdo.

## Modelos [código]

Inspeção de qualidade, leitura com imagem e entendimento usam o nível `balanced` (`gpt-5.6-sol`, US$ 5,00 por milhão de tokens de entrada), o mesmo achado de preço do diagnóstico de Registros. A transcrição usa `fast`. Com o pod ligado (`LOCAL_DOCUMENTS`), o que precisa de imagem vai para o modelo próprio.

## Leitura

Não há repetição grande escondida: o que é caro (ver a página) já é guardado e reaproveitado entre qualidade e tratamento, e documento pronto não é relido. As repetições reais são três: a reinterpretação de tipo e titular, o entendimento duplo no caminho "perguntar e depois guardar", e a página digitalizada vista sem ser transcrita. As decisões de pasta, títulos, vocabulário e páginas retidas são boas candidatas a configuração do escritório.

## Próximos passos possíveis, sem custo

1. Um teste com provedor falso que conta as chamadas por fluxo (anexo simples, digitalizado, lote misto), para fixar o mapa acima como teste e medir o efeito de cada mudança.
2. Desenho da tabela de tipos de documento do escritório (tipo → pasta, título, reconhecível sem visão), documentado antes de qualquer SQL.
3. Regra de páginas retidas por código, comparada com o agrupamento atual nos casos de teste existentes.

Pagos, depois: inspeção que também transcreve, contra inspeção mais leitura separada, em lotes digitalizados fictícios.

## Resultados dos passos sem custo (23/12/2026)

Aprovados pelo usuário: três passos sem gasto e sem mudar o comportamento, mais o desenho de uma representação compartilhada. Nada do pipeline foi alterado.

### 1. Mapa das chamadas virou teste [medido sem modelo]

`edict-backend/tests/document-call-map.test.mjs` trata lotes com provedor falso e conta as chamadas por contrato. O tratamento usa o `DocumentQuality` real e o resumo real do `DocumentArchive`.

| Lote | Inspeção (por página) | Agrupamento | Fatos | Resumo | Total |
|---|---|---|---|---|---|
| Fotos de frente e verso do RG (digitalizado) | 2 | 1 | 1 | 1 | 5 |
| PDF com texto, 4 páginas | 4 | 1 | 1 | 1 | 7 |
| Misto: fotos do RG + contrato em PDF com texto | 6 | 1 | 2 | 2 | 11 |

- A inspeção faz uma chamada por página no perfil padrão (`pagesPerCall: 1`).
- **PDF com texto pronto ainda passa pela visão em todas as páginas**, quando o título não está na lista da triagem (H9). Num contrato de 4 páginas, são 4 das 7 chamadas.
- O teste também confirma a repetição 1: o agrupamento recebe o tipo da inspeção como texto e devolve um tipo, e o resumo tem o seu próprio `kind`.
- Qualquer mudança no pipeline muda esses números e quebra o teste de propósito.

### 2. Páginas retidas por código [comparado sem modelo]

**Achado de código:** reter o documento por página em branco, ilegível ou de rotação incerta **já é regra de código** (`preparePdf`, `quality.ts`). O `reviewPages` do modelo só decide as páginas que ficam fora de qualquer documento.

**Regra testada:** fica para conferência a página sem tipo na inspeção. `edict-backend/scripts/compare-review-pages.mjs` compara essa regra com a decisão do modelo nos casos de teste.

- **Nos 3 casos dos testes, a regra deu o mesmo resultado.**
- **Nos 3 casos de borda escritos para esta comparação, acertou 2.** Ela errou o verso do RG em branco: o agrupamento junta frente e verso, e a regra separa o verso.
- **Limite da evidência:** os casos dos testes foram escritos à mão, não são saídas reais do modelo. Não há agrupamentos reais guardados: os pontos de controle ficam em arquivos temporários e já foram limpos.

**Leitura:** a regra não substitui o agrupamento, que usa continuidade (verso, página do meio). Ela serviria como **conferência**: avisar quando o modelo retém uma página com tipo ou agrupa uma sem tipo. Isso fica em hipótese.

### 3. Tabela de tipos de documento do escritório [desenho, sem SQL]

Proposta de `documents.document_types`, a ser documentada no readme do schema antes de qualquer SQL:

| Coluna | Para quê |
|---|---|
| `id` | identidade |
| `name` | nome do tipo e título do arquivo (`RG`, `CNH`, `Comprovante de residência`), único |
| `description` | o que é, para o escritório e para o modelo distinguir tipos parecidos |
| `category` | pasta padrão: `personal`, `office` ou `financial` (substitui `preparedCategory`) |
| `triage_markers` | frases que identificam o tipo num PDF com texto, sem visão (substitui a lista fixa da triagem); `null` = sempre precisa de visão |
| colunas universais | `status`, criação, alteração e inativação |

- **Uso:** o agrupamento recebe a lista de nomes e escolhe um deles. Pode propor um tipo novo, que fica como texto livre e entra na tabela só se o escritório cadastrar.
  - A pasta vem do tipo.
  - A triagem usa `triage_markers`.
  - A regra de palavras de hoje vira reserva para tipo fora do catálogo.
- **Em aberto (decisão do usuário):**
  - se precisa de `aliases` (Carteira de identidade = RG) ou se `description` basta;
  - quem edita (uma aba em Configurações?);
  - se o tipo também diz quando retém (validade, verso obrigatório).
- Pela regra do projeto, nenhuma coluna entra por conveniência.

## Desenho: representação compartilhada do documento (proposta, 23/12/2026)

Pergunta do usuário: dá para transformar Qualidade, Preparo e Leitura num **pipeline documental integrado, com responsabilidades especializadas e dados compartilhados**?

**Resposta curta: sim. Metade já existe espalhada.**
- A inspeção por página fica nos pontos de controle temporários.
- O agrupamento e os fatos também ficam em pontos de controle.
- A ficha final do documento (transcrição, localizadores, análise) já é um manifesto por documento no Backblaze (`clients/{cliente}/contexts/{documento}.json`).

O que falta é um formato único que cada etapa leia e enriqueça, em vez de cada uma guardar o seu.

### Estrutura proposta: a ficha de trabalho

```text
FichaDeTrabalho (por arquivo de origem, chave = sha256 + versão do formato)
├─ origem: arquivo, sha256, páginas, de onde veio (chat ou pasta)
├─ paginas[] (chave = hash do conteúdo da página)
│   ├─ texto: {valor, origem: pdf | visão | transcrição, cobertura}
│   ├─ inspecao: {tipo, identificação, titular {nome, documento}, problemas[], rotação}
│   └─ autoria: etapa, modelo, versão do contrato
├─ documentos[] (agrupamento)
│   ├─ tipo (id do catálogo, ou texto livre proposto), paginas[]
│   ├─ titular decidido por código (documentHolder), motivos de retenção
│   └─ estado: pronto | retido | conferir
├─ fatos[]: texto, páginas que sustentam, etapa de origem
├─ entendimento: tipo, resumo, pontos, incertezas
└─ pendencias[]: página sem texto, titular não identificado, rotação incerta, divergências
```

**Confiança:** usar categorias (`confirmado`, `inferido`, `incerto`, `contestado`), não números. A confiança numérica que o modelo declara não é calibrada. "Confirmado" exige duas evidências que concordam, por exemplo a inspeção e o texto da página.

### Quem escreve o quê

| Etapa | Escreve | Lê |
|---|---|---|
| Extração (código) | `paginas[].texto` quando o PDF tem texto | origem |
| Inspeção (visão) | `paginas[].inspecao` e, se aprovado, `paginas[].texto` das digitalizadas | texto já extraído |
| Agrupamento (modelo, só texto) | `documentos[]` (tipo do catálogo, páginas) | inspeção, texto, catálogo |
| Regras (código) | titular, retenção, pasta, nome do arquivo, pendências | tudo |
| Leitura (modelo) | `fatos[]`, `entendimento` | texto das páginas do documento, tipo e titular como dados |
| Contexto do cliente | parte específica do cliente (parentesco, condição) | entendimento geral |

Cada etapa **confirma ou contesta** o que recebeu, em vez de decidir de novo em silêncio. Quando a leitura discorda do tipo da inspeção, ela grava a contestação com o motivo. Isso vira pendência e sinal de qualidade, em vez de três respostas diferentes sem rastro.

### O que resolveria

- **Repetição 1 (tipo e titular três vezes):** o agrupamento e o resumo recebem o tipo e o titular como dados e só contestam.
- **Repetição 2 (perguntar e depois guardar):** o entendimento geral feito no chat é reaproveitado; o contexto do cliente acrescenta só a parte do cliente.
- **Repetição 3 (digitalizada vista sem ser transcrita):** se a inspeção também transcrever, o texto da página existe uma vez e serve à leitura, à busca e às Peças. Isso pede a comparação paga já listada.
- **Reaproveitamento entre fluxos:** a mesma página, no mesmo arquivo, não é vista de novo, porque a chave é o conteúdo.

### Riscos

- **Erro que se propaga:** um engano da inspeção passa a valer para todos. Mitigação: contestação obrigatória quando a evidência diverge, e a página original sempre disponível para conferir, como as Peças já fazem.
- **Contexto maior:** cada etapa deve receber só os campos de que precisa, não a ficha inteira.
- **Versões:** mudar um contrato invalida só os campos daquela etapa, pela versão na autoria, como já faz a chave `grouping-v5`.
- **Privacidade:** a ficha tem texto pessoal. Ela deve seguir a retenção do documento: a da pasta para clientes e a do chat para anexos. O manifesto de hoje já guarda esse texto.

### Onde guardar

**Proposta:** durante o trabalho, como hoje, nos arquivos de ponto de controle, mas no formato único. Ao concluir, a ficha vira o manifesto que já existe no Backblaze, que ganha as páginas e as pendências. Começa sem tabela nova; uma tabela só faria sentido se a tela precisasse consultar pendências, e isso é uma decisão sua.

### Fases, cada uma medida pelo teste de contagem

1. **Sem mudar o armazenamento:** passar o tipo e o titular da inspeção ao resumo como dados, com contestação. Muda prompt e contrato; precisa de aprovação e de uma rodada paga pequena.
2. **Inspeção que transcreve** contra inspeção mais leitura separada: comparação paga em lotes fictícios.
3. **Ficha de trabalho** no formato único, primeiro nos pontos de controle e depois no manifesto.
4. **Tabela de tipos de documento:** DDL, que precisa de aprovação.

**Ainda não sabemos:** quanto custa e demora o tratamento real, porque Qualidade e Preparo não rodaram desde que o `ai.usage` existe. Também não sabemos se a contestação deixa o modelo pior ou melhor que decidir de novo. As duas respostas só vêm das rodadas pagas.

## Decisões do usuário (23/12/2026)

| Proposta | Decisão |
|---|---|
| Passar tipo e titular da inspeção adiante | aprovada a implementação experimental |
| Inspeção que também transcreve | preparar o experimento |
| Ficha de trabalho unificada | desenho aprovado |
| Tabela de tipos de documento | aprovada como conceito: **sinônimos** ligados a um tipo canônico; edição por administradores e usuários autorizados; **retenção configurável por tipo**, sem passar por cima das regras obrigatórias do sistema |
| Trocar o agrupamento por regras | não: o modelo continua |
| Avaliações pagas | suspensas |

**Ponto a conciliar:** a edição "por administradores e usuários autorizados" é uma trava por papel. Hoje o projeto não tem nenhuma permissão nem trava por papel (decisão de 05/12/2026 no AGENTS.md). Antes de implementar a tabela, é preciso decidir se essa trava volta, e de que forma, ou se a tabela segue a regra atual (qualquer usuário ativo).

**Princípio do Edict (definido pelo usuário):** extrair uma vez, compartilhar os resultados, validar quando necessário e reinterpretar somente quando houver justificativa.

**Prioridade:** antes das quatro fases, investigar a triagem dos PDFs com texto.

## Triagem dos PDFs com texto (investigação, 23/12/2026) [código + medido sem modelo]

**Hoje, toda página vai para a visão [código].** O tratamento cria a inspeção com a estratégia `'visual'` (`agents/document-quality.ts`). A triagem (`triage.ts`) existe, mas fica só em testes e benchmarks desde 04/12 (checkpoint `5aa4258`). Ela foi desligada porque, nos documentos digitalizados, a rota de OCR resolveu 0 de 376 páginas. Com ela saiu também a rota dos PDFs com texto, que nunca foi o problema.

**A triagem atual já separa a página com texto** (sem imagem relevante). Mas só dispensa a visão quando reconhece um título da lista fixa com exatamente um nome e um CPF. Para todo o resto, mesmo um contrato de texto puro, manda para a visão.

### O que o código consegue ler em cada página

`edict-backend/scripts/bench-native-signals.mjs` gera 11 PDFs sintéticos e lê, por página, sem modelo:
- os caracteres do texto (`pdftotext`);
- a área de cada imagem desenhada (matriz do conteúdo, pilha q/Q);
- as curvas e as retas desenhadas;
- os campos e anotações;
- a rotação.

| PDF | Páginas | Sinal lido pelo código | Rota proposta |
|---|---|---|---|
| Contrato só com texto | 4 | texto, nada desenhado | 4 por código |
| Com "Assinado eletronicamente por…" em texto | 4 | texto | 4 por código |
| Com tabela (retas) | 4 | 18 retas por página, sem curvas | 4 por código |
| Com assinatura em imagem na última página | 4 | imagem pequena na página 4 | 3 por código, 1 visão |
| Com carimbo em imagem | 4 | imagem pequena na página 4 | 3 por código, 1 visão |
| Com assinatura desenhada em vetor | 4 | 3 curvas na página 4 | 3 por código, 1 visão |
| Com campo de formulário | 4 | 1 anotação na página 4 | 3 por código, 1 visão |
| Capa com logotipo e 8 caracteres | 4 | pouco texto na página 1 | 3 por código, 1 visão |
| Página girada | 4 | rotação 90 na página 2 | 4 por código |
| Digitalizada com camada de OCR invisível | 1 | imagem na página inteira | visão |
| Página em branco | 1 | nada | por código (em branco) |

- **38 páginas: 6 para a visão e 32 por código**, todas na rota esperada. Hoje seriam 38 de visão.
- O contrato com assinatura passaria de 4 visões para 1. A leitura custa de 11 a 25 ms por página.
- **Regra testada:**
  - nada desenhado e sem texto: em branco;
  - imagem acima de metade da página: digitalizada, vai para a visão;
  - menos de 80 caracteres: visão;
  - imagem menor, curva ou campo: visão só naquela página;
  - o resto: texto.

### O que "por código" quer dizer, e o que falta

**Por código não quer dizer sem modelo.** A página dispensa a **visão**, mas ainda precisa de tipo, identificação e titular. Duas opções [hipótese]:
1. O agrupamento, que já é só texto, recebe o texto da página no lugar da inspeção visual e devolve também o tipo e o titular. Assim não há chamada nova: o contrato de 4 páginas passaria de 7 chamadas para 3.
2. Uma chamada de texto por documento, com todas as páginas juntas. O contrato passaria de 7 chamadas para 4.

Nos dois casos, os problemas visuais (desfoque, corte, escuridão) não se aplicam a página gerada por sistema. A página em branco é detectada por código.

**Limites da evidência:**
- PDFs sintéticos, feitos pelo pdf-lib. PDFs reais de sistemas (INSS, bancos, tribunais) não foram testados, porque não há amostra fictícia deles.
- **Logotipo repetido em toda página** mandaria todas as páginas para a visão, sem ganho. Uma mitigação possível é ignorar a mesma imagem na mesma posição em todas as páginas [hipótese].
- Texto invisível (modo de desenho `3 Tr`) e fonte sem mapa de caracteres (texto ilegível) precisam ser sinais de visão. A triagem atual já detecta o texto danificado; o modo invisível não foi medido.
- A rotação do texto numa página com texto pode ser lida pelas caixas do `pdftotext`; não foi medido.
- O PDF assinado digitalmente é guardado intacto, mas hoje passa pela visão só para ganhar nome (`keepSigned`). Poderia usar o texto.
- **Qualidade não medida:** se o tipo e o titular tirados do texto saem tão certos quanto os da visão. Isso pede uma comparação paga em PDFs com texto fictícios, suspensa.

### Proposta (não implementada)

1. **Rota de texto na triagem**, ligada só para PDF com texto. O digitalizado continua na visão, como hoje. A regra é a medida acima, mais texto invisível e texto danificado.
2. **Opção 1** (o agrupamento recebe o texto) como primeira tentativa, porque não acrescenta chamada.
3. **Medir pelo teste de contagem:** o contrato de 4 páginas deve sair de 7 chamadas para 3. Depois, a qualidade numa rodada paga quando houver orçamento.
4. Reaproveitar o texto como **o texto da página na ficha de trabalho**: extrair uma vez e compartilhar, como no princípio definido.

## Rota de texto na triagem: implementação experimental (23/12/2026) [código + testes sem custo]

Aprovada pelo usuário: chave desligada, sem avaliações pagas e, na dúvida, a visão.

**Chave:** `NATIVE_TEXT_TRIAGE` em `edict-backend/src/settings.ts`, `false`. Desligada, o tratamento segue exatamente como antes: o teste de contagem continua com 4 visões no contrato de 4 páginas.

**Como funciona quando ligada:**
- `src/document-processing/native-pages.ts` lê o desenho de cada página pelo conteúdo do PDF: imagens com a área desenhada, curvas, campos e anotações, rotação, texto invisível (`3 Tr`), texto girado (`Tm` ou `cm` girado) e quantas vezes há texto desenhado.
- O texto da página vem da extração do anexo, quando ela é completa e tem uma unidade por página, ou do `pdftotext`.
- **Rotas, em ordem de prioridade:**
  1. texto desenhado que a leitura não extraiu → visão;
  2. sem texto nem desenho → em branco, por código, com o achado `blank`; o documento fica retido como hoje;
  3. imagem acima de metade da página → visão (digitalizada);
  4. texto invisível ou danificado → visão;
  5. página ou texto girado → visão;
  6. menos de 80 caracteres → visão;
  7. imagem, curva, campo ou anotação → visão só nessa página;
  8. o resto → texto.
- **Logotipo:** a mesma imagem (o mesmo objeto, no mesmo lugar) em todas as páginas de um documento de duas ou mais páginas é cabeçalho e não manda a página para a visão.
- **Titular:** a página com exatamente um CPF válido tem esse CPF como titular. A página com dois ou mais CPFs fica com a visão.
- Em `quality.ts`, cada página da rota de texto entra na inspeção com `type` vazio e o texto em `identification`. Ela não é gravada nos pontos de controle visuais e aparece em `report.textPages`. O agrupamento recebe `readFrom:'pdf_text'` nessas páginas, com uma frase a mais na instrução, só quando elas existem.
- Se nenhuma página precisar de visão, o pod nem é consultado.
- Uma falha ao ler o texto deixa todas as páginas com a visão.

**Testes:** `tests/native-pages.test.mjs`, 9 testes, todos os casos pedidos pelo usuário:
- logotipo repetido em todas as páginas → texto; logotipo numa página só → visão;
- texto invisível e texto danificado → visão;
- texto girado e página girada → visão;
- PDF misto, com uma página digitalizada no meio → visão só nela;
- assinatura em imagem, traço e campo sobre o texto → visão;
- titular pelo texto;
- integração: contrato de 4 páginas com 0 visões (eram 4), e o agrupamento recebe o texto; com assinatura na última página, 1 visão.

**No container, com o Poppler** (`scripts/check-native-route.mjs`): num PDF de 5 páginas com logotipo em todas, 3 páginas foram para o texto, a da assinatura para a visão e a que só tem logotipo para a visão ("pouco texto", do lado seguro). A leitura levou 91 ms.

Suíte: 361 testes, 355 passam, nenhuma falha, 6 pulados.

**Achados dos próprios testes, já corrigidos:**
- A leitura das anotações quebrava em página sem anotação. Em produção, isso teria mandado tudo para a visão por falha.
- Uma página com texto desenhado que a leitura não extrai era tratada como em branco. Agora vai para a visão.
- O nome de uma imagem muda de página para página. O logotipo é reconhecido pelo objeto.

**Antes de ligar** (decisão do usuário):
- testar PDFs reais de sistemas (INSS, bancos, tribunais), com dados fictícios ou anonimizados;
- uma rodada paga que compare tipo e titular tirados do texto com os da visão;
- conferir o efeito no `ai.usage`.

## Tabela de tipos: edição e auditoria (decisão do usuário, 23/12/2026)

- **Edição:** qualquer usuário ativo, sem reintroduzir permissões, como no resto do Edict.
- **Auditoria:** cada alteração registrada com autor, data, valor anterior e novo valor. O trigger único `audit.log_change()` já registra o autor, a data e a foto do registro (`audit.event_snapshots`), com a lista dos campos alterados, mas a foto vale só por 90 dias e mostra o estado novo. O valor anterior só aparece comparando com a foto do evento anterior. **Para ter "antes → depois" permanente**, o desenho da tabela precisa prever isso, por exemplo uma foto com o valor anterior dos campos alterados. A decisão fica para quando a tabela for implementada.
- **Regras obrigatórias de segurança e integridade** (CPF/CNPJ, retenção mínima, tipos fora de propósito, nome do arquivo) continuam só no código; a tabela não passa por cima delas.
