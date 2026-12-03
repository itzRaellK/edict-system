# Conversas, pastas e memória da Nav

Estado de 03/12/2026: quatro tabelas, duas views privadas, quatorze funções, quatorze triggers e dez políticas conferidos no Supabase. Escopos de memória pessoal/escritório e publicação por treinador aplicados preservando os registros. Backend ativo: 20261203-nav-office-memory-78d298a88a2c. Scripts canônicos criam base vazia; não são migrations. Pré-requisitos: users, audit e papel técnico next_backend.

## Colunas de negócio

Todas as tabelas têm id UUID, status active/inactive e created_at/by, updated_at/by, inactivated_at/by. Metadados seguem users.set_record_metadata; eventos imutáveis em audit.events não recebem conteúdo das mensagens ou memórias. Exceção autorizada em 03/12: o dono com acesso à Nav exclui fisicamente seus chats/pastas e mensagens, com auditoria. Memórias continuam independentes e sua exclusão física permanece administrativa.

| Tabela | Colunas específicas |
| --- | --- |
| folders | owner_id FK users.users; name varchar(60). Nome único entre pastas ativas do dono, normalizado por lower/btrim. |
| conversations | owner_id; title varchar(120); folder_id opcional; draft text até 12000; summary text; summarized_through_turn integer; active_request_id e active_request_until opcionais. |
| messages | conversation_id; request_id; turn_index; role user/assistant; content text até 12000; response jsonb na mensagem assistant. Únicos por conversa/pedido/papel e conversa/turno/papel. |
| memories | owner_id; scope personal/organization; content text até 32000; source_conversation_id opcional; confirmed_at/by opcionais. Pessoal confirma pelo dono; escritório publica por admin/nav.train. |

Pasta/conversa e memória/conversa de origem precisam do mesmo dono. Guardas verificam o vínculo quando muda, sem uma consulta adicional por mensagem comum. source_conversation_id é proveniência com ON DELETE SET NULL: excluir a conversa preserva a memória, removendo só essa referência.

## Memória e contexto

Histórico original persiste por conversa. Resumo incremental não apaga mensagens nem é memória global. A entrada do modelo conserva orçamento de oito turnos e 24 mil caracteres, mais fatos necessários e seleção de memórias confirmadas. Preparação carrega prévias de 280 caracteres de até dez pessoais e dez do escritório publicadas; runtime limita a 6000 caracteres. Há busca de confirmadas autorizadas e leitura de conteúdo extenso por partes. Não há embeddings nem cópias de cadastros de users/clientes.

Uma sugestão é uma memória ativa com confirmed_at/by nulos e NÃO entra no contexto. Pessoais são liberadas pelo dono; do escritório exigem admin/nav.train para publicação. Esquecer inativa; futuras recuperações a excluem. Mensagens antigas continuam preservadas. Editar compara o conteúdo conhecido para recusar sobrescrita concorrente.

## Leituras e escritas

folders_overview e memories_overview são views security_invoker, privadas ao backend. Listas retornam até 100; opções de pastas retornam 20 com busca. Mensagens carregam por demanda, até 20, preservando pares de turnos. API valida sessão e dono; não expõe nav diretamente a anon/authenticated/service_role, nem permite escolher owner pela requisição.

register_run, prepare_run, finish_run, fail_run, get_run_result e save_run_summary agrupam o ciclo de resposta. save_workspace sincroniza pasta/rascunho em uma única chamada transacional, com comparação do rascunho conhecido, idempotência e nenhuma atualização/audit quando nada mudou. Autoriza e registra autoria dentro da chamada, sem transação aberta enquanto a pessoa digita.

Excluir pasta bloqueia a pasta e suas conversas em ordem, recusa execução pendente e apaga fisicamente pasta, conversas e mensagens, inclusive as não carregadas e as já inativas vinculadas. Não mover para recentes. Pessoais são gerenciadas pelo dono; do escritório, por treinadores. Todos podem enviar sugestões compartilhadas. Ainda não há entrega de mensagens entre usuários; encaminhamentos continuam rascunhos não enviados.

