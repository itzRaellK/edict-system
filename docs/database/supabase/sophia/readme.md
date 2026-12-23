# Conversas, pastas e memória da Sophia

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Estado de 03/12/2026: quatro tabelas, duas views privadas, quatorze funções, quatorze triggers e dez políticas conferidos no Supabase. Escopos de memória pessoal/escritório e publicação por treinador aplicados preservando os registros. Backend ativo: 20261203-nav-office-memory-78d298a88a2c. Scripts canônicos criam base vazia; não são migrations. Pré-requisitos: users, audit e papel técnico edict_backend.

## Colunas de negócio

Todas as tabelas têm id UUID, status active/inactive e created_at/by, updated_at/by, inactivated_at/by. Metadados seguem users.set_record_metadata; eventos imutáveis em audit.events não recebem conteúdo das mensagens ou memórias. Exceção autorizada em 03/12: o dono com acesso à Sophia exclui fisicamente seus chats/pastas e mensagens, com auditoria. Memórias continuam independentes e sua exclusão física permanece administrativa.

| Tabela | Colunas específicas |
| --- | --- |
| folders | owner_id FK users.users; name varchar(60). Nome único entre pastas ativas do dono, normalizado por lower/btrim. |
| conversations | owner_id; title varchar(120); folder_id opcional; summary text; summarized_through_turn integer. (active_request_id/active_request_until removidas em 07/12/2026.) |
| messages | conversation_id; request_id; turn_index; role user/assistant; content text até 12000; response jsonb na mensagem assistant; run_until (só na mensagem da pessoa: prazo da execução do pedido, nulo até começar); run_attempt (só na mensagem da pessoa, 22/12/2026: token da tentativa que abriu o pedido); run_started_at, model_started_at e retried_at (só na mensagem da pessoa, 23/12/2026: início da primeira tentativa, marca antes da primeira chamada ao modelo e a única nova tentativa concedida). Únicos por conversa/pedido/papel e conversa/turno/papel. |
| memories | owner_id; scope personal/organization; content text até 32000; source_conversation_id opcional; confirmed_at/by opcionais. Pessoal confirma pelo dono; escritório publica por admin/sophia.train. |

Pasta/conversa e memória/conversa de origem precisam do mesmo dono. Guardas verificam o vínculo quando muda, sem uma consulta adicional por mensagem comum. source_conversation_id é proveniência com ON DELETE SET NULL: excluir a conversa preserva a memória, removendo só essa referência.

## Memória e contexto

Histórico original persiste por conversa. Resumo incremental não apaga mensagens nem é memória global. A entrada do modelo conserva orçamento de oito turnos e 24 mil caracteres, mais fatos necessários e seleção de memórias confirmadas. Preparação carrega prévias de 280 caracteres de até dez pessoais e dez do escritório publicadas; runtime limita a 6000 caracteres. Há busca de confirmadas autorizadas e leitura de conteúdo extenso por partes. Não há embeddings nem cópias de cadastros de users/clientes.

Uma sugestão é uma memória ativa com confirmed_at/by nulos e NÃO entra no contexto. Pessoais são liberadas pelo dono; do escritório exigem admin/sophia.train para criação e gestão na revisão atual. Esquecer inativa; futuras recuperações a excluem. Mensagens antigas continuam preservadas. Editar compara o conteúdo conhecido para recusar sobrescrita concorrente.

## Leituras e escritas

folders_overview e memories_overview são views security_invoker, privadas ao backend. Listas retornam até 100; opções de pastas retornam 20 com busca. Mensagens carregam por demanda, até 20, preservando pares de turnos. API valida sessão e dono; não expõe sophia diretamente a anon/authenticated/service_role, nem permite escolher owner pela requisição.

