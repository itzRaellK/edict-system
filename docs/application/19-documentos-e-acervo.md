# Documentos e consulta da Sophia

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Implementação autorizada e banco conferido em 03/12/2026. A primeira versão foi publicada em `20261203-nav-documents-6ad0938c5a2e`. A revisão posterior distingue anexos transitórios e documentos guardados; publicação atual registrada no documento do ambiente. Documentos e memórias têm persistência e funções distintas: um arquivo não é transformado automaticamente em memória nem em regra do escritório.

## Organização

O bucket privado configurado no backend é `edict-system-backend` (substituiu `next-system-private` em 05/12/2026). As credenciais `BACKBLAZE_BUCKET_EDICT_BACKEND_KEY_ID` e `BACKBLAZE_BUCKET_EDICT_BACKEND_APPLICATION_KEY` são lidas do Vault; o nome do bucket fica em settings.ts. O serviço valida a privacidade do bucket antes de usá-lo.

```
ai/materials/{document_id}/original.ext
ai/materials/{document_id}/extracted.json
```

Esse é o caminho dos arquivos gravados pelo fluxo anterior. A busca e o download autorizados continuam disponíveis para esses registros. Anexos comuns não são enviados ao Backblaze. `office/documents/...` é o namespace reservado para o escritório. Um documento de cliente ou do escritório usado pela IA deverá ser referenciado em sua origem, sem cópia automática para `ai/`.

## Pastas dos clientes (decisão de 05/12/2026, implementada)

**Duas áreas que não se misturam:**
- `ai/materials/` guarda só o material enviado para virar memória, treinamento ou skill.
- `clients/` guarda os documentos dos clientes. Isso inclui os que a habilidade de preparo (girar, separar, renomear) trata no chat a pedido da pessoa: eles vão para a pasta do cliente, nunca para `ai/materials/`.

**Estrutura** (cada cliente tem sua pasta, identificada pelo ID do cadastro, que nunca muda):

```
clients/{id_do_cliente}/
  personal/      {CPF/CNPJ com máscara} - {título}.{ext}   (documentos pessoais)
  office/        contratos, procurações, declarações
  financial/     boletos, comprovantes
  lawsuits/{id_do_processo}/   documentos que nascem no processo
  thumbnails/{id_do_documento}.jpg   miniatura pequena (até 320 px)
```

**Nome do arquivo:**
- Segue o padrão `123.456.789-00 - RG.pdf`. Em CNPJ, a barra vira hífen, para não criar subpasta.
- Nome repetido recebe ` (2)`, ` (3)`.
- A extensão vem do tipo do arquivo. São aceitos PDF, imagens, vídeos, áudios, documentos Office/OpenDocument, texto, CSV, ZIP/RAR/7z e e-mail. Executáveis são recusados.

**Processos sem duplicação.** A pasta do processo guarda só o que nasce nele. Documentos pessoais, do escritório ou financeiros usados no processo entram por **referência** (`documents.case_documents`), sem cópia do arquivo.

**Tamanho e envio.** O envio é universal em fluxo, até 2 GB por arquivo:
- o Electron lê do disco e envia como corpo binário;
- o backend envia ao Backblaze numa requisição até 32 MB e, acima disso, pela API de arquivos grandes do B2 (partes de 32 MB);
- o download também é em fluxo.

Os materiais lidos pela IA continuam limitados a 10 MB.

**Banco.** `documents.documents` com `area='client'`, `client_id`, `category` (`personal`, `office`, `financial`, `process`), `case_id` e `title`. As pastas de processo ficam em `matters.cases`.

**Acesso:**
- Leitura pelas views `documents.client_documents`, `documents.case_references` e `matters.client_cases`, com as mesmas regras de visibilidade dos clientes.
- Envio, download e exclusão definitiva passam pelo backend (rotas `/v1/clients/...`), que exige pessoa ativa, mas não a permissão da Sophia.
- Criar pastas de processo e referenciar documentos usam RPCs da sessão.
- Documentos não são inativados: excluir é sempre exclusão definitiva (hard delete) e remove o arquivo, a miniatura e as referências. Qualquer usuário ativo pode excluir (os clientes são abertos a todos), sem permissão específica: a regra fica só em `delete_client_document`. O evento fica em `audit.events`.

