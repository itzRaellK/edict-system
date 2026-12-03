# Acervo documental e processamento

Estrutura aplicada e conferida no Supabase em 03/12/2026. Backblaze preserva originais e extrações integrais; Supabase guarda cadastro, versões, índice recuperável e vínculos com mensagens. Memórias continuam em nav.memories.

| Tabela | Dados específicos |
| --- | --- |
| documents | id, owner_id, area (ai/office), scope (personal/organization), name, retention (chat/archive), conversation_id (obrigatória apenas em chat). Nav arquiva para ai/materials e personal. Clients é reservado até existir cadastro e vínculo reais. |
| versions | id, document_id, original_key, original_file_id, mime_type, byte_size, sha256, extracted_key, processing_state, unit_count, processed_units, coverage, analysis, processing_request_id/until, error_code. Também tem extraction jsonb; no modo chat conserva a extração integral, enquanto o original é temporário. No acervo, extraction é NULL e extracted_key aponta para o manifesto integral. storage_purged_at registra a remoção concluída no Backblaze. |
| sections | id, version_id, ordinal, unit_label, start_offset, end_offset, content, embedding vector(1536). Índice derivado cobre todo texto extraído; não substitui original nem extração completa. |
| message_documents | id, message_id opcional FK SET NULL, version_id FK RESTRICT, position. Exclusão de chat remove seus registros transitórios exclusivos. Vínculos com acervo ficam inativos. Versões arquivadas usadas como fonte de treinamento ou skill ficam elegíveis para limpeza após a última referência ativa de conhecimento ou de chat. |

Todas as tabelas seguem status active/inactive e created_at/by, updated_at/by, inactivated_at/by. Auditoria automática imutável sem conteúdo privado ou credenciais. Sem Data API pública do schema. Escritas privadas revalidam identidade; pessoas consultam seus documentos pessoais e os publicados para o escritório. Esta entrega só grava uploads pessoais. A publicação futura de escopo organization deverá exigir admin/nav.train; não há endpoint de publicação documental nesta revisão. Fonte pessoal não é compartilhada só porque o modelo a citou.

Originais em ai/materials/{document_id}/versions/{version_id}/original.ext ou office/documents/...; extracted.json contém toda extração com unidades/localizadores. Prefixo clients/{client_id}/documents/... reservado. A limpeza de temporários nunca exclui esses originais. Upload idempotente usa UUID da versão escolhido para a operação, tamanho e hash; conflito não sobrescreve um original diferente.

Estados de processamento são independentes do status universal. stored/processing/ready/failed registram execução; cobertura pending/full/partial descreve a leitura. Lease curta protege processamento concorrente sem transação aberta durante chamadas externas. Busca mostra somente versões prontas. Arquivo parcial não é anunciado como integralmente entendido.

Extração local percorre texto/estrutura; OCR/visão usa API externa. Planilhas percorrem todas as abas/linhas e preservam coordenadas/fórmulas; nenhum executável, macro ou fórmula é executado. Somente no acervo, trechos e embeddings são produzidos de toda extração, com referência de origem; leitura integral permanece possível pelo original e pelo manifesto extraído.

Pré-requisitos: users/nav/audit, papel técnico next_backend e pgvector em extensions. Ordem: extensão/tabelas, funções/guardas, triggers, views/políticas/grants e ligação de anexos ao registro de turnos Nav. SQLs permanentes criam base nova, não são migrations.

Bucket privado validado: next-system-private. Quinze verificações de autorização, estado, idempotência e preservação após exclusão de chat passaram com rollback. [Fluxo implementado e limites](../../../application/19-documentos-e-acervo.md).


Anexo comum usa save_chat_upload e extração integral em versions.extraction, sem Backblaze/embeddings. Original no volume privado é descartado ao fim do turno. archive_chat_version promove explicitamente os mesmos IDs ao acervo, com revalidação de dono, conversa e pedido ativo, substituindo extraction pelo manifesto integral no Backblaze. remove_chat_materials aceita exclusivamente o material transitório do chat autorizado; audit permanece imutável. Memórias e ensinamentos são independentes. Trinta e seis verificações transacionais de armazenamento/ensinamentos/arquivamento passaram com rollback.
