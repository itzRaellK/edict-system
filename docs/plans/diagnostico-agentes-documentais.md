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