**Tela.**
- O ícone de pasta na coluna Ações do cliente abre a pasta, com Voltar no topo.
- Filtros por texto e tipo; miniaturas ou lista.
- Seções Pessoais, Escritório, Financeiro e Processos.
- Envio de vários arquivos com título e pasta, pastas de processo e referências.
- Visualizador universal (`src/components/viewer/FileViewer`), no `Modal` global em tamanho `viewer` (grande e centralizado, limitado à janela), à maneira do Google Drive: setas para o arquivo anterior/próximo, Esc ou o X fecham, zoom em PDF e imagem, PDF em páginas contínuas com contador e player próprio de vídeo e áudio na base (tempo, posição, volume e velocidade). Tipos sem visualização mostram o nome e o convite para baixar.
- Visualização até 50 MB. Um único botão Baixar (no visualizador e nas ações do item) grava qualquer tamanho direto no disco.
- O modal Editar reutiliza `Modal`, `FormInput` e `SearchableSelect`, sem select nativo.

**Renomear e trocar de pasta.** A ação Editar do documento muda o título e a pasta. O backend copia o arquivo no próprio Backblaze (`b2_copy_file`, sem download), aplica a mudança no banco conferindo que o caminho não mudou nesse meio-tempo, e só então apaga o arquivo antigo. Em qualquer falha, a cópia é descartada e o original permanece. Ao entrar na pasta de um processo, o documento deixa de ser referência em outros processos.

**Por que renomear copia e apaga.** O Backblaze B2, como todo armazenamento de objetos (S3 e similares), não tem pastas nem uma operação de renomear ou mover. Cada arquivo é um objeto imutável cujo nome completo inclui a "pasta" (`clients/.../personal/...`). A forma documentada pelo próprio B2 de renomear é copiar no servidor (`b2_copy_file`, sem download) e apagar o original. O nome no bucket leva o CPF e o título por decisão do projeto, então renomear ou trocar de pasta sempre passa por essa cópia.

**`lawsuits`.** A pasta dos processos se chama `lawsuits/{id}`, nome do futuro schema de processos. A tabela atual `matters.cases` é provisória até esse schema ser desenhado.

**Miniaturas.**
- No envio, imagens, vídeos e PDFs ganham uma miniatura JPEG de até 320 px e no máximo 3 MB (na prática, poucos KB), gerada pelo backend com ffmpeg (imagens e um quadro do vídeo) e poppler (primeira página do PDF).
- Ela fica em `clients/{cliente}/thumbnails/{id}.jpg` e não muda ao renomear ou mover.
- A tela carrega só a miniatura, nunca o arquivo inteiro.
- Documentos do Office, áudios e outros tipos mostram o ícone do tipo. Gerar miniatura de documentos do Office exigiria o LibreOffice no container (cerca de 400 MB).

**Envio na tela.**
- Arrastar arquivos para a página (ou para uma seção específica) inicia o envio na hora para a pasta correspondente: o preload resolve cada arquivo solto com `webUtils.getPathForFile` e o processo principal o converte em token, como na seleção nativa.
- O painel de envios fica no canto inferior direito, fora da pasta, e continua visível ao navegar:
  - o cabeçalho fica sempre à vista e a lista pode ser recolhida;
  - a rolagem é livre e as linhas são renderizadas de 5 em 5;
  - cada envio tem um anel cinza que fica verde com a porcentagem real dos bytes enviados.
- No máximo 3 arquivos são enviados em paralelo; os demais aguardam na fila.

**Envios simultâneos.** Duas pessoas podem enviar ao mesmo tempo o mesmo título para o mesmo cliente:
- O banco garante um único registro por caminho; quem perde remove só a versão que ele mesmo gravou (`b2_delete_file_version` pelo ID).
- O download usa o ID exato do arquivo registrado (`b2_download_file_by_id`).
- Renomear e mover seguem a mesma regra, então nenhum envio apaga ou substitui o arquivo de outra pessoa.
- O limite de envios por minuto da pasta do cliente é 300.

