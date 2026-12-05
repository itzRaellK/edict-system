# Esquema documents

Cada documento tem um UUID. O cadastro no Supabase acompanha o arquivo atual, e o Backblaze conserva o original e a extração integral dos arquivos arquivados.

| Tabela | Responsabilidade |
| --- | --- |
| `documents` | Dono, área, escopo, origem, nome, chaves de armazenamento, hash, estado de processamento e cobertura. `extraction` guarda o conteúdo integral de um anexo temporário. `analysis` guarda o entendimento do processamento. `storage_purged_at` registra a conclusão da remoção de objetos de acervo. |
| `sections` | Índice de consulta dos arquivos arquivados. Referência ao documento, posição, unidade, offsets, texto e embedding. |
| `message_documents` | Associação entre mensagem e documento, com posição. O vínculo inativa quando a mensagem de um documento arquivado é apagada. A exclusão do chat remove os anexos transitórios exclusivos. |

O acervo pessoal usa `ai/materials/{document_id}/original.ext` e `ai/materials/{document_id}/extracted.json`. O nome de download fica no cadastro. O prefixo `clients/{client_id}/documents/{document_id}/arquivo.pdf` está reservado ao módulo de clientes. Repetir um envio com o mesmo UUID e hash preserva a operação original. Uma colisão com conteúdo diferente retorna conflito.

Uma referência a arquivo em chat, treinamento ou skill usa o UUID do documento. Quando a última referência ativa a uma fonte de conhecimento arquivada é retirada, o worker remove os objetos físicos e registra a conclusão no cadastro. O acervo pessoal independente fica disponível ao dono.

A view `documents.document_overview` reúne os documentos ativos para leitura pelo backend. Funções privadas validam dono, conversa, pedido e integridade. RLS e grants restringem a Data API. Triggers mantêm os metadados universais e registram as movimentações no audit.

A criação deste schema requer `users.users`, `sophia.conversations`, `sophia.messages`, `audit.events`, `extensions.vector` e o papel `edict_backend`. A função `sophia.register_document_run` e as funções da Sophia que consultam os documentos são instaladas após as tabelas documentais.
