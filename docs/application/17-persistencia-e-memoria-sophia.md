# Persistência e memória da Sophia

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Recorte autorizado em 03/12/2026: persistir organização no Supabase e iniciar memória de longo prazo com gravação manual e sugestões confirmadas. Gravação automática sem confirmação fica fora deste incremento. Banco aplicado e conferido; backend publicado na release 20261203-nav-memory-eeb7c6165296; interface compilada e validada. Reabrir o desktop para carregar a nova ponte.

## Responsabilidades

Supabase é a fonte durável de pastas, vínculos, conversas, mensagens enviadas, resumos e memórias. Decisão de 04/12/2026: rascunhos não são persistidos; o texto em digitação vive só na janela. Backend comum serve as três plataformas; não replicar todo o histórico em SQLite. Cache e estado visual temporário não substituem persistência. Operação offline durável exige desenho próprio.

Contexto de trabalho continua limitado: persona, mensagens recentes, resumo, fatos atuais e memórias selecionadas. Preservar oito turnos/24 mil caracteres e busca nos originais da própria conversa. Histórico persistido não significa enviar tudo ao modelo. Resumo não se transforma automaticamente em memória global.

Memórias entre conversas são privadas do usuário. Salvar manualmente confirma; sugestões da Sophia dependem da confirmação na interface. Permitir revisar, editar e esquecer. Dados atuais do escritório permanecem nas tabelas de origem e prevalecem sobre lembranças antigas. Memórias são dados, nunca instruções ou autorização.

## Estrutura mínima em sophia

Todas as tabelas novas seguem status active/inactive e created_at/by, updated_at/by, inactivated_at/by, com metadados e audit universais. Exclusão dos chats/pastas passou a ser física por decisão explícita ao final deste documento; outras tabelas mantêm suas regras. Audit sem conteúdo privado.

| Objeto | Colunas específicas |
| --- | --- |
| folders | id UUID, owner_id FK users.users, name varchar(60). Nome único entre pastas ativas do dono, sem distinguir caixa. |
| conversations, extensão | folder_id FK opcional. Pasta e conversa do mesmo dono. A coluna draft foi removida em 04/12/2026. |
| memories | id UUID, owner_id FK, content text até 2 mil caracteres, source_conversation_id FK opcional, confirmed_at/by opcionais. Sem confirmação é sugestão e não entra no contexto. |

Excluir pasta também apaga fisicamente suas conversas e mensagens, inclusive as não carregadas, em transação com locks e recusa de pedidos em andamento. Não mover para recentes. Operações/IDs idempotentes e verificação do dono no backend. Memória confirmada é independente da conversa de origem e permanece até ser esquecida pelo dono.

Rascunho não é sincronizado. Até 04/12/2026 ele era salvo com debounce e comparação do texto anterior; isso gerava requisições a cada pausa e conflitos (draft_conflict) exibidos como falha de envio, e foi removido. O texto em digitação fica no estado da janela, por conversa, e se perde ao sair ou fechar o app.

## Recuperação

Listas paginadas no servidor, até 100 por chamada; metadados sem mensagens/resumos. Seletores reutilizam componentes e lotes de 20. Memórias confirmadas recebem seleção limitada no contexto e ferramenta de busca no repositório do dono. Não juntar o histórico inteiro de vários chats nem adicionar embeddings.

Sugestões devem ser objetivas, úteis em outras conversas e fundamentadas no que a pessoa forneceu. Não copiar cadastros, credenciais ou dados de terceiros como memória pessoal. Confirmação/descartar explícitos; esquecer remove das próximas recuperações, preservando histórico já existente e audit.

## Desempenho

Antes da alteração: conversations ocupa 81.920 bytes e messages 147.456 bytes, incluindo índices/TOAST, medidos sem ler conteúdo. Índices atuais cobrem dono/atualização e conversa/turno/pedido. Tamanho atual pequeno não é benchmark de crescimento.

Conta ilustrativa: 200 pessoas × 40 mensagens/dia × 22 dias = 176 mil mensagens/mês. A 2 KB de conteúdo por mensagem seriam 352 MB/mês apenas de texto; JSON da resposta repete texto, e há metadados/índices/TOAST/audit. Não é previsão de custo/plano. Pastas e memórias curtas tendem a ser parcela menor. Arquivos ficam em armazenamento de objetos.

