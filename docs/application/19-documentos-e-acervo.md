# Documentos, acervo e consulta da Nav

Implementação autorizada e banco conferido em 03/12/2026. A primeira versão foi publicada em `20261203-nav-documents-6ad0938c5a2e`. A revisão posterior distingue anexos transitórios e acervo; publicação atual registrada no documento do ambiente. Documentos e memórias têm persistência e funções distintas: um arquivo não é transformado automaticamente em memória nem em regra do escritório.

## Organização

O bucket privado configurado no backend é `next-system-private`. As credenciais `BACKBLAZE_BUCKET_NEXT_BACKEND_KEY_ID` e `BACKBLAZE_BUCKET_NEXT_BACKEND_APPLICATION_KEY` são lidas do Vault; o nome do bucket fica em settings.ts. O serviço valida a privacidade do bucket antes de usá-lo.

```
ai/materials/{document_id}/original.ext
ai/materials/{document_id}/extracted.json
```

Esse é o caminho dos arquivos explicitamente arquivados, pessoais do usuário autenticado. Anexos comuns não são enviados ao Backblaze. `office/documents/...` é o namespace reservado para o escritório. Um documento de cliente ou do escritório usado pela IA deverá ser referenciado em sua origem, sem cópia automática para `ai/`.

Para o futuro módulo de clientes, o caminho aprovado para um PDF é `clients/{client_id}/documents/{document_id}/arquivo.pdf`, com uma chave estável por documento. Defina o nome do PDF, como `CPF - CNH.pdf`, ao salvar seu registro no Next. O download autenticado usa o nome gravado. Os identificadores da chave e os metadados enviados ao Backblaze ficam livres de CPF. O tipo do documento pertence ao registro no Next e permite agrupá-lo na interface. A análise registra a identidade do arquivo efetivamente lido e pode ser refeita após uma substituição.

## Qualidade documental

O mesmo subagente pode ser chamado no chat ou por uma etapa do fluxo. O chamador define o modo e fornece apenas documentos autorizados.

- **Analisar.** Consulta os arquivos disponíveis, identifica tipo e fatos legíveis e aponta problemas por página. No chat, o resultado aparece na conversa. O modo não grava objetos no Backblaze.
- **Preparar para salvar.** Identifica quais páginas pertencem ao mesmo documento, agrupa frente e verso, separa PDFs, corrige a rotação quando verificada e define o nome no momento da preparação. Cada PDF terá um registro próprio. Páginas com classificação ou agrupamento incerto ficam pendentes de revisão. O fluxo de envio decide quando persistir o resultado.

O parecer é a apresentação dos achados. Na Nav, ele aparece na resposta e acompanha a vida da conversa. Ao executar uma etapa de um fluxo, a inspeção contribui com fatos, achados de qualidade e pendências curtas, com o ID e o hash do arquivo e a página quando disponível. O Supabase guarda somente essa contribuição no contexto da execução. Cada etapa lê o contexto acumulado e acrescenta seus resultados. A decisão de mérito pertence ao fluxo responsável.

A primeira implementação conecta o subagente aos PDFs e imagens autorizados da conversa. Quando o original transitório expirou, a Nav recebe a extração disponível com a limitação visual. A preparação de PDFs produz os arquivos em memória, com o nome final e suas páginas de origem. O processamento é reutilizável por uma etapa de envio e fica sujeito à revisão para páginas ilegíveis ou de orientação inconclusiva. A separação de PDFs com campos de formulário requer conferência.

O cadastro de clientes e seu armazenamento ainda são etapas futuras. O executor de contexto do backend recebe o ID da execução, carrega as contribuições anteriores, executa o subagente e grava os itens estruturados da etapa. O acervo usa a chave estável descrita acima para o arquivo aprovado.

## Envio e processamento

O clipe do compositor aceita PDF, DOCX, XLSX, CSV, TXT, PNG, JPEG e WebP: até cinco arquivos por mensagem, até 10 MB por arquivo. Arquivos selecionados ficam na memória da interface e permanecem disponíveis para tentar novamente em caso de falha de envio; é possível enviar sem escrever texto. Cada upload tem um UUID estável por documento para repetição da operação, hash SHA-256 do original e conferência de tamanho/hash pelo armazenamento. Uma resposta de upload perdida pode ser recuperada sem duplicar o arquivo por tentativa cega.

O processo principal do Electron envia o multipart autenticado ao backend. Não aceita caminho local arbitrário, URL ou credencial escolhida pela interface. Redis recebe somente texto e IDs de versões, nunca os binários. Antes do modelo, o backend resolve os anexos do pedido, lê o original e executa o leitor adequado. O orçamento de um turno com anexos é de dez minutos; estado/lease evitam processamento concorrente. A autorização é revalidada nas fronteiras de chamadas externas e ao concluir as escritas.

