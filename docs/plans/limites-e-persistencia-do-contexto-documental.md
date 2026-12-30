# Limites e persistência do contexto documental

Revisão de 14/12/2026. O checkpoint `0eae322` registra o código anterior à correção dos limites de escrita. O quadro abaixo compara aquele estado com a revisão posterior a esse checkpoint. A persistência foi conferida no código e nos SQLs versionados.

## O comprovante que ficou com o contexto pendente

O comprovante passou pela leitura. Na etapa de extração de fatos, o GPT-5.6 Sol encerrou a chamada com 474 tokens de saída. Um fato tinha 181 caracteres e o esquema aceitava 180. A reprodução local da validação confirmou que 180 passavam e 181 eram rejeitados. A rejeição anulou o bloco inteiro. A redação do parágrafo foi pulada e o documento foi salvo com a leitura e a indicação de resumo pendente.

A falha ocorreu na validação do Edict depois que o modelo respondeu. Na revisão, a extração aceita o fato completo e continua até a redação. Um erro de provedor, JSON inválido ou referência fora do bloco ainda pode deixar a leitura disponível com o resumo pendente. O teste de regressão usa respostas sintéticas acima das cotas antigas. O comprovante original fica fora desse teste. [Extração e redação do contexto](../../edict-backend/src/document-processing/archive.ts) · [Teste documental](../../edict-backend/tests/documents.test.mjs)

## Limites de escrita e transporte

| Etapa | No checkpoint | Na revisão |
| --- | --- | --- |
| Inspeção visual | 6.000 tokens por chamada, tipo de 100 caracteres, identificação de 1.000 e até 5 achados de 500 caracteres cada. A tentativa breve aceitava 320 na identificação e 3 achados de 160. | A inspeção e a tentativa breve usam instruções de concisão e o mesmo esquema de texto. A conferência continua verificando número de página, rotação e estrutura. A tentativa breve ainda pode ser usada para recuperar uma saída inválida ou incompleta. |
| Agrupamento | 6.000 tokens por chamada e tipo de até 100 caracteres. | O modelo recebe a instrução de usar um tipo curto. Cada página continua precisando aparecer uma única vez, em um grupo ou em revisão. O título que entra no nome do PDF tem limite próprio de 112 caracteres. |
| Fatos para o contexto | Até 8 fatos de 180 caracteres e 2 lacunas de 120 por bloco. A chamada ao GPT já omitia o teto de saída do Edict. | O Edict confere a estrutura e a referência ao bloco. Fatos e lacunas válidos passam inteiros para a redação. |
| Resumo e apontamentos | Parágrafo de até 6.000 caracteres, até 16 apontamentos de 300 caracteres no tratamento e até 12 incertezas de 1.500. A leitura direta aceitava 2.000 por apontamento. O código também podia cortar texto perto do tamanho máximo até a última frase completa. | A instrução pede um parágrafo conciso, claro, objetivo e curto. Os apontamentos válidos e os achados visuais são preservados. Um apontamento sem fato de referência é descartado. A página vem da fonte e aparece como `, PG. 1`. |
| Leitura direta e transcrição | 8.000 tokens na chamada comum e 3.500 na tentativa breve, que aceitava até 3.000 caracteres transcritos. Na leitura em blocos de PDF, eram até 18.000 caracteres de texto e 6.000 de descrição visual por página. | As chamadas documentais omitem o teto de saída do Edict onde o adaptador permite. A recuperação da transcrição informa os trechos ilegíveis ou ausentes e pode registrar cobertura completa se ler todo o texto. Um pedido claro de tratamento pode pular a transcrição preliminar do anexo. |
| Consulta do contexto | Resumo cortado em 800 ou 200 caracteres conforme a camada, quantidade reduzida de apontamentos e incertezas e corte do JSON em 18.000 caracteres. O coordenador rejeitava resultados acima de 20.000 caracteres por ferramenta ou 32.000 no conjunto. | A visão geral, a demanda em foco e o geral da pessoa recebem o resumo e os apontamentos completos. Nos antecedentes de outras demandas, a consulta inclui o resumo integral e omite os detalhes. Os tetos de 18.000, 20.000 e 32.000 desse caminho foram removidos. |
| Tela e ponte do desktop | A ponte aceitava até 40.000 caracteres no corpo, 4.000 por item e devolvia até 30 itens por lista. | A ponte valida os tipos e entrega o texto completo. O painel continua mostrando uma prévia de quatro linhas e dos três primeiros apontamentos, expansível em “Ver mais”. Os dois blocos são campos da mesma ficha. |

[Inspeção e agrupamento](../../edict-backend/src/document-processing/quality.ts) · [Esquemas de escrita](../../edict-backend/src/document-processing/archive.ts) · [Consulta da Sophia](../../edict-backend/src/context-read.ts) · [Coordenador](../../edict-backend/src/agents/flows.ts) · [Ponte do desktop](../../edict-desktop-app/shared/context.ts) · [Painel](../../edict-desktop-app/src/components/context/ContextPanel.tsx)

## Limites que continuam aplicados