register_run, prepare_run, finish_run, fail_run, get_run_result, cancel_run e save_run_summary agrupam o ciclo de resposta. Token da tentativa (22/12/2026): `prepare_run`, `finish_run`, `finish_knowledge_run` e `require_running` recebem `p_attempt` (padrão NULL). O mesmo token reabre um pedido que ele já abriu, sem novo `sophia.started`; outro token é recusado (`run_already_started`); só a tentativa dona conclui. Recuperação (23/12/2026, `docs/plans/idempotencia-dos-pedidos.md`, fase 3): `mark_model_started` grava a marca antes do modelo; `claim_retry` concede a única nova tentativa só sem resposta, sem marca e sem reenvio anterior (cancelado nunca volta), com evento `sophia.retried`; `sweep_expired_runs` varre os pedidos vencidos com `SKIP LOCKED`; `fail_run` aceita `p_attempt` para uma tentativa velha não gravar falha por cima da nova. `fail_run` registra a falha em `failures`, não em `audit`, desde 11/12/2026 (o arquivo de funções foi alinhado ao banco em 22/12/2026). Desde 07/12/2026 até três pedidos correm em paralelo por conversa ([pedidos em paralelo](../../../application/24-pedidos-em-paralelo.md)): pedido em andamento é a mensagem da pessoa sem resposta, com prazo em messages.run_until. claim_request_slot encerra os vencidos (prazo passado ou sem início há 10 min) e recusa o quarto pedido (conversation_busy). require_running exige pedido iniciado, no prazo e sem resposta antes de finish_run, finish_knowledge_run e documents.archive_chat_document. has_pending bloqueia exclusões. prepare_run devolve pendingRequests, os outros pedidos em andamento. fail_run aceita p_note opcional (até 300 caracteres) e, desde 11/12/2026, p_code: o código do erro vai para as notas do evento sophia.failed (vencido por prazo grava run_expired) com um aviso específico do backend, como o de provedor sem crédito (OpenAI, Anthropic ou ElevenLabs, em 09/12/2026); sem ele, grava o texto genérico de falha. cancel_run grava 'Pedido cancelado.' como resposta, e a execução para na próxima verificação. Verificado no Supabase em 07/12/2026 com teste transacional desfeito: três paralelos, recusa do quarto, início duplicado, conclusão fora de ordem, cancelamento, exclusão recusada e liberada. save_workspace cria a conversa e grava o vínculo de pasta em uma única chamada transacional, com idempotência e nenhuma atualização/audit quando nada mudou. Autoriza e registra autoria dentro da chamada. Rascunhos não são persistidos (coluna draft removida em 04/12/2026).

Excluir pasta bloqueia a pasta e suas conversas em ordem, recusa execução pendente e apaga fisicamente pasta, conversas e mensagens, inclusive as não carregadas e as já inativas vinculadas. Não mover para recentes. Pessoais são gerenciadas pelo dono; do escritório, por treinadores. Todos podem enviar sugestões compartilhadas. Ainda não há entrega de mensagens entre usuários; encaminhamentos continuam rascunhos não enviados.

Documentação de decisões, limites offline, testes e medições: [persistência e memória](../../../application/17-persistencia-e-memoria-sophia.md). A estrutura inicial foi implantada em 01/12 e as funções agrupadas em 02/12; este documento descreve o estado atual, substituindo a limitação anterior de pastas apenas na sessão.


## Exclusão definitiva dos chats

sophia.delete_conversations e sophia.delete_folder são SECURITY DEFINER com search_path fixo, EXECUTE somente para edict_backend e sem DELETE direto nas tabelas para o serviço. Recebem identidade validada, conferem dono/acesso e locks, bloqueiam pedidos pendentes e mantêm audit por mensagem/conversa/pasta excluída. A guarda de DELETE aceita o dono apenas em sophia.folders/conversations/messages; memórias e outros schemas mantêm as regras administrativas. Repetir exclusão já concluída não recria registros. Rotas /delete são canônicas; /inactivate permanece alias para pontes instaladas e também faz exclusão física. Nenhuma purga retroativa é executada por essa mudança.