**Documentos fictícios.** Em 05/12/2026, a pedido do usuário, foram enviados 19 documentos fictícios (PDFs, fotos, um vídeo e um áudio) para três clientes fictícios, entre eles Luzia Souza Dias.

**Órfãos.** Os 6 registros do bucket antigo, cujos arquivos não existiam mais, foram excluídos com autorização em 05/12/2026.

**Sophia e a pasta do cliente.** A habilidade de preparo existente (girar, separar, nomear "CPF - Tipo.pdf") continua igual. Quando a pessoa pede para tratar e enviar documentos de cliente (`preparedDestination='client_documents'`), os PDFs preparados vão para a pasta do cliente com aquele CPF pelo mesmo envio da tela (`ClientDocuments.upload`), com miniatura e nome padronizado, nunca para `ai/materials/`.
- A pasta é escolhida pelo tipo: contratos, procurações e declarações vão para `office`; boletos e comprovantes de pagamento para `financial`; o restante para `personal`. Depois do envio, a pasta pode ser corrigida pela ação Editar.
- Sem cliente cadastrado com o CPF, nada é guardado: os PDFs ficam para download e a Sophia orienta a cadastrar o cliente.
- O cliente é localizado por `documents.find_client_by_document`, restrita ao backend.


## Qualidade documental

O mesmo subagente pode ser chamado no chat ou por uma etapa do fluxo. O chamador define o modo e fornece apenas documentos autorizados.

- **Analisar.** Consulta os arquivos disponíveis, identifica tipo e fatos legíveis e aponta problemas por página. No chat, o resultado aparece na conversa. O modo não grava objetos no Backblaze.
- **Preparar para salvar.** Identifica quais páginas pertencem ao mesmo documento, agrupa frente e verso, separa PDFs, corrige a rotação quando verificada e define o nome no momento da preparação. Cada PDF terá um registro próprio. Páginas com classificação ou agrupamento incerto ficam pendentes de revisão. O fluxo de envio decide quando persistir o resultado.

O parecer descreve a qualidade visual e a legibilidade, agrupando páginas com achados semelhantes e indicando o campo afetado quando verificável. A orientação e a rotação são tratadas no preparo para envio. Na Sophia, ele aparece na resposta e acompanha a vida da conversa. Ao executar uma etapa de um fluxo, a inspeção contribui com fatos, achados de qualidade e pendências curtas, com o ID e o hash do arquivo e a página quando disponível. O Supabase guarda somente essa contribuição no contexto da execução. Cada etapa lê o contexto acumulado e acrescenta seus resultados. A decisão de mérito pertence ao fluxo responsável.

O subagente recebe PDFs e imagens autorizados para análise. O preparo recebe o PDF original e o CPF informado na conversa ou fornecido pelo fluxo responsável. Uma falha na extração automática de texto ainda permite usar o original no preparo. Se faltar o CPF, o original fica temporariamente disponível para continuar após a resposta. O código normaliza o CPF e aplica a máscara ao gerar o nome, como `000.000.000-00 - CNH.pdf`. Páginas legíveis podem seguir com ressalvas de qualidade. Páginas em branco, ilegíveis ou de orientação inconclusiva seguram o conjunto para revisão. PDFs com campos de formulário requerem conferência.

Na Sophia, os PDFs preparados ficam temporariamente em volume privado por até 24 horas, com nome final e páginas de origem. A resposta lista os arquivos para conferência. A conversa pode continuar com o mesmo PDF enquanto o original estiver disponível. Excluir o chat ou a pasta remove os arquivos preparados temporários.

O cadastro de clientes e seu armazenamento ainda são etapas futuras. O executor de contexto do backend recebe o ID da execução, carrega as contribuições anteriores, executa o subagente e grava os itens estruturados da etapa. O armazenamento usa a chave estável descrita acima para o arquivo aprovado.

