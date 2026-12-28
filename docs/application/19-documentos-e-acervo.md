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
- `ai/materials/` guarda só o material enviado para virar memória ou treinamento.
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

**Sophia e a pasta do cliente.** A habilidade de preparo (girar, separar, juntar, converter imagens em PDF e nomear "CPF - Tipo.pdf") recebe PDFs e imagens JPG/PNG do mesmo lote numa única chamada. Quando a pessoa pede para tratar e enviar documentos de cliente (`preparedDestination='client_documents'`), os PDFs preparados vão para a pasta do cliente com aquele CPF pelo mesmo envio da tela (`ClientDocuments.upload`), com miniatura e nome padronizado, nunca para `ai/materials/`.
- A pasta é escolhida pelo tipo: contratos, procurações e declarações vão para `office`; boletos e comprovantes de pagamento para `financial`; o restante para `personal`. Depois do envio, a pasta pode ser corrigida pela ação Editar.
- Sem cliente cadastrado com o CPF, nada é guardado: os PDFs ficam para download e a Sophia orienta a cadastrar o cliente.
- O cliente é localizado por `documents.find_client_by_document`, restrita ao backend. Na consulta da pasta pela Sophia, sem CPF/CNPJ digitado, o cliente também pode ser localizado pelo nome com `documents.find_clients_by_name` (cada palavra digitada, sem acento ou caixa, até 11 resultados ativos). Com homônimos, a Sophia mostra os nomes com trecho mascarado do documento (`***.018.036-**`) e pergunta qual; o número completo não vai ao modelo. Salvar e tratar continuam exigindo o CPF/CNPJ digitado.


## Processamento de documentos: três finalidades que não se misturam

| Finalidade | Para quê | Onde fica | Situação |
|---|---|---|---|
| Leitura do anexo no chat | A Sophia entender o arquivo e responder; a partir disso ela pode propor memória ou treinamento, ou guardar o arquivo na pasta do cliente | Supabase, preso à conversa (`documents.documents` com `retention='chat'`); some com a exclusão da conversa | Implementado |
| Material de IA | Base de memórias e treinamentos | `ai/materials/` no Backblaze, com manifesto da extração, seções e índice de busca | Implementado; não muda |
| Contexto documental do cliente | Registrar o que cada documento do cliente é e contém, para consulta e reuso | Ligado ao documento e ao cliente | Implementado em 05/12/2026 |

## Contexto documental do cliente (decisão de 05/12/2026, implementada)

**Regra de produto.** O contexto do trabalho com um cliente é o conjunto das fichas dos documentos dele. Painel, Sophia, conferência, análises, requerimentos e processos usam a ficha do mesmo documento. O parágrafo e os apontamentos são campos dessa ficha. [Limites e persistência na revisão de 14/12/2026](../plans/limites-e-persistencia-do-contexto-documental.md)

**O que é.** Uma anotação sobre um documento da pasta do cliente, gerada pelo processamento do arquivo:
- um tipo específico para identificar o documento;
- um parágrafo breve com os fatos do exemplar. Em uma identidade, por exemplo, traz titular, CPF e RG conforme os campos que constam, filiação, órgão emissor e datas. Um campo vazio, uma inscrição ilegível ou um número sem rótulo são descritos conforme a evidência;
- uma lista de apontamentos para localizar campos por página e registrar detalhes de conferência. Em identidades, a legibilidade das assinaturas do titular e do expedidor pode aparecer separadamente com a página de cada uma. Nome impresso, carimbo ou indicação de assinatura eletrônica são descritos como observações próprias;
- a transcrição integral, para leitura e busca;
- os problemas de leitura por página (por exemplo, OCR incompleto), que fazem parte da anotação e não são um registro à parte.

O modelo recebe instruções para escrever um parágrafo curto, claro e objetivo e selecionar apontamentos úteis. Os dados centrais entram no parágrafo. Para localizar um campo, o apontamento usa um rótulo curto, como “Composição familiar, PG. 1”. Observações de conferência descrevem o que se vê, como “Assinatura da titular legível, PG. 1”. A leitura integral conserva os demais dados. O Edict valida a estrutura e as referências de página. O painel oferece “Ver mais” para expandir a leitura.