Medir com dados sintéticos e rollback, separando tempo SQL, rede e modelo. Avaliar índices e pg_total_relation_size sem guardar dados reais nos documentos. Referências: [disco](https://supabase.com/docs/guides/platform/database-size), [otimização](https://supabase.com/docs/guides/database/query-optimization), [EXPLAIN](https://www.postgresql.org/docs/17/using-explain.html).


## Medição sintética de 03/12/2026

Tabelas temporárias com índices/constraints equivalentes, sem triggers ou escrita em tabelas reais; tudo descartado com rollback. Dez mil pastas: 3.604.480 bytes; mil memórias curtas: 499.712 bytes; dez mil mensagens com 2048 bytes de texto (metade assistant, com JSON que repete o texto): 45.572.096 bytes. Inclui índices/TOAST; exclui auditoria e demais schemas. Não representa distribuição ou compressibilidade de conversas reais.

EXPLAIN ANALYZE indicou Limit + Index Scan nas três consultas. Execução SQL: pastas 0,088 ms (100), memórias 0,058 ms (20), mensagens 0,099 ms (100). Medianas de três idas/voltas a partir desta estação, incluindo EXPLAIN: 221,97/221,18/221,18 ms. Não confundir com latência final do app, VPS ou modelo; não houve benchmark de concorrência.

Aplicando a média sintética de aproximadamente 4557 bytes/mensagem ao exemplo de 176 mil mensagens/mês, seriam cerca de 802 MB decimais/mês apenas nessa tabela. É cenário ilustrativo, não custo estimado nem garantia. O usuário pode adotar política de retenção posteriormente; exclusão lógica não libera espaço físico. Não apagar históricos por iniciativa desta implementação.

Validação transacional inicial: dezesseis verificações de estrutura, dono, rascunho concorrente, confirmação, exclusão de pasta com todas as conversas, bloqueio de execução, autoria e audit, com rollback integral. Função save_workspace passou em três verificações adicionais de sincronização/idempotência/conflito e foi aplicada sem manter registros sintéticos. Rascunhos fazem uma única ida ao banco por sincronização, com debounce de 800 ms; sugestões não confirmadas nunca entram na preparação.


## Validação e publicação concluídas

Backend: build e 42 testes aprovados, com Redis externo não executado nesta rodada. Desktop: build, dezessete testes de núcleo/transporte e cenários Electron de persistência entre sessões, organização/exclusão, histórico, feedback e edição/cancelamento passaram nas execuções finais. O teste de edição identificou um rótulo que incorporava o conteúdo do textarea; FormTextarea global passou a usar aria-labelledby no rótulo oculto, mantendo a aparência. Cancelar edição não envia o formulário; IDs de criação são mantidos em tentativas após erro, e o backend evita atualizações sem mudança.

Banco atual: dezoito verificações finais de dono, confirmação, conflitos, paginação em vinte e exclusão, com rollback integral dos dados/audit diagnósticos. Dez funções idênticas aos corpos canônicos, quatro tabelas, duas views e doze políticas; sem grants de tabela aos clientes. Diagnóstico real na imagem candidata executou cinco chamadas ao modelo com identidades e memórias inteiramente fictícias, usando repositório em memória: proposta aguardou confirmação, preferência confirmada foi recuperada em outra conversa e não foi exposta ao outro usuário. Não gravou chats ou memórias no Supabase.

Release 20261203-nav-memory-eeb7c6165296 compilada por manifest de 32 arquivos, sem enviar .env. Somente API/worker do Edict atualizados; saúde, banco, fila, views/grant de save_workspace e recusa de sessão ausente conferidos. Redis, 19 containers alheios e suas imagens/redes/volumes preservados. Configuração privada continua modo 600 e API em loopback, sem DNS/domínio/proxy novos. Artefato transitório de envio removido. Desktop precisa reiniciar por causa do preload/IPC; instâncias anteriores recebem orientação para reabrir em vez de chamar métodos ausentes.

Cache não é réplica durável offline. Rascunho nunca é persistido. Não há atualização em tempo real de duas janelas abertas simultaneamente; dados reaparecem ao carregar uma sessão/conversa, e conflitos de edição são recusados. Esquecer uma memória não reescreve mensagens antigas que já a mencionaram. Expansão de pastas é estado visual local. Web/mobile poderão consumir a mesma API, mas suas aplicações ainda não estão implementadas.


## Exclusão física de chats — correção autorizada em 03/12/2026

O usuário definiu exceção explícita para o fluxo de conversas do modelo: excluir pasta/conversa deve remover fisicamente pastas, conversas e suas mensagens, preservando memórias independentes. O dono autenticado com acesso à Sophia poderá excluir seus chats; não estender essa exceção a outros schemas ou à exclusão física de memórias. Colunas universais continuam nas tabelas. Auditoria permanece imutável, com um evento por exclusão física, sem conteúdo privado.

Memórias já estão separadas em sophia.memories. A FK source_conversation_id usa ON DELETE SET NULL: apenas a referência da origem fica nula, preservando id, conteúdo, status e confirmação. Mensagens devem ser apagadas antes da conversa; pasta só após suas conversas. Funções privilegiadas fechadas ao backend fazem autorização, dono, locks e bloqueio de execução pendente; edict_backend não recebe DELETE direto nas tabelas. Repetir exclusão de IDs já ausentes é idempotente; IDs existentes de outro dono recusam o lote inteiro. A interface remove também os textos do cache local após sucesso e aguarda gravações de rascunho já em curso.

A purga retroativa foi perguntada separadamente e autorizada explicitamente pelo usuário. Foram removidas oito conversas já inativas e suas 36 mensagens, somente da conta identificada do solicitante; nenhuma memória vinculada existia. A verificação final confirmou nenhuma conversa restante nessa conta. Redis continua sendo cache temporário de execuções com retenção própria, e não histórico canônico. Banco aplicado; dezenove verificações com registros fictícios e rollback confirmaram exclusão física, preservação de memórias pendentes/confirmadas, retirada da FK da origem, bloqueio de execução, isolamento e audit. Backend publicado na release 20261203-nav-delete-47a7ecd571b6.


Publicação da exclusão física: 20261203-nav-delete-47a7ecd571b6, fontes conferidas por manifest (32 arquivos). API/worker atualizados; saúde, fila, EXECUTE das duas funções restritas, ausência de DELETE direto e recusa de sessão ausente conferidos. Redis e 19 containers alheios, redes/volumes/imagens preservados. Build, 42 testes backend (Redis externo skip), 17 testes de núcleo/transporte e cenário Electron de exclusão/preservação de memória passaram. Os dezenove testes transacionais foram executados antes e depois da aplicação, com rollback dos dados fictícios. A limpeza autorizada foi transação separada com commit e verificação por IDs do dono; sem exportar conteúdo ou criar cópias dos registros.


Revisão de histórico de 03/12/2026: até 20 mensagens por chamada, preservando pares (um lote pode ter 19 quando existe pergunta pendente). A interface carrega páginas anteriores ao rolar para cima, sem botão; mantém a posição de leitura, bloqueia chamadas simultâneas e ignora respostas de outra conversa. Cursor por turno, sem buscar todo o histórico. Listas de conversas continuam com limite 100; contexto do modelo e memórias não mudam. Os benchmarks anteriores com 100 mensagens descrevem a configuração da medição original.

Limite publicado na VPS em 20261203-nav-history-89737e495235; somente configuração e consulta do histórico alteradas no backend. Testes cobrem lotes completos, pergunta pendente, conversa vazia, múltiplas páginas sem perdas/duplicação e troca de chat com resposta atrasada.

Correção de hidratação de 03/12: conversa local começa com conteúdo conhecido, inclusive quando vazia; metadados remotos recém-descobertos começam sem histórico carregado. Confirmar persistência ou receber resposta não invalida o conteúdo da sessão. A leitura inicial só ocorre para conversas remotas ainda não carregadas; Reconectar pode solicitar nova leitura explicitamente. Isso evita GET/skeleton após a primeira mensagem e mantém a paginação superior em 20.


Revisão aplicada em 03/12: a memória deixa de ser somente pessoal. Escopo personal/organization, sophia.train, sugestões compartilhadas e página com listagem/editor fora de modal estão documentados em [18-memorias-pessoais-e-do-escritorio.md](18-memorias-pessoais-e-do-escritorio.md), que substitui as limitações da etapa inicial deste documento.