| Onde | Limite e efeito |
| --- | --- |
| Envio e leitura | Até 20 anexos. Até 2 GiB por arquivo para guardar em chat ou na pasta. A leitura direta tem teto de 10 MiB. Na montagem comum, cada PDF preparado também passa pelo teto de 10 MiB, e o conjunto preparado passa pelo de 64 MiB. O PDF de trabalho e o manifesto serializado têm teto de 64 MiB. |
| Blocos e paginação | A extração de fatos percorre blocos de entrada de até 24.000 caracteres. A ferramenta `document_read` entrega até 12.000 caracteres por chamada, com `nextOffset` para continuar. A divisão preserva o texto disponível na origem. |
| Publicação e índice | O resumo é publicado antes do índice semântico. O índice divide a leitura em trechos de 1.800 caracteres, com 180 de sobreposição, e o banco aceita até 40.000 seções por publicação. A reserva de processamento dura 10 minutos desde a aquisição. O timeout da consulta de indexação é de 5 segundos por padrão e 120 segundos para o caminho de mais de 128 seções. |
| Duração e janela do modelo | Uma execução documental tem até 30 minutos e cada chamada documental até 5 minutos. Na medição do pod, o Qwen tinha oito sessões com 16.384 tokens de contexto por sessão. OpenAI e o adaptador local omitem o campo de teto de saída para chamadas documentais. O adaptador Anthropic envia `max_tokens: 128000` nesse caso, pois o campo é obrigatório. |
| Mensagens da Sophia | A chamada normal do coordenador usa 2.400 tokens de saída. Mensagens recebidas e respostas têm teto de 12.000 caracteres no banco. O resumo salvo do documento continua disponível mesmo se a resposta do chat falhar. |
| Memória e subagentes | O resumo da conversa tem 2.000 tokens de saída e teto de 6.000 caracteres. O subagente genérico aceita até 6.000 caracteres no texto da decisão e até 32.000 no conjunto de evidências das próprias ferramentas. Isso é separado dos limites antigos do coordenador, removidos acima. O subagente de cadastros tem teto de 16.000 tokens de saída e recebe até 16.000 caracteres de texto extraído dos anexos, com corte ao alcançar esse total. |
| Movimentações | As prévias de relatos e pendências em `client_context` continuam limitadas a 300, 600, 1.200 ou 2.000 caracteres conforme a camada. Esses cortes pertencem às movimentações, um tipo de registro distinto da ficha documental. |

[Configuração do backend](../../edict-backend/src/settings.ts) · [Inicializador do Qwen](../../edict-backend/scripts/runpod/edict-documents-qwen36.sh) · [Adaptador Anthropic](../../edict-backend/src/agents/anthropic-provider.ts) · [SQL de publicação](../database/supabase/documents/03_documents_functions.sql) · [SQL das mensagens](../database/supabase/sophia/01_sophia_tables.sql) · Subagente genérico · [Texto dos anexos para cadastros](../../edict-backend/src/agents/runtime.ts)

## Uma ficha por documento e onde há duplicação

**Regra de produto.** Cada documento da pasta tem uma ficha, com parágrafo e apontamentos. Painel, Sophia, demandas e processos referenciam essa ficha pelo ID do documento. O campo **Assunto** mostra o vínculo com a demanda ou “Geral” quando ela não existe. Abrir, renomear, mover ou vincular o mesmo registro a um processo preserva a ficha. [Documentos e acervo](../application/19-documentos-e-acervo.md) · [Visão da linha do tempo](../database/supabase/context/02_context_views.sql)

| Caminho | O que é gravado ou reaproveitado |
| --- | --- |
| **Tratar e salvar na pasta** | O tratamento gera uma síntese por PDF de saída, usando as páginas daquele PDF. A publicação recebe a síntese e a transcrição prontas e grava a ficha do registro da pasta, sem nova chamada para escrever outro resumo. Um PDF de entrada com vários documentos gera fichas para os documentos de saída. |
| **Guardar um anexo já lido** | O anexo do chat pode ter `analysis` e `extraction` no próprio registro. Quando a entrega reaproveita essa leitura, `clientContextFromReading` pega a transcrição e gera outra análise com a perspectiva do cliente. Nesse caminho podem coexistir duas sínteses do mesmo conteúdo, com IDs diferentes. A remoção do original temporário limpa o arquivo no volume, enquanto a extração e a análise do anexo podem continuar no histórico do chat. |
| **Guardar sem leitura prévia** | O caminho explícito “guardar como está” pula a leitura inicial. Na pasta, se ainda faltar contexto, o arquivo é lido quando consultado. Em entregas que tentam reaproveitar a leitura e não encontram as páginas, a rotina pode ler o arquivo salvo para montar a ficha. |
| **Consultar a ficha da pasta** | A coluna `documents.documents.analysis` é a fonte da ficha consultada pelo painel e pela Sophia por meio de `context.timeline`. O manifesto `clients/{cliente}/contexts/{documento}.json` no Backblaze guarda a transcrição e uma cópia da mesma análise, usada na restauração. `documents.sections` guarda trechos e embeddings da transcrição para buscas. |
| **Guardar novamente os mesmos bytes** | O hash é armazenado, mas o salvamento na pasta gera um novo UUID e trata a colisão pelo nome do arquivo. O contrato permite outro cadastro com o mesmo hash. Se for processado, o segundo cadastro pode receber outra ficha. |

O reaproveitamento no tratamento e as consultas à pasta seguem a regra de uma ficha por documento. A nova síntese ao guardar um anexo pré-lido e a possibilidade de salvar outra vez os mesmos bytes são pontos em que o código permite contextos distintos do mesmo conteúdo. A cópia da análise no manifesto é uma duplicação de armazenamento, gerada a partir da mesma síntese publicada no banco.

[Entrega e reutilização da leitura](../../edict-backend/src/agents/runtime.ts) · [Gravação e restauração do contexto](../../edict-backend/src/document-processing/archive.ts) · [Cadastro de documentos da pasta](../database/supabase/documents/03_documents_functions.sql)