Na ficha, datas completas e inequívocas usam `DD/MM/AAAA`, inclusive quando o original escreve por extenso. Em certidões, nascimento, registro e emissão são datas distintas. A transcrição conserva a grafia da fonte, e a ficha indica datas incompletas, ilegíveis ou divergentes conforme a evidência.

**Ligações.** Cada anotação aponta para o documento (ID e hash do arquivo lido) e para o cliente. O vínculo com a demanda alimenta o campo “Assunto” do painel, com “Geral” quando o documento não tem demanda. Ao referenciar o documento num processo, o vínculo usa o ID existente e a mesma anotação.

**Quando é gerado.**
- Documento tratado pela Sophia. A síntese produzida durante o preparo é publicada na pasta junto da leitura das páginas do PDF de saída.
- Anexo já lido e depois guardado na pasta. O salvamento pode reaproveitar a transcrição e gerar uma nova síntese com a perspectiva do cliente. A análise do anexo pode continuar vinculada à conversa.
- Arquivo enviado pela tela da pasta ou guardado sem leitura. A primeira consulta que exige a ficha gera o contexto, que passa a ser reaproveitado nas consultas ao mesmo registro.

**Quem usa.**
- A Sophia, para localizar, trazer e responder sobre documentos da pasta do cliente.
- As etapas futuras de trabalho com o cliente.

**O que deixou de existir.** O contexto de execução (`workflows.contexts`) e o job `workflows.document-quality`, criados em 04/12/2026 e nunca acionados, foram removidos (schema e código).