A Sophia recebe anexos para trabalhar na conversa. Pedidos para salvar documentos de cliente dependem do vínculo e do armazenamento desse módulo. Um pedido para criar memória, habilidade ou treinamento segue sua própria proposta de conteúdo e confirmação. A intenção vem do contexto, do que a pessoa pediu e do material indicado.

## Consulta inicial em Clientes

A página Clientes busca os PDFs já guardados pela conta autenticada. O CPF é comparado com o prefixo completo do nome, aceitando a máscara e o formato anterior com 11 dígitos. Essa primeira consulta usa os documentos guardados pelo fluxo anterior. O vínculo definitivo entre arquivo e cliente depende do cadastro de clientes e do seu ID.

O desktop pagina a lista em grupos de 100 e abre o PDF na própria página, com navegação e download. A Sophia usa a mesma busca quando o usuário pede para trazer um documento por CPF. O tipo pode restringir a consulta. Os downloads aparecem abaixo da resposta quando a consulta encontra um PDF guardado. A mensagem de preparo lista os nomes para conferência.

## Envio e processamento

O clipe do compositor aceita PDF, DOCX, XLSX, CSV, TXT, PNG, JPEG e WebP: até cinco arquivos por mensagem, até 10 MB por arquivo. Arquivos selecionados ficam na memória da interface e permanecem disponíveis para tentar novamente em caso de falha de envio; é possível enviar sem escrever texto. Cada upload tem um UUID estável por documento para repetição da operação, hash SHA-256 do original e conferência de tamanho/hash pelo armazenamento. Uma resposta de upload perdida pode ser recuperada sem duplicar o arquivo por tentativa cega.

O processo principal do Electron envia o multipart autenticado ao backend. Não aceita caminho local arbitrário, URL ou credencial escolhida pela interface. Redis recebe somente texto e IDs dos documentos, nunca os binários. Antes do modelo, o backend resolve os anexos do pedido, lê o original e executa o leitor adequado. O orçamento de um turno com anexos é de dez minutos; estado/lease evitam processamento concorrente. A autorização é revalidada nas fronteiras de chamadas externas e ao concluir as escritas.

- PDF: todas as páginas; texto nativo e leitura visual por API. Páginas sem texto seguem OCR externo individualmente; números de página e divergências são preservados.
- DOCX: corpo, tabelas, cabeçalhos, rodapés, notas, comentários e outros textos OOXML. Entidades externas/DTD são recusadas. Imagens/objetos sem extração textual geram indicação de cobertura parcial.
- XLSX: todas as abas e células preenchidas, coordenadas, fórmulas e resultados armazenados; fórmulas/macros não são executadas. Gráficos e imagens não são anunciados como extraídos.
- CSV/TXT: texto UTF-8, inclusive campos CSV com separadores e quebras de linha entre aspas. Não há execução de conteúdo.

Arquivos Office têm inspeção do diretório ZIP antes da expansão, com até 64 MB expandidos. Extensão, assinatura e conteúdo são verificados. Falhas preservam o original e registram o estado failed; ready/full exige leitura válida. A Sophia recebe a cobertura e as limitações e não deve dizer que entendeu integralmente um conteúdo parcial.

O entendimento usa Sol; OCR usa Luna; a Sophia mantém Terra. Cada parte necessária é lida, com consolidação limitada por lote quando o material é extenso. A análise e a extração integral são persistidas; um documento pronto não é analisada novamente só por abrir outra conversa. Não existe procedimento jurídico automático ou publicação de treinamento decorrente de um upload.

## Persistência e consulta

`documents.documents`, `sections` e `message_documents` seguem os metadados/status universais. Em anexos transitórios, Supabase guarda cadastro, estado/cobertura, entendimento e extração integral vinculados à conversa; original fica temporariamente no volume privado da VPS e é descartado ao concluir o turno. Não há índice vetorial desses anexos. Para documentos guardados, Supabase guarda metadados/estado/índice e Backblaze guarda original completo e manifesto com toda a extração e localizadores. Nenhum resumo substitui esses objetos. [SQLs e colunas](../database/supabase/documents/readme.md).

