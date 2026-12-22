# Esquema documents

Cada documento tem um UUID. O cadastro no Supabase acompanha o arquivo atual, e o Backblaze conserva o original e a extração integral dos arquivos arquivados.

| Tabela | Responsabilidade |
| --- | --- |
| `documents` | Dono, área, escopo, origem, nome, chaves de armazenamento, hash, estado de processamento e cobertura. `extraction` guarda o conteúdo integral de um anexo temporário. `analysis` guarda o entendimento do processamento. `storage_purged_at` registra a conclusão da remoção de objetos de acervo. |
| `knowledge_documents` | Vínculo de um arquivo de referência (área `ai`) com um treinamento (e com as instruções, quando vierem), até 10 ativos por registro. Memórias não têm anexos. Escrita só pelas funções do executor. Ver [o schema sophia](../sophia/readme.md#instruções-e-arquivos-de-referência--em-desenho-22122026). |
| `sections` | Índice de consulta dos arquivos arquivados. Referência ao documento, posição, unidade, offsets, texto e embedding. |
| `message_documents` | Associação entre mensagem e documento, com posição. O vínculo inativa quando a mensagem de um documento arquivado é apagada. A exclusão do chat remove os anexos transitórios exclusivos. |

O acervo pessoal usa `ai/materials/{document_id}/original.ext` e `ai/materials/{document_id}/extracted.json`. O nome de download fica no cadastro. O prefixo `clients/{client_id}/documents/{document_id}/arquivo.pdf` está reservado ao módulo de clientes. Repetir um envio com o mesmo UUID e hash preserva a operação original. Uma colisão com conteúdo diferente retorna conflito.

Uma referência a arquivo em chat ou treinamento usa o UUID do documento. Quando a última referência ativa a uma fonte de conhecimento arquivada é retirada, o worker remove os objetos físicos e registra a conclusão no cadastro. O acervo pessoal independente fica disponível ao dono.

A view `documents.document_overview` reúne os documentos ativos para leitura pelo backend; `client_id` e `case_id` entraram no fim dela em 22/12/2026, para a busca ficar presa ao cliente e ao processo. Funções privadas validam dono, conversa, pedido e integridade. RLS e grants restringem a Data API. Triggers mantêm os metadados universais e registram as movimentações no audit.

A criação deste schema requer `users.users`, `sophia.conversations`, `sophia.messages`, `audit.events`, `extensions.vector` e o papel `edict_backend`. A função `sophia.register_document_run` e as funções da Sophia que consultam os documentos são instaladas após as tabelas documentais.

## Contexto documental do cliente (decisão de 05/12/2026)

Regra de produto em [documentos e acervo](../../../application/19-documentos-e-acervo.md#contexto-documental-do-cliente-decisão-de-05122026-implementada). Não há tabela nova: o contexto de um documento da pasta do cliente usa as mesmas colunas de processamento de `documents.documents`, já usadas pelos anexos do chat e pelo material de IA.

| Coluna | No documento do cliente (`area='client'`) |
|---|---|
| `processing_state` | `stored` antes do processamento, `processing` durante a execução, `ready` após a conclusão e `failed` em caso de erro. O resumo pode ser publicado antes do índice. Uma leitura com indicação de resumo pendente também pode chegar a `ready`. |
| `coverage` | `full` ou `partial` conforme a leitura; `none` para arquivos guardados sem leitura (vídeo, áudio, outros tipos ou acima de 10 MB) |
| `analysis` | Tipo (`kind`), resumo (`summary`), apontamentos (`points`), incertezas e problemas de leitura. Os achados visuais do tratamento entram em `points`. |
| `extracted_key` | Chave do manifesto em `clients/{cliente}/contexts/{documento}.json` no Backblaze, com a transcrição, os localizadores e uma cópia da análise publicada. |
| `unit_count`, `processed_units` | unidades lidas (páginas, abas, blocos) |
| `documents.sections` | trechos da transcrição com embeddings, para a busca semântica. Documento de cliente só entra numa busca presa ao cliente dele (e, se pedido, ao processo), desde 22/12/2026 |

**Ligação.** O documento aponta para o cliente (`client_id`) e guarda o hash do arquivo (`sha256`). A ficha e o manifesto usam o ID do documento, preservado ao renomear ou mover. A visão `context.timeline` lê `analysis` do registro da pasta. O hash pode aparecer em mais de um cadastro, porque o contrato da pasta garante a unicidade da chave de armazenamento. [Fluxos de reutilização e nova síntese](../../../plans/limites-e-persistencia-do-contexto-documental.md#uma-ficha-por-documento-e-onde-há-duplicação)

**Funções.**
- `claim_processing` aceita documentos da pasta do cliente para qualquer usuário ativo, além dos próprios documentos do usuário.
- `finish_processing` exige, para documentos do cliente, o manifesto em `clients/{cliente}/contexts/{documento}.json`.
- Em documentos do cliente, `publish_context` grava o resumo e os metadados do manifesto sob a mesma reserva de processamento, antes da indexação. `restore_context` publica um manifesto já verificado e encerra a reserva sem reconstruir o índice. A visão de Contexto e a consulta direta usam o resumo e o manifesto mesmo se a indexação estiver pendente ou falhar.
- `delete_client_document` apaga também as seções e devolve o manifesto para remoção no Backblaze.

**Removido.** O schema `workflows` (contexto de execução e job de qualidade, criados em 04/12/2026 e nunca usados).

## Vínculo de documento com processo (escrita direta, 06/12/2026)

`documents.case_documents` liga um documento de outra pasta do cliente a um processo, sem duplicar o arquivo. O app grava direto: reativa o vínculo existente (`UPDATE status`) ou cria (`INSERT case_id, document_id`); remover inativa. O trigger `documents.check_case_document` exige processo ativo e documento ativo do mesmo cliente, fora da pasta de processo. RLS: usuário logado e ativo; sem DELETE direto (o vínculo sai em cascata quando o processo é excluído). A antiga `set_case_reference` foi removida.

## Pastas do Financeiro · 21/12/2026

`documents.folders` guarda as pastas dentro do Financeiro de cada cliente. Cada uma tem um nome (`name`, único por cliente) ou um processo (`case_id`, um por processo), nunca os dois. `documents.documents.folder_id` só é aceito com `category = 'financial'`, e uma pasta com documentos não é excluída. O caminho no Backblaze usa o ID da pasta, então renomear não move arquivos.

A escrita é direta, com validação em `check_folder` e audit por trigger. A view `documents.client_folders` traz o nome (ou o do processo) e a contagem, e deve ser criada depois de `matters.client_cases`. As funções de envio e mudança de pasta recebem `p_folder`.

## A conferir: `documents.documents.extraction` (anotado em 22/12/2026)

A pedido do usuário, conferir depois o que exatamente essa coluna guarda e para que serve. O que se sabe até agora: é jsonb, está vazia nos registros atuais e guarda a extração dos anexos do chat (`retention='chat'`), que saem quando o chat é excluído. A busca dentro da conversa (`edict-backend/src/document-processing/archive.ts`, consulta com `jsonb_array_elements(v.extraction->'units')`) e a leitura do anexo dependem dela. Nos demais documentos, a extração fica no Backblaze (`extracted_key`). Para retirar o jsonb do banco, seria preciso levar também a extração dos anexos do chat ao Backblaze e mudar a busca.