**Como foi implementado.**
- **Banco.** A ficha publicada fica em `documents.documents.analysis`. O painel e a Sophia leem essa ficha pela visão `context.timeline`. As seções com embeddings atendem à busca. [Estrutura de documents](../database/supabase/documents/readme.md#contexto-documental-do-cliente-decisão-de-05122026)
- **Manifesto.** O Backblaze guarda a transcrição e uma cópia da análise em `clients/{cliente}/contexts/{documento}.json`. A cópia serve para restaurar a ficha publicada e é apagada com o documento.
- **Identidade do arquivo.** O contexto é reaproveitado por ID. Um novo salvamento com os mesmos bytes pode gerar outro cadastro e outra ficha, pois o contrato atual permite repetir o hash.
- **Sob demanda:** `client_folder_find` localiza documentos da pasta pelo CPF ou CNPJ digitado e por termo; `client_folder_open` monta o contexto na primeira abertura (lendo o arquivo) e o reaproveita depois. A Sophia lê o texto integral com `document_read`, e o arquivo aparece para download abaixo da resposta, pelo download em fluxo da pasta.
- **Busca:** os documentos do cliente com contexto entram na busca semântica (`document_search`) só quando ela é sobre aquele cliente (veja Alcance da busca, abaixo).

## Qualidade documental

O subagente de qualidade é chamado no chat. O chamador define o modo e fornece apenas documentos autorizados.

- **Analisar.** Consulta os arquivos disponíveis, identifica tipo e fatos legíveis e aponta problemas por página. O resultado aparece na conversa. O modo não grava objetos no Backblaze.
- **Preparar para salvar.** Identifica quais páginas pertencem ao mesmo documento, agrupa frente e verso, separa PDFs, corrige a rotação quando verificada e define o nome. Cada PDF tem um registro próprio. Páginas com classificação ou agrupamento incerto ficam pendentes de revisão.

Quando o tratamento encontra como titular alguém diferente do cliente da pasta, a Sophia lista os tipos de documento por titular e pergunta se pode guardar os arquivos na pasta indicada. A autorização permite continuar com os mesmos anexos. A ficha continua vindo da leitura do documento. A conferência continua quando a pessoa pede um PDF único para o lote, pois a titularidade é avaliada antes de juntar os grupos.

O parecer descreve a qualidade visual e a legibilidade, agrupando páginas com achados semelhantes e indicando o campo afetado quando verificável. No modo Analisar, ele aparece na resposta e acompanha a vida do chat. No tratamento, corte, reflexo, desfoque e demais achados sobre a imagem entram diretamente na lista de apontamentos. O parágrafo registra o dado essencial que ficou ilegível quando isso compromete a leitura.

O preparo recebe os originais do lote (PDFs e imagens JPG ou PNG, até 20) e o CPF informado na conversa. Os anexos são juntados num único PDF de trabalho, na ordem informada: cada imagem vira uma página (ajustada ao tamanho A4, com a resolução original) e as páginas dos PDFs são copiadas. A inspeção visual e o agrupamento correm sobre esse conjunto, de modo que frente e verso em fotos separadas formam um só PDF; cada página guarda o anexo e a página de origem. Outros tipos (WEBP, HEIC, Office, áudio, vídeo) não são convertidos pelo preparo: a Sophia pede o arquivo em JPG, PNG ou PDF, ou guarda como está. Uma falha na extração automática de texto ainda permite usar o original no preparo. O código normaliza o CPF e aplica a máscara ao gerar o nome, como `000.000.000-00 - CNH.pdf`. Páginas legíveis podem seguir com ressalvas de qualidade. Páginas em branco, ilegíveis ou de orientação inconclusiva seguram o conjunto para revisão. Em PDFs com campos de formulário, os valores preenchidos são fixados no conteúdo da página antes do preparo, e o lote segue normalmente; só um formulário que não pode ser fixado vai para conferência, e os demais anexos podem ser tratados sem ele.

**Pipeline documental (28/12/2026, etapa 10, bloco 1).** Três chaves de `settings.ts` estão ligadas depois da [avaliação com modelos reais](../plans/avaliacao-etapa-9.md#resultados-23122026):
- **Triagem** (`NATIVE_TEXT_TRIAGE`): página de PDF com texto legível e nada desenhado é lida pelo texto, sem visão; página sem texto nem desenho é tratada como em branco pelo código. Imagem, assinatura, rubrica, campo, rotação ou texto danificado mantêm a visão.
- **Transcrição** (`INSPECTION_TRANSCRIPTION`): a inspeção visual devolve o texto da página na mesma chamada, com `[ilegível]` onde não dá para ler, nunca completado. A camada de texto do PDF continua tendo prioridade; a transcrição vale para a página sem texto.
- **Ficha** (`DOCUMENT_DOSSIER`): o tratamento registra o que cada etapa produziu numa ficha versionada (páginas, documentos, titular, retenção, pendências e divergências). Só registra; nenhuma decisão lê a ficha ainda.

O compartilhamento com o catálogo de tipos (`DOCUMENT_SHARING`) e a evidência na busca e nas Peças (`DOCUMENT_EVIDENCE`) continuam desligados (bloco 2): o primeiro depende de cadastrar os tipos do escritório em Configurações → Tipos de documento.

**Tipos do escritório (decisão do usuário em 28/12/2026, cadastrados).** Pessoais: RG, CIN, CPF, CNH, certidão de nascimento, certidão de casamento e comprovante de residência. Escritório: contrato de honorários e procuração. Processo: notificação do indeferimento, laudo médico, extrato bancário e contracheque. Nenhum tipo retém por falta do verso: frente e verso que chegam juntos sempre viram um PDF só, e um documento de várias páginas também. O compartilhamento (`DOCUMENT_SHARING`) está ligado desde então; a evidência na busca e nas Peças (`DOCUMENT_EVIDENCE`) continua desligada e é a última chave.

**Documento retido (28/12/2026).** Retido é o documento que não vai para a pasta até a pessoa confirmar. Os prontos do lote são guardados na hora, e o original do retido fica na conversa. Na confirmação ("pode guardar assim mesmo", `acceptHeld`, ou a resposta sobre o processo, `process`), o anexo é preparado de novo, e o que já tinha sido guardado dele não é salvo outra vez: as páginas guardadas por anexo ficam nos checkpoints do tratamento. Um pedido novo sobre os mesmos arquivos (PDF único, outra pasta) guarda de novo. A outra parte de um documento retido (mesmo tipo e mesmo titular, como o verso separado de um RG) espera com ele, para o documento sair inteiro num PDF só.

| Motivo | Quando |
| --- | --- |
| Trecho ilegível, página em branco, rotação incerta | a inspeção apontou |
| Dúvida no agrupamento | o modelo pôs a página num documento e também em conferência |
| Tipo contestado | a leitura indicou outro tipo do catálogo |
| Falta saber em qual processo guardar | o tipo vai para a pasta do processo e o processo não foi identificado |
| Outra parte de um documento pendente | mesmo tipo e mesmo titular de um retido |

**Agrupamento sem recusa (28/12/2026).** Uma resposta do agrupamento com estrutura estranha nunca derruba o lote (`settleGrouping`, em `quality.ts`). Página num documento e também em conferência fica no documento, que é retido com o motivo "uma página ficou em dúvida ao separar os documentos". Página esquecida na resposta vai para conferência. Página em dois documentos, ou que não existe, manda o lote inteiro para conferência. O ajuste fica no trace (`document.grouping_settled`). Na tela, documento retido e página em conferência têm o mesmo efeito: a Sophia diz o que ficou pendente e pergunta se pode guardar assim mesmo.

Os PDFs preparados ficam temporariamente em volume privado por até 24 horas, com nome final e páginas de origem. A resposta lista os arquivos para conferência. Excluir o chat ou a pasta remove os arquivos preparados temporários.

Um pedido para criar memória ou treinamento segue sua própria proposta de conteúdo e confirmação. A intenção vem do contexto, do que a pessoa pediu e do material indicado.

## Consulta de documentos pela Sophia

- A ferramenta antiga `document_lookup_by_cpf`, que procurava PDFs pelo CPF só no acervo pessoal antigo, saiu do catálogo da Sophia em 05/12/2026. A rota HTTP do acervo antigo continua disponível.
- `document_search` e `document_read` trabalham sobre material já processado (acervo e anexos da conversa).
- A pasta do cliente é consultada por `client_folder_find` e `client_folder_open`, descritas no contexto documental do cliente.
- A busca tenta três vezes antes de a Sophia dizer que não encontrou: o termo inteiro, cada palavra relevante dele e, por fim, a pasta inteira, para ela escolher pelo título e pelo tipo (identidade pode estar como RG ou Carteira de Identidade). Partes guardadas em arquivos separados, como frente e verso, são abertas juntas.
- Pedido de tratar segue sempre pelo preparo; uma recusa ou falha anterior do preparo não autoriza guardar PDFs ou imagens como estão. Se o preparo falhar, a Sophia diz o que falhou e pergunta se a pessoa quer guardar sem tratamento.

## Envio e processamento dos anexos do chat

O clipe do compositor aceita os tipos da pasta do cliente (lista em `edict-backend/src/file-types.ts`): até 20 arquivos por mensagem, até 2 GB por arquivo. Arquivos selecionados permanecem disponíveis para tentar novamente em caso de falha de envio; é possível enviar sem escrever texto. Cada upload tem um UUID estável por documento, hash SHA-256 do original e conferência de tamanho e hash pelo armazenamento.

O painel global de Movimentações acompanha a densidade da janela e anima a abertura e a retração da lista. Depois que todas as movimentações terminam com sucesso, recolhe a lista e mantém o cabeçalho com o resumo e o botão de reabrir. Novas movimentações abrem a lista. Se houver falha, o painel deixa o resultado disponível para conferir e tentar novamente quando houver essa ação. Movimento reduzido desativa a transição.

O preload obtém o caminho do arquivo no disco e o processo principal do Electron o envia em fluxo ao backend; conteúdo colado, sem caminho, vai em bytes até 10 MB. A interface não escolhe caminho, URL ou credencial. Redis recebe somente texto e IDs dos documentos, nunca os binários. Antes do modelo, o backend resolve os anexos do pedido e executa o leitor adequado. O orçamento de um turno com anexos é de 30 minutos (até 20 arquivos, lidos até 4 ao mesmo tempo, em `documents.parallelReadings`); estado e lease evitam processamento concorrente.

A Sophia lê os tipos abaixo até 10 MB. Os demais (vídeo, áudio, outros tipos, arquivos maiores) ficam prontos com cobertura `none`, conhecidos pelo nome e pelo tipo.
- PDF: todas as páginas; texto nativo e leitura visual por API. Páginas sem texto seguem OCR externo individualmente; números de página e divergências são preservados.
- Imagens (PNG, JPEG, WebP): transcrição e descrição visual.
- DOCX: corpo, tabelas, cabeçalhos, rodapés, notas, comentários e outros textos OOXML. Entidades externas/DTD são recusadas. Imagens/objetos sem extração textual geram indicação de cobertura parcial.
- XLSX: todas as abas e células preenchidas, coordenadas, fórmulas e resultados armazenados; fórmulas/macros não são executadas.
- CSV/TXT: texto UTF-8. Não há execução de conteúdo.

Arquivos Office têm inspeção do diretório ZIP antes da expansão, com até 64 MB expandidos. Falhas preservam o original e registram o estado failed. A Sophia recebe a cobertura e as limitações e não deve dizer que entendeu integralmente um conteúdo parcial.

O entendimento usa o nível `balanced`, o OCR usa `fast` e a Sophia `strong` (`FLOW_MODELS`, no provedor de `MODEL_PROVIDER`). Não existe procedimento jurídico automático ou publicação de treinamento decorrente de um upload.

## Persistência e consulta

`documents.documents`, `sections` e `message_documents` seguem os metadados e status universais. [SQLs e colunas](../database/supabase/documents/readme.md).
- **Anexos do chat:** o Supabase guarda cadastro, estado, cobertura, entendimento e extração integral vinculados à conversa. O original fica no volume privado até ser preparado ou guardado na pasta do cliente, ou até a limpeza diária. Não há índice vetorial desses anexos.
- **Material de IA (`ai/materials`):** o Supabase guarda metadados, estado e índice; o Backblaze guarda o original e o manifesto com toda a extração e localizadores. Todo o texto extraído é dividido em seções com sobreposição e embeddings `text-embedding-3-small` de 1536 dimensões, com índice HNSW.
- **Pasta do cliente:** o Supabase guarda o registro, o estado do contexto e as seções; o Backblaze guarda o arquivo e o manifesto do contexto.

`document_search` localiza trechos e fontes; `document_read` percorre toda a extração com offset/nextOffset. Trechos não são apresentados como o documento completo.

### Alcance da busca (22/12/2026)

Decisão do usuário: a busca nunca procura nos documentos de todos os clientes.

- **Com cliente:** `document_search` recebe o CPF/CNPJ digitado pela pessoa ou o nome do cliente, resolvidos como no `client_folder_find`, e opcionalmente um processo dele. A busca fica nos documentos desse cliente; com processo, nos da pasta do processo e nos referenciados nele (`documents.case_references`). O processo só é procurado entre os processos daquele cliente (`matchCase`, em `client-folders.ts`).
- **Sem cliente:** só o conhecimento do escritório (`area` diferente de `client`) e os anexos da conversa.
- **Anexos da conversa (opção A, decisão do usuário em 22/12/2026):** o anexo do chat ainda não tem cliente, então a busca **com cliente** nunca o traz. Sem cliente, quando os trechos vêm de mais de um anexo, a ferramenta avisa que podem ser de pessoas diferentes e que, na dúvida, a Sophia pergunta. Quando a mensagem tem dois ou mais anexos, o servidor avisa o mesmo junto deles (`attachmentsOfMessage`, em `agents/runtime.ts`). Esse aviso é instrução, não garantia: o isolamento completo do anexo depende de ele ter cliente, o que fica para outra decisão.
- **Cliente com homônimos ou não encontrado, processo que não é do cliente ou processo sem cliente:** a ferramenta devolve a pergunta para a pessoa, sem resultado e sem buscar em todos.
- **Vários clientes:** uma busca por cliente; não há um ranking único misturando clientes.
- **Distância exata** sobre os trechos do cliente (`MATERIALIZED`), porque o índice HNSW filtrado depois pode devolver menos trechos do que existem. Cada trecho volta com a similaridade.
- **Abrir pelo id:** `document_read` e `client_folder_open` só abrem um documento de cliente que o próprio pedido mostrou (anexos da mensagem, busca, pasta ou Administrador de Contexto). O registro fica em `document-processing/access.ts`, por pedido.
- **Testes:** `tests/document-scope.test.mjs` e, no banco real, `scripts/check-document-scope.mjs` (transação desfeita no fim), com dois clientes de laudos iguais.

Limiar de similaridade e reranking ficam para depois dos evals.

Os documentos guardados e os PDFs preparados oferecem download autenticado, sem URL pública ou token do Backblaze. Exclusão física do chat ou da pasta apaga extrações e registros transitórios exclusivos e preserva documentos guardados, memórias e ensinamentos independentes.

## Verificação

`node scripts/check-documents.mjs` usa fixtures sintéticas e sempre faz rollback, sem alterar Auth. `node scripts/check-document-integrations.mjs --live` chama Backblaze/OpenAI com PDF/CSV sintéticos, testa OCR externo, fontes integrais, RAG e histórico; reverte banco e remove somente os objetos que criou.

Erro de envio aparece sob a mensagem do usuário, em vermelho, com a frase “Não consegui enviar sua mensagem. Tente novamente.” e ação de nova tentativa. Os IDs do envio e do anexo são preservados.

## Documentos de cliente enviados pelo chat (05/12/2026)

- **Anexo:** aceita os mesmos tipos da pasta do cliente, até 2 GB. O desktop envia o arquivo em fluxo a partir do disco; conteúdo colado, sem caminho, vai em bytes até 10 MB.
- **Leitura:** a Sophia lê PDF, imagens, Word, Excel, CSV e TXT até 10 MB. Vídeo, áudio, outros tipos e arquivos maiores ficam prontos com cobertura `none`: ela conhece o arquivo pelo nome e pelo tipo, sem ler o conteúdo.
- **Tratamento por tipo:**
  - Tratamento pedido pela pessoa: PDFs e imagens JPG/PNG do lote passam juntos pelo preparo, que identifica cada documento, junta frente e verso e páginas do mesmo documento (inclusive de fotos separadas), gira, converte em PDF, nomeia e envia para a pasta.
  - Envio direto para a pasta, sem pedido de tratamento: os arquivos vão como estão pela ação `client_folder_save`, inclusive imagens, com título pelo que foi lido ou pelo nome do arquivo.
  - Word, Excel, textos, áudio, vídeo e demais tipos sempre vão como estão.
  - A pasta (Pessoais, Escritório, Financeiro) segue o tipo do documento.
- **Nome:** `{CPF/CNPJ com máscara} - {título}.{ext}`, pelo mesmo envio da tela da pasta (`ClientDocuments.deliver`).
- **Cliente:** o CPF ou CNPJ precisa ter sido digitado pela pessoa na conversa. Sem cliente cadastrado, nada é guardado.
- **Original:** fica no volume privado até ser preparado ou guardado na pasta, ou até a limpeza diária, para que a pessoa possa informar o CPF numa mensagem seguinte.

**Limpeza para recomeçar do zero (05/12/2026).** Com autorização do usuário, sem backup: 201 clientes (200 fictícios), 1 lead, 8 origens e os 24 documentos das pastas foram apagados do banco, e as 47 versões de arquivos sob `clients/` foram removidas do Backblaze. Os documentos fictícios citados acima não existem mais.

## Tratamento universal de arquivos (06/12/2026)

O catálogo de tipos aceitos é único (`edict-backend/src/file-types.ts`) e vale para a pasta do cliente e para o chat. Cada tipo diz o que é e como o tratamento o recebe:

| Tratamento | Tipos | O que acontece |
| --- | --- | --- |
| `treat` | PDF, JPG/JPEG/JFIF, PNG | Junta, separa, gira e nomeia como PDF por documento |
| `convert` | WEBP, HEIC, HEIF, AVIF, TIFF, BMP, GIF | Vira PNG (ffmpeg; HEIC pelo heif-convert) e segue como foto; se não converter, vai como está |
| `keep` | Word, Excel, apresentações, textos e dados (TXT, CSV, JSON, XML, OFX), e-mails (EML, MSG), assinaturas e certificados públicos, áudio, vídeo, compactados, fotos RAW, design e CAD | Guardado como está, com título e pasta |

- O preparo recebe o lote inteiro: não recusa por tipo e não lê arquivos que não precisam de tratamento.
- PDF assinado digitalmente nunca é alterado, para a assinatura continuar válida; só recebe o nome padrão.
- Campos de formulário sem aparência (assinaturas invisíveis, campos ocultos) são retirados antes de fixar o formulário.
- Tipo fora do catálogo é recusado no envio, com aviso que nomeia a extensão. Executáveis, scripts, Office com macro, HTML, SVG e chaves privadas ficam fora de propósito.

## Tratar e salvar pela pasta do cliente (08/12/2026)

- Ao enviar PDFs ou imagens na pasta do cliente (pelo botão ou arrastando), a pessoa escolhe: **Só enviar**, que guarda como estão, como antes; ou **Tratar e salvar**. Sem PDF nem imagem no lote, o envio segue direto.
- **Tratar e salvar** usa o mesmo tratamento do chat e da voz, sem código novo de tratamento (`src/components/clients/folder-treatment.ts`):
  1. Os arquivos escolhidos sobem como anexos de uma conversa temporária da Sophia (`client-documents:attach`; a página continua recebendo só tokens opacos, nunca caminhos).
  2. A Sophia recebe o pedido de tratar e guardar na pasta daquele cliente, com o CPF/CNPJ e `documentAction:'treat'`, e a instrução de não perguntar nada.
  3. O painel de movimentações mostra cada arquivo e a tarefa de tratamento. O resultado chega num aviso do toaster, e a pasta é recarregada.
- O tratamento escolhe a pasta pelo tipo de cada documento, e a leitura do contexto acontece logo depois de guardado. Os arquivos que não são PDF nem imagem vão como estão.
- As conversas temporárias da voz e da pasta ficam num só lugar (`src/components/sophia/temporary-conversations.ts`): fora da lista do chat e excluídas ao terminar. As que ficarem pendentes são excluídas na próxima abertura.

## Pasta do processo e pastas do Financeiro · 21/12/2026

Decisão do usuário: guardar no processo e no Financeiro funciona por código, e os agentes só informam o que a pessoa pediu.

| Pedido | O que o código faz (`edict-backend/src/client-folders.ts`) |
| --- | --- |
| Pasta do processo | Encontra o processo ativo do cliente pelo número CNJ, protocolo, referência ou tipo de ação. Com um só, usa esse. Com mais de um, devolve a lista para a pessoa escolher |
| Cliente sem processo | Devolve a orientação de oferecer o cadastro. Depois do cartão confirmado, os mesmos anexos são guardados |
| Financeiro com nome | Usa a pasta com esse nome ou cria na hora de guardar |
| Financeiro de um processo | Usa ou cria a pasta ligada ao processo. Há uma por processo, com o nome dele |
| Sem pedido de pasta | A pasta padrão do tipo no catálogo (Configurações → Tipos de documento); sem tipo cadastrado, Pessoais, Escritório ou Financeiro pela regra do código |
| Tipo com pasta padrão Processo (28/12/2026) | O processo apontado pela pessoa (tipo de ação, protocolo ou CNJ, no campo `process`), ou o único processo do cliente. Sem identificação, esses documentos esperam e a Sophia mostra os processos do cliente para a pessoa escolher; os outros documentos do lote seguem a pasta do próprio tipo |

O destino é conferido antes de ler qualquer página e vale para o lote inteiro. O preparo (`document_prepare`) e o envio sem tratamento (`client_folder_save`) recebem o mesmo campo `folder`. A resposta informa a pasta em que cada arquivo ficou.

Na tela, o Financeiro mostra as pastas e o botão **Nova pasta**, com nome livre ou um processo do cliente. Pasta com nome pode ser renomeada, e só pasta vazia é excluída. Tratar dentro de um processo ou de uma pasta guarda ali. Um processo com documentos em sua pasta do Financeiro não é excluído.

As peças leem as pastas livres do Financeiro e a do próprio processo; a de outro processo fica fora.

## Ritmo do tratamento · 21/12/2026

Decisão do usuário: quem interpreta o pedido é o modelo, nunca uma lista de palavras, e nada é lido ou conferido duas vezes.

| Etapa | Como funciona |
| --- | --- |
| **Intenção** (`agents/attachment-intent.ts`) | Um modelo rápido vê só a mensagem, a conversa recente e os nomes dos arquivos, e decide: tratar, guardar como estão ou ler, e quais arquivos ler. Se a decisão falhar, tudo é lido |
| **Conferência** | Cada página é guardada assim que fica pronta, pela origem dela (arquivo e número). Outra ordem, uma falha ou a confirmação continuam de onde parou |
| **Paralelismo** | Até 12 páginas por vez com provedor em nuvem (`cloudInspections`); o pod mantém o próprio perfil. PDFs assinados são conferidos junto com os demais, e até 8 análises de texto e resumos andam ao mesmo tempo (`parallelAnalysis`) |
| **Titular** | Nome incompleto é a mesma pessoa quando começa igual e as palavras aparecem na mesma ordem. Filho, Neto e Júnior distinguem pessoas |
| **Confirmação** | A pergunta sobre outro titular vale para aquelas páginas, uma vez. A confirmação sem anexos tem o mesmo prazo do tratamento, de 30 minutos |

Medição de 21/12/2026 com GPT e 24 páginas fictícias: 19,7 s com 4 por vez, 11,3 s com 8 e 8,0 s com 12, sem recusa por limite de uso. Quando o provedor recusa por excesso, a chamada espera e tenta de novo.

## Processos administrativos e judiciais · 21/12/2026

Decisão do usuário: o PA é um documento fechado. Ele vai para a pasta exatamente como veio, sem separar, girar ou converter, com ou sem assinatura eletrônica no arquivo. O que importa é o conteúdo, principalmente o que levou ao indeferimento e o que os peritos disseram, porque a reanálise e a petição respondem a isso.

`edict-backend/src/document-processing/case-file.ts` cuida dessa leitura, no tratamento, no chat e na pasta do cliente:

1. Antes de separar qualquer coisa, o PDF com cinco páginas ou mais passa por uma pergunta curta ao modelo: é a cópia dos autos de um processo? No escaneado, sem texto digital, as duas primeiras páginas são lidas para responder.
2. As páginas com pouco texto, que costumam ser laudos escaneados dentro do PA, são lidas como imagem.
3. Os fatos saem por assunto, com página e, nos decisivos, o trecho literal. Fato sem página é descartado.
4. O resumo e os pontos seguem esta ordem: decisão, motivo, perícia médica do órgão, avaliação social, laudo juntado, renda e grupo familiar, requisitos, pedido, provas, exigências, prazos, identificação e contradições.

O laudo do médico particular nunca se mistura com a perícia do órgão. Perícia cancelada, em branco ou sem conclusão também é registrada. Páginas e fatos lidos ficam guardados por 24 horas, então uma nova tentativa continua de onde parou.

Os pontos vão para a ficha do documento, para o Contexto do cliente e para os agentes de peças.

## Busca na pasta do cliente (22/12/2026)

A pasta informada em `client_folder_find` só estreita a busca. Se o termo não estiver nela, a ferramenta procura em todas as pastas do cliente e diz onde achou, e a resposta de "nada com o termo" traz todos os documentos do cliente, de todas as pastas. Origem: um pedido da carteira de identidade guardada na pasta do processo que a busca, restrita a Pessoais por suposição do modelo, não encontrou.
