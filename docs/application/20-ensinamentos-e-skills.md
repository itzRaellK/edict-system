# Ensinamentos e skills

Implementado e conferido no Supabase em 03/12/2026. Publicação desta revisão registrada no documento do ambiente.

Anexos comuns são transitórios: original no volume privado apenas durante processamento, extração integral e conclusão no contexto da conversa, sem Backblaze ou embeddings globais. Exclusão de conversa/pasta elimina estes dados. Acervo exige escolha explícita e mantém original/índice. Imagens PNG/JPEG/WebP entram por OCR/visão externa, sem OCR local.

Ensinar a Nav é uma intenção expressa no diálogo. Não há seletor de finalidade no envio. O fluxo conserva a extração completa, organiza o entendimento e consolida memórias de procedimento por assunto. O usuário corrige pelo chat; a Nav atualiza os mesmos registros afetados, preservando IDs e demais critérios. Não criar editor manual ou modal para o entendimento do modelo. Uma parte comum pode servir às orientações específicas do mesmo treinamento. Não dividir por limite arbitrário nem publicar inferências como requisitos da fonte.

Proposta de ensinamento persistida em nav.trainings: id estável do pedido, owner_id, título, entendimento, perguntas, source_content integral e source_conversation_id SET NULL. nav.skills: id, training_id FK, name, kind common/procedure, content sem limite de 32000, published_at/by. Ambas seguem metadados/status universais, audit e views privadas. Publicação exige nav.train/admin; demais usuários podem propor. Somente skills publicadas entram nas ferramentas do runtime; fonte privada não é exposta pelo catálogo.

Subagente trained_task usa ferramentas fechadas de pesquisa/leitura das orientações e dos documentos autorizados. Nenhum documento cria código executável, RPC ou permissão. Não há fine-tuning. Texto da fonte, orientação editável e publicação são coisas distintas. Dados já consolidados em treinamento sobrevivem à exclusão do chat.

A imagem fornecida é um checklist interno, não uma enumeração legal universal. Preservar nomes, condições como se houver, LOAS DEF e siglas sem expandi-las por suposição. Distinguir documento de meio de acesso: não solicitar ou incorporar senhas reais ao treinamento. Não salvar a transcrição desta imagem como reference data nos SQLs.

Correção explícita do usuário nesta revisão: não usar formulários para editar o entendimento. teaching_read mostra o conteúdo, teaching_update aplica a mensagem atual à memória existente de forma atômica e teaching_publish grava a aprovação expressa quando autorizado. Chat continua sendo a interface de construção/correção.