Quando um documento guardado é indexado, todo o texto extraído é dividido em seções com sobreposição e embeddings `text-embedding-3-small` de 1536 dimensões. O índice HNSW acelera localização; a busca limita resultados e aplica dono/escopo. Não indexa nem duplica cadastros de users.

`document_search` e `document_read` são ferramentas comuns do runtime, reutilizáveis por futuros subagentes. A primeira localiza trechos e fontes; a segunda permite percorrer toda a extração com offset/nextOffset. Trechos não são apresentados como o documento completo. O manifesto lido pode ser reutilizado somente durante aquele turno; não há cache de documentos pessoais entre usuários.

Os metadados dos anexos reaparecem no histórico. Anexos transitórios preservam a extração e as conclusões no chat, com download do original indisponível após o descarte. Os documentos guardados e os PDFs preparados oferecem download autenticado, com no-store e sem URL pública ou token do Backblaze. Exclusão física do chat/pasta apaga extrações e registros exclusivos transitórios e preserva documentos guardados, memórias e ensinamentos independentes. A limpeza legada de PDFs temporários não alcança o bucket.

## Escopo desta entrega

O fluxo implementado recebe anexos na Sophia. Pedidos de análise, preparo e ensino são entendidos pelo contexto do chat. Correções de ensinamentos atualizam os mesmos registros; publicação de skills exige aprovação expressa e sophia.train/admin. Biblioteca documental, upload vinculado a cliente/escritório, avaliação de resultados e executor jurídico são etapas distintas. A publicação de conhecimento compartilhado deverá respeitar sophia.train; não há endpoint nesta entrega que converta um anexo pessoal em documento público do escritório.

## Verificação

`node scripts/check-documents.mjs` usa fixtures sintéticas e sempre faz rollback, sem alterar Auth. `node scripts/check-document-integrations.mjs --live` chama Backblaze/OpenAI com PDF/CSV sintéticos, testa OCR externo, fontes integrais, RAG e histórico; reverte banco e remove somente os objetos que criou. Há testes de extração, ZIP/XML inválidos, idempotência após perda de conexão e autorização HTTP, além do cenário Electron de enviar sem texto, reabrir e baixar os mesmos bytes.


Erro de envio aparece sob a mensagem do usuário, em vermelho, com a frase “Não consegui enviar sua mensagem. Tente novamente.” e ação de nova tentativa. Os IDs do envio/anexo são preservados.

## Documentos de cliente enviados pelo chat (05/12/2026)

- **Anexo:** aceita os mesmos tipos da pasta do cliente, até 2 GB. O desktop envia o arquivo em fluxo a partir do disco; conteúdo colado, sem caminho, vai em bytes até 10 MB.
- **Leitura:** a Sophia lê PDF, imagens, Word, Excel, CSV e TXT até 10 MB. Vídeo, áudio, outros tipos e arquivos maiores ficam prontos com cobertura `none`: ela conhece o arquivo pelo nome e pelo tipo, sem ler o conteúdo.
- **Tratamento por tipo:**
  - PDF com vários documentos, páginas tortas ou frente e verso separados: preparo (separa, gira, junta e nomeia) e envio para a pasta.
  - Imagens, Word, Excel, textos, áudio, vídeo e demais arquivos, ou um PDF que já é um único documento: guardados como estão pela ação `client_folder_save`, com título pelo que foi lido ou pelo nome do arquivo.
  - A pasta (Pessoais, Escritório, Financeiro) segue o tipo do documento.
- **Nome:** `{CPF/CNPJ com máscara} - {título}.{ext}`, pelo mesmo envio da tela da pasta (`ClientDocuments.deliver`).
- **Cliente:** o CPF ou CNPJ precisa ter sido digitado pela pessoa na conversa. Sem cliente cadastrado, nada é guardado.
- **Original:** fica no volume privado até ser preparado ou guardado na pasta, ou até a limpeza diária, para que a pessoa possa informar o CPF numa mensagem seguinte.