## Memórias pessoais e do escritório — desenho aprovado em 03/12/2026

Aplicado: uma única sophia.memories, com scope personal/organization (default personal). Memórias existentes permanecem pessoais. owner_id identifica o autor/dono original; fonte da conversa é privada e nunca concede acesso ao chat. Conteúdo até 32000 caracteres; listagens trazem prévia, leitura completa sob demanda. Metadados/status/audit universais preservados.

Qualquer usuário com acesso à Sophia cria/edita/confirma/esquece suas pessoais e sugere memórias do escritório. Somente admin ou sophia.train (Treinar a Sophia) publica/edita/esquece memórias do escritório publicadas e revisa sugestões de outros. Autor pode editar/retirar a própria sugestão ainda pendente. A permissão não abre memórias pessoais de outros. Publicação é confirmed_at/by; o confirmador de uma memória compartilhada pode ser diferente do autor. Propostas do modelo sempre ficam pendentes, inclusive se o solicitante for admin. Papel admin mantém acesso completo. sophia.run é a permissão já validada para conversar com a Sophia e passa a constar no catálogo para atribuição aos demais papéis.

Todos podem consultar conteúdo publicado do escritório, sem visualizar conversas de origem. Propostas de conhecimento do escritório exigem a permissão de treinamento. Escritas de memória usam funções privadas do backend com autorização atual, locks e comparação de conteúdo; sem INSERT/UPDATE direto para edict_backend após a publicação coordenada. Não há fine-tuning: são informações consultadas no contexto. Identificação de preferências recorrentes limita-se ao contexto disponível e pode gerar sugestões; não há mineração autônoma entre usuários nem publicação automática.

Detalhamento da revisão aplicada e da interface: [memórias pessoais e do escritório](../../../application/18-memorias-pessoais-e-do-escritorio.md).

## Anexos documentais — 03/12/2026

sophia.register_document_run recebe IDs dos documentos e registra mensagem/vínculos atomicamente, validando dono e repetição do pedido. Mensagem do usuário pode ter texto vazio quando o registro vem desta função com anexos; sem anexos, register_run mantém texto obrigatório. prepare_run aceita até dez minutos para anexos e qualifica a posição do recorte de memórias, evitando ambiguidade SQL. Histórico traz metadados dos anexos numa consulta paginada. Anexos comuns pertencem ao chat: a exclusão apaga seu material transitório exclusivo. Acervo, memórias e ensinamentos independentes são preservados.


## Treinamentos

`sophia.trainings` conserva a fonte integral, o procedimento e as questões, com metadados, status e audit universais. `source_conversation_id` usa SET NULL e preserva o treinamento quando o chat é apagado. Apenas conteúdo publicado entra no catálogo; a fonte privada não é exposta. Não há fine-tuning ou publicação automática. [Memórias e treinamentos](../../../application/20-memorias-e-treinamentos.md).

Em 20/12/2026, por decisão do usuário, a tabela `sophia.skills`, a view `skills_overview` e as funções `save_training`, `edit_skill`, `publish_training`, `revise_training`, `create_knowledge`, `edit_knowledge` e `remove_knowledge` foram removidas do Supabase. `create_training`, `edit_training` e `remove_training` assumiram as escritas de treinamentos. Os eventos antigos de skills permanecem em `audit`. Contagens de objetos e menções anteriores neste documento são históricas.


## Confirmação de conhecimento pelo chat

A mudança usa o `response` JSON que já existe em `sophia.messages`. O evento privado do servidor guarda a proposta exibida, com tipo, ação, destino e conteúdo exatos. Uma confirmação ou descarte encerra a proposta. Uma nova proposta substitui a anterior. O histórico do dono mantém o texto da revisão. A carga privada da proposta anterior é descartada quando confirmada, descartada ou substituída. Nenhuma tabela nova é necessária.