- PDF: todas as páginas; texto nativo e leitura visual por API. Páginas sem texto seguem OCR externo individualmente; números de página e divergências são preservados.
- DOCX: corpo, tabelas, cabeçalhos, rodapés, notas, comentários e outros textos OOXML. Entidades externas/DTD são recusadas. Imagens/objetos sem extração textual geram indicação de cobertura parcial.
- XLSX: todas as abas e células preenchidas, coordenadas, fórmulas e resultados armazenados; fórmulas/macros não são executadas. Gráficos e imagens não são anunciados como extraídos.
- CSV/TXT: texto UTF-8, inclusive campos CSV com separadores e quebras de linha entre aspas. Não há execução de conteúdo.

Arquivos Office têm inspeção do diretório ZIP antes da expansão, com até 64 MB expandidos. Extensão, assinatura e conteúdo são verificados. Falhas preservam o original e registram o estado failed; ready/full exige leitura válida. A Nav recebe a cobertura e as limitações e não deve dizer que entendeu integralmente um conteúdo parcial.

O entendimento usa Sol; OCR usa Luna; a Nav mantém Terra. Cada parte necessária é lida, com consolidação limitada por lote quando o material é extenso. A análise e a extração integral são persistidas; um documento pronto não é analisada novamente só por abrir outra conversa. Não existe procedimento jurídico automático ou publicação de treinamento decorrente de um upload.

## Persistência e consulta

`documents.documents`, `sections` e `message_documents` seguem os metadados/status universais. Em anexos transitórios, Supabase guarda cadastro, estado/cobertura, entendimento e extração integral vinculados à conversa; original fica temporariamente no volume privado da VPS e é descartado ao concluir o turno. Não há índice vetorial desses anexos. Em acervo, Supabase guarda metadados/estado/índice e Backblaze guarda original completo e manifesto com toda a extração e localizadores. Nenhum resumo substitui esses objetos. [SQLs e colunas](../database/supabase/documents/readme.md).

No acervo, todo o texto extraído é dividido em seções com sobreposição e embeddings `text-embedding-3-small` de 1536 dimensões. O índice HNSW acelera localização; a busca limita resultados e aplica dono/escopo. Não indexa nem duplica cadastros de users.

`document_search` e `document_read` são ferramentas comuns do runtime, reutilizáveis por futuros subagentes. A primeira localiza trechos e fontes; a segunda permite percorrer toda a extração com offset/nextOffset. Trechos não são apresentados como o documento completo. O manifesto lido pode ser reutilizado somente durante aquele turno; não há cache de documentos pessoais entre usuários.

Os metadados dos anexos reaparecem no histórico. Anexos transitórios preservam a extração e as conclusões no chat, com download do original indisponível após o descarte. Apenas acervo oferece download autenticado, com no-store e sem URL pública ou token do Backblaze. Exclusão física do chat/pasta apaga extrações e registros exclusivos transitórios e preserva acervo, memórias e ensinamentos independentes. A limpeza legada de PDFs temporários não alcança o bucket.

## Escopo desta entrega

O fluxo implementado é de anexos pessoais na Nav. Ensinar e guardar no acervo são pedidos feitos pelo chat, sem seletor ou formulário de entendimento. Correções de ensinamentos atualizam os mesmos registros; publicação de skills exige aprovação expressa e nav.train/admin. Biblioteca documental, upload vinculado a cliente/escritório, avaliação de resultados e executor jurídico são etapas distintas. A publicação de conhecimento compartilhado deverá respeitar nav.train; não há endpoint nesta entrega que converta um anexo pessoal em documento público do escritório.

## Verificação

`node scripts/check-documents.mjs` usa fixtures sintéticas e sempre faz rollback, sem alterar Auth. `node scripts/check-document-integrations.mjs --live` chama Backblaze/OpenAI com PDF/CSV sintéticos, testa OCR externo, fontes integrais, RAG e histórico; reverte banco e remove somente os objetos que criou. Há testes de extração, ZIP/XML inválidos, idempotência após perda de conexão e autorização HTTP, além do cenário Electron de enviar sem texto, reabrir e baixar os mesmos bytes.


A promoção ao acervo usa o mesmo ID e exige o original ainda temporário ou reenviado. Não recria um original a partir de texto. Arquivar não publica ao escritório. Erro de envio aparece sob a mensagem do usuário, em vermelho, com a frase “Não consegui enviar sua mensagem. Tente novamente.” e ação de nova tentativa. Os IDs do envio/anexo são preservados.