Documentação de decisões, limites offline, testes e medições: [persistência e memória](../../../application/17-persistencia-e-memoria-nav.md). A estrutura inicial foi implantada em 01/12 e as funções agrupadas em 02/12; este documento descreve o estado atual, substituindo a limitação anterior de pastas apenas na sessão.


## Exclusão definitiva dos chats

nav.delete_conversations e nav.delete_folder são SECURITY DEFINER com search_path fixo, EXECUTE somente para next_backend e sem DELETE direto nas tabelas para o serviço. Recebem identidade validada, conferem dono/acesso e locks, bloqueiam pedidos pendentes e mantêm audit por mensagem/conversa/pasta excluída. A guarda de DELETE aceita o dono apenas em nav.folders/conversations/messages; memórias e outros schemas mantêm as regras administrativas. Repetir exclusão já concluída não recria registros. Rotas /delete são canônicas; /inactivate permanece alias para pontes instaladas e também faz exclusão física. Nenhuma purga retroativa é executada por essa mudança.


## Memórias pessoais e do escritório — desenho aprovado em 03/12/2026

Aplicado: uma única nav.memories, com scope personal/organization (default personal). Memórias existentes permanecem pessoais. owner_id identifica o autor/dono original; fonte da conversa é privada e nunca concede acesso ao chat. Conteúdo até 32000 caracteres; listagens trazem prévia, leitura completa sob demanda. Metadados/status/audit universais preservados.

Qualquer usuário com acesso à Nav cria/edita/confirma/esquece suas pessoais e sugere memórias do escritório. Somente admin ou nav.train (Treinar a Nav) publica/edita/esquece memórias do escritório publicadas e revisa sugestões de outros. Autor pode editar/retirar a própria sugestão ainda pendente. A permissão não abre memórias pessoais de outros. Publicação é confirmed_at/by; o confirmador de uma memória compartilhada pode ser diferente do autor. Propostas do modelo sempre ficam pendentes, inclusive se o solicitante for admin. Papel admin mantém acesso completo. nav.run é a permissão já validada para conversar com a Nav e passa a constar no catálogo para atribuição aos demais papéis.

Todos podem consultar conteúdo publicado do escritório, sem visualizar conversas de origem. Sugestões globais pendentes são visíveis ao autor e aos treinadores. Escritas de memória usam funções privadas do backend com autorização atual, locks e comparação de conteúdo; sem INSERT/UPDATE direto para next_backend após a publicação coordenada. Não há fine-tuning: são informações consultadas no contexto. Identificação de preferências recorrentes limita-se ao contexto disponível e pode gerar sugestões; não há mineração autônoma entre usuários nem publicação automática.

Detalhamento da revisão aplicada e da interface: [memórias pessoais e do escritório](../../../application/18-memorias-pessoais-e-do-escritorio.md).

## Anexos documentais — 03/12/2026

nav.register_document_run recebe IDs de versões e registra mensagem/vínculos atomicamente, validando dono e repetição do pedido. Mensagem do usuário pode ter texto vazio quando o registro vem desta função com anexos; sem anexos, register_run mantém texto obrigatório. prepare_run aceita até dez minutos para anexos e qualifica a posição do recorte de memórias, evitando ambiguidade SQL. Histórico traz metadados dos anexos numa consulta paginada. Anexos comuns pertencem ao chat: a exclusão apaga seu material transitório exclusivo. Acervo, memórias e ensinamentos independentes são preservados.


## Ensinamentos e skills

nav.trainings conserva fonte integral, entendimento e questões; nav.skills separa base comum e procedimentos. Metadados/status/audit universais; source_conversation_id SET NULL preserva conhecimento consolidado quando o chat é apagado. revise_training atualiza os mesmos registros de forma atômica, com comparação do conteúdo anterior. Apenas conteúdo publicado entra no catálogo global; fonte privada não é exposta. Publicar exige admin/nav.train. Não há fine-tuning ou publicação automática. [Contrato e fluxo](../../../application/20-ensinamentos-e-skills.md).