O mesmo fluxo prepara e mostra o conteúdo ao usuário, pede uma confirmação e aplica o destino apresentado. Uma memória pessoal confirmada vale para o dono. Uma memória do escritório ou um treinamento confirmado entra no catálogo do escritório na mesma transação. Colaboradores comuns podem criar e editar as próprias memórias pessoais. O conteúdo do escritório fica disponível para consulta quando confirmado. Uma revisão mantém o conteúdo vigente até a confirmação e compara a versão antes de efetivar. Registros privados antigos permanecem disponíveis no alcance original.

`sophia.finish_knowledge_run` vincula a confirmação à proposta mais recente e ao turno autenticado. Aplica a mudança e conclui o turno na mesma transação, utilizando as funções de domínio existentes. A Sophia interpreta “pode” e equivalentes no contexto do diálogo. O modelo recebe a referência da proposta apresentada em turno anterior. O registro de execução é privado e não sai pela API. O delete da conversa elimina as propostas; conhecimento já confirmado continua sujeito às regras do registro de destino.

O script check-knowledge-confirmation.mjs confere a proposta, a confirmação, os conflitos concorrentes e as permissões no Supabase com dados sintéticos, papel edict_backend e rollback completo.


## Gestão de treinamentos

A área de Memórias tem as abas Pessoais, Escritório e Treinamentos, para qualquer usuário ativo.

A edição direta preenche nome e conteúdo atuais. `sophia.edit_training` bloqueia a linha, compara `updated_at` com a versão aberta e altera só os campos enviados, preservando fonte, perguntas e disponibilidade. Criação e exclusão lógica usam `sophia.create_training` e `sophia.remove_training`. O catálogo usa a view privada `sophia.trainings_overview`.

Na exclusão lógica, `sophia.log_movement()` grava `inactivated` quando a linha passa para `inactive`. A transição inversa grava `reactivated`. O mesmo gatilho classifica as mudanças de estado nas demais tabelas da Sophia que o utilizam.


## Instruções e arquivos de referência — em desenho (22/12/2026)

Proposta aprovada na conversa com o usuário. **Aplicado em 22/12/2026** para treinamentos e instruções (memórias não têm anexos nem ficha, decisão do usuário no mesmo dia): `sophia.instructions`, `documents.knowledge_documents` (exatamente um entre `training_id` e `instruction_id`), as colunas `context` e `context_hash` em `sophia.trainings`, o limite de 32.000 em `trainings.understanding`, a saída de `title`, `questions` e `source_content` de `sophia.trainings` (com `create_training(p_auth,p_actor,p_id,p_content,p_documents uuid[],p_conversation)` ligando os anexos guardados como arquivos e `edit_training` só com o procedimento) e as funções do executor (abaixo). Instruções: escrita direta pelo backend na sessão de quem pede (RLS para `edict_backend` com `users.current_actor_id()`, grants por coluna `INSERT(id,notes)`/`UPDATE(notes,status)`, metadados e audit por trigger); excluir inativa. Os agentes leem as instruções por `find_instruction`/`read_instruction` (22/12/2026) e as peças registram as usadas em `pleadings.generation_instructions`.

- **Escrita dos arquivos** só pelo backend: `documents.save_knowledge_upload` (grava o arquivo já enviado ao Backblaze e liga ao treinamento; com `p_replaces`, troca um arquivo pelo novo na mesma transação; recusa o 11º com `knowledge_files_limit`) e `documents.remove_knowledge_document`. Qualquer usuário ativo pode alterar. Arquivos aceitos: PDF e DOCX, até 10 MB.
- **Ficha**: `documents.knowledge_hash` calcula o hash do conjunto (texto + `sha256` dos arquivos ativos). `sophia.save_knowledge_context` grava a ficha pelo worker, só se o hash ainda for o mesmo. Gravar a ficha não altera `updated_at`/`updated_by` (o `set_metadata` do treinamento olha só as colunas de conteúdo), para não invalidar a revisão de quem está editando.
- **Limpeza**: um arquivo sem vínculo ativo com treinamento ativo entra na limpeza existente (`claim_knowledge_cleanup`), que apaga o original e o texto extraído do Backblaze. Ver [memórias e treinamentos](../../../application/20-memorias-e-treinamentos.md#revisão-de-22122026-quatro-tipos-com-arquivos-de-referência).

**`sophia.instructions`**: instruções para os agentes, sem ligação a um agente.

| Coluna | Regra |
| --- | --- |
| `id` | uuid |
| `notes` | Texto livre, até 32.000 caracteres. Pode ficar vazio quando a instrução é só arquivos. |
| `context` | Ficha do registro, em texto puro, até 2.000 caracteres: junta `notes` com o que os arquivos trazem |
| `context_hash` | Hash do conjunto (`notes` + `sha256` dos arquivos ativos), para refazer a ficha só quando algo mudar |
| Universais | `status`, `created_*`, `updated_*`, `inactivated_*`, audit por trigger |

**Arquivos**: reaproveitam `documents.documents` com `area='ai'` e o `scope` do registro (`personal` na memória pessoal, `organization` nos demais). O original fica no Backblaze (`original_key`), com até 10 MB por arquivo, e o texto extraído também (`extracted_key`). Não há tabela nova de arquivos.

**Limites:** até 10 arquivos ativos por treinamento ou instrução. O texto vai até 32.000 caracteres em todos os tipos: `memories.content`, `trainings.understanding` (hoje sem limite) e `instructions.notes`.

**`documents.knowledge_documents`**: vínculo do arquivo com o treinamento (e com a instrução, quando vier), além das colunas universais. Memórias não têm anexos. A ficha não fica no vínculo: é uma por registro. `sophia.trainings` ganha as mesmas colunas `context` e `context_hash` de `sophia.instructions`. Remover o vínculo deixa o arquivo sem uso, e a limpeza existente apaga o original do Backblaze.

**Sem JSON (decisão do usuário em 22/12/2026, aplicada):** o original e o texto extraído ficam no Backblaze, e no banco fica só a ficha, em texto puro. `sophia.trainings.source_content`, `sophia.trainings.questions` (jsonb) e `sophia.trainings.title` saíram; uma dúvida pode ficar no próprio texto. Com a saída de `source_content`, e a fonte de um treinamento criado pelo chat entra pelo mesmo vínculo, como qualquer arquivo. Os três treinamentos existentes estão inativos.


## Base de conhecimento independente

Memória guarda fatos, regras ou preferências. Treinamento guarda o procedimento em `understanding` e tem publicação própria.

Fontes de arquivo vêm da extração já autorizada e são conservadas em `source_content` de treinamentos. IDs dos documentos permitem identificar o uso efetivo. Uma exclusão lógica tira o uso do catálogo. Se um documento arquivado usada como fonte de conhecimento ficar sem registro de conhecimento ativo e sem mensagem ativa, fica indisponível e a fila limpa os objetos do Backblaze. A conclusão da limpeza fica em `documents.documents.storage_purged_at`. Falhas de rede deixam a limpeza pendente. Arquivos de acervo sem relação com a base de conhecimento ficam fora dessa regra.

## Pedidos de peça — 22/12/2026

`sophia.pleading_requests` liga cada execução de peça pedida pela Sophia (`pleadings.generations`) à conversa e ao pedido de origem, para acompanhar e avisar quando ficar pronta. `notified_at` marca quando o aviso foi gravado na conversa. Excluir a conversa apaga a ligação (`ON DELETE CASCADE`), e a execução continua. A tabela depende de `pleadings`: os seus comandos, nos arquivos deste schema, rodam depois de instalar `pleadings`. Colunas universais e audit por `sophia.log_movement`.
