# Backend do Edict

Processamento para desktop, web e mobile: Sophia, integrações, documentos para APIs externas, workers e crons. Cadastros comuns continuam nos componentes atuais e no Supabase. O projeto Docker chama-se **edict-backend**.

## Execução local

Na pasta edict-backend, com Docker iniciado:

```powershell
docker compose up -d --build
docker compose ps
```

API: 127.0.0.1:3100. Worker separado na mesma imagem. Redis privado, sem porta publicada. O Compose lê edict-backend/.env.local (papel edict_backend; a raiz guarda a conexão administrativa, só para DDL), que contém somente SUPABASE_URL, SUPABASE_DATABASE_CONNECTION_STRING e SUPABASE_PUBLISHABLE_KEY. Valores fora do Git, imagem e clientes.

Em Node local, o carregador lê o .env.local da raiz e depois o do backend; credenciais do processo prevalecem. SUPABASE_URL normaliza /rest/v1/. SUPABASE_DATABASE_URL é apenas alias legado de leitura. Modelos, host/porta, concorrência e limites ficam em src/settings.ts; alterar exige rebuild/reinício. NODE_ENV=production é definido pela imagem.

Para Node fora do Docker, fornecer Redis no endereço local de settings e executar npm run build, npm start e npm run worker. dev/dev:worker observam dist; fontes TypeScript precisam ser recompiladas.

O desktop usa shared/backend.ts, reexportado por electron/backend-config.cts: 127.0.0.1:3100, a API deste Compose. npm run dev/npm start do desktop sobem o Compose quando a API não responde e acompanham /health/live em paralelo à abertura da janela. Chamadas da Sophia aguardam a disponibilidade no processo principal. Tokens ficam no processo principal. Reinicie a instância após mudanças em main/preload.

## Sophia e conversas

Sophia tem tom caloroso, próximo, energético, natural e objetivo, com humor adequado. Responde diretamente a conversas cotidianas; dados e ações dependem de especialistas autorizados.

LangGraph: memória → coordenação → especialistas → coordenação. Hoje há o subagente organization e ferramentas conversation_history, personal_memory e memory_suggestion. AgentFlow/Specialist são os contratos de expansão. O fluxo documental lê anexos e prepara entendimento antes da coordenação; document_search/document_read consultam fontes autorizadas. Não há executor jurídico automático.

Responses API usa store:false e Structured Outputs/Zod, com validação adicional de regras/referências. Modelos sem trava: cada fluxo pede um nível (`fast`/`balanced`/`strong`) em `FLOW_MODELS`, e `MODEL_PROVIDER` escolhe o provedor (OpenAI GPT-5.6 ou Anthropic Claude 5.5, em `PROVIDER_MODELS`); `ModelRouter` entrega cada chamada ao provedor, sem fallback automático. Anthropic usa o SDK oficial com a chave EDICT-SYSTEM no Vault. A chave OpenAI é localizada por OPENAI_KEY em integrations.secrets e lida no Vault por PostgreSQL com TLS/CA verificados. Deve haver exatamente uma secret ativa, com conjunto ativo quando associado. Não há UUID OpenAI no ambiente, cache de credenciais ou endpoint que devolva valores.

O schema sophia possui conversations e messages, implantados no Supabase. O backend carrega o histórico canônico do dono. Cada chat começa sem contexto dos demais. Não há ACL configurável por registro nem histórico escolhido pelo cliente.

Originais permanecem no banco. O modelo recebe resumo incremental e até oito turnos recentes dentro de 24 mil caracteres, conforme settings. Resumo pode perder detalhes; o especialista de histórico consulta os originais da própria conversa. Há memória pessoal confirmada entre conversas, separada do resumo; sugestões não entram no contexto antes da confirmação.

Um chat admite uma resposta pendente. requestId é idempotente: repetição recupera resultado; conteúdo diferente gera conflito. O resultado permanece no PostgreSQL depois da expiração do job. Há lease de execução e tratamento de job perdido/falho; não há retomada de chamada paga interrompida ou checkpointer durável LangGraph.

Conversas/mensagens persistem entre sessões. Pastas, vínculos e rascunhos persistem no Supabase; cache da interface é transitório. Excluir conversa faz inativação. Encaminhamentos são **rascunhos não enviados**; entrega e notificação ainda não existem.

[Persona e contexto](../docs/application/13-sophia-persona-e-contexto.md), [estrutura SQL](../docs/database/supabase/sophia/readme.md).

## HTTP v1

Todas as rotas, exceto health/live, exigem sessão validada no Auth e acesso atual. Admin pode usar; outros papéis precisam de sophia.run, ainda não cadastrada/atribuída automaticamente.

| Método/rota | Uso |
| --- | --- |
| GET /health/live | Saúde pública |
| GET /health/ready | Banco/fila autenticados |
| POST /v1/sophia/runs | Registra mensagem, enfileira e retorna 202 |
| GET /v1/sophia/runs/:requestId?conversationId=UUID | Resultado da própria conversa |
| GET /v1/sophia/conversations?after=cursor | Até 100 conversas, nextCursor |
| GET /v1/sophia/conversations/:id?beforeTurn=N | Até 20 mensagens sem cortar pares, beforeTurn |
| POST /v1/sophia/conversations/:id/inactivate | Inativação; bloqueia chat ocupado |
| POST /v1/documents?documentId=UUID&versionId=UUID | Original privado até 10 MB no Backblaze |
| GET /v1/documents/:id/original | Download autenticado do original da versão |

Entrada: {requestId: UUID, conversationId: UUID, message: texto até 12 mil caracteres}. Campos extras são recusados.

Saída: requestId, status waiting/active/completed/failed e result quando disponível. result.reply contém version, conversationId, requestId, kind, text, sources e handoff. kind é reply/clarify/unavailable/handoff_draft/error; delegate é interno ao grafo.

Desktop usa espera HTTP por evento de conclusão de até oito segundos e renova a consulta enquanto pendente, inclusive ao alternar chats. Sem streaming. Retry de rede mantém o ID, recuperando uma resposta já gravada. Após falha concluída, uma nova geração precisa de nova mensagem.

Uploads são infraestrutura temporária independente, removida pelo cron após 24h. Não há anexo no contrato da Sophia, OCR local, drive ou navegador no backend.

## Docker

Compose publica somente loopback. Desde 04/12/2026 o backend roda apenas no Docker local; a VPS foi desativada. HTTPS e acesso público pelos demais clientes ficam separados. O papel técnico edict_backend (privilégios limitados de autorização/Vault/sophia e INSERT de audit) continua sendo o recomendado para a conexão. [Ambiente e evidências](../docs/application/14-ambiente-backend-local.md).

Redis usa AOF everysec, snapshot horário quando há alterações, volume redis-data, noeviction e 256 MB para dados; falha abrupta pode perder o último segundo. Backups/monitoramento são necessários à operação.

Limites iniciais: quatro execuções globais, até 500 pendentes como controle aproximado. API 1 GB/1 CPU, worker 2 GB/2 CPUs e Redis 1 GB/0,5 CPU são limites, não consumo medido ou capacidade comprovada para 200 pessoas. Rate limiting é por usuário nesta API; múltiplas réplicas exigem controle distribuído.

attempts=1, maxStalledCount=0 e retries OpenAI desativados. Falha não prova ausência de cobrança. Não há reconciliação de efeitos externos.

Movimentações em sophia geram audit na transação, sem texto de mensagens. Eventos de execução registram início/conclusão/falha; conclusão registra tokens totais e por chamada/modelo. Não há preços monetários calculados ou garantia de uso contabilizado após falha externa.

## Validação

npm test verifica contratos, autorização, Vault, isolamento, fontes, especialistas, encaminhamento e memória. O teste Redis exige TEST_REDIS_URL apenas no ambiente de testes; usa filas únicas e as limpa. Sem Redis é marcado skip.

npm run check:vault verifica somente leitura. npm run check:sophia **faz três chamadas reais**, verifica isolamento/histórico/autoria/auditoria e reverte todas as escritas diagnósticas. Requer admin ativo e schema sophia. Não imprime chaves ou IDs pessoais.

Em 01/12/2026, o diagnóstico confirmou respostas reais Terra via Vault, contexto lembrado apenas no chat original, persistência, idempotência, dono, metadados, soft delete e audit. A compactação também foi validada com uma chamada real Luna, preservando os turnos recentes. O mesmo diagnóstico também passou dentro do worker da VPS com a credencial restrita e eventos de execução reais, mantendo todas as escritas em rollback. Isso não comprova acesso ao Sol ou capacidade para 200 usuários. Testes Electron usam transporte simulado e são distintos dessa checagem real.

Fontes: [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [LangGraph](https://docs.langchain.com/oss/javascript/langgraph/graph-api), [BullMQ](https://docs.bullmq.io/guide/going-to-production), [Vault](https://supabase.com/docs/guides/database/vault).


## Banco agrupado e contexto organizacional - 02/12/2026

users.resolve_sophia_actor/get_organizational_context sao funcoes exclusivas do executor. O contexto inclui somente identidade profissional, cargo, setor, unidade, flags, lideres do mesmo setor/unidade e gestores da mesma unidade. Ausencias e multiplas liderancas sao explicitas. Informacoes de RH e credenciais nao entram no contexto do modelo. Nao ha tabelas de conhecimento duplicadas ou embeddings.

sophia.register_run/prepare_run/finish_run/fail_run/get_run_result/save_run_summary agrupam as operacoes antes distribuidas em varios comandos de rede. Autorizacao atual, dono, bloqueios, lease e auditoria permanecem no banco. prepare devolve perfil, contexto da conversa e contexto organizacional em uma chamada; finish revalida e grava resposta/audit atomicamente. Falha tecnica pode encerrar um pedido revogado, apenas mediante correspondencia Auth/perfil e dono; nunca devolve conteudo. Chamadas ao modelo acontecem fora de transacoes.

O subagente nao e uma RPC nem uma persona de atendimento: recebe um objetivo, seleciona ferramentas, consulta evidencias e conclui para a Sophia. Ferramentas podem ter contrato de entrada tipado e até três rodadas de consulta/raciocínio no especialista organizacional; a última decisão conclui sem novas consultas. Consultas idênticas compartilham resultado somente no turno atual. Fontes sao obrigatorias apos uma consulta, inclusive para ausencia de liderancas. Tokens das chamadas do subagente integram uso/auditoria da execucao.

Validacao final em 02/12/2026: funcoes aplicadas, backend e3851cc25a33 implantado na VPS, respostas organizacionais Terra e execucao real Sol confirmadas. Diagnosticos foram revertidos. Fluxo interno curto passou de 31 para cinco viagens ao banco e de 7,74 s para 2,19 s medios (tres amostras novas, sem incluir autenticacao HTTP/transporte/pintura; tamanhos de saida variaram). Conferencias detalhadas em docs/application/14-ambiente-backend-local.md.

## Pesquisa organizacional

`organization-directory.ts` valida os contratos, resolve nomes/referências e aplica escopos; `agents/organization.ts` coordena essas ferramentas no LangGraph. `OrganizationDirectory` é injetado no worker. Ferramentas: get_my_organization e query_organization. Nenhuma role/permissão, CPF, contato ou finança é entregue como conhecimento ao modelo. Não há embeddings nem cópia de cadastros.

Ver [contrato e exemplos](../docs/application/15-pesquisa-organizacional-sophia.md). `node scripts/check-directory.mjs --proposed` verifica SQLs propostos e consultas no banco com rollback integral. A opção `--live-synthetic` acrescenta chamadas reais ao provedor, com leitor bloqueado fora dos IDs/nomes sintéticos criados na transação; nenhum dado cadastral real é enviado nesse diagnóstico. Não imprime textos, chaves ou identificadores pessoais.

Estado da pesquisa organizacional de 02/12/2026: aplicada no Supabase e publicada com aprovação explícita na release 20261202-organization-48c287c4ea43. Banco, fila, contrato profissional e preservação dos recursos alheios conferidos.

## Exclusão de conversas de um grupo — publicada

POST /v1/sophia/conversations/inactivate recebe somente conversationIds (1–1000 UUIDs únicos), autentica pelo mesmo fluxo da Sophia e chama Conversations.inactivateMany. Locks ordenados, conferência de dono/pedido em andamento e revalidação de acesso antecedem um único UPDATE transacional. Audit/metadados são os existentes; sem DDL ou hard delete. Lote já inativado pode ser reenviado sem novos eventos de alteração. Inativação individual reutiliza a mesma implementação.

As pastas são locais à sessão: a API não recebe um folderId nem autoriza por esse identificador; somente IDs de conversas do dono autenticado. A exclusão visual do grupo só ocorre após sucesso do lote. Diagnóstico sem modelo: node scripts/check-sophia-deletion.mjs, com fixtures e privilégios temporários totalmente revertidos. Imagem ativa: 20261202-nav-updates-5eb8b703999e; publicada com aprovação explícita após envio do checkpoint à main. Reabrir o desktop para usar o contrato atualizado da ponte.


## Tom da Sophia — revisão publicada em 03/12/2026

Persona acompanha cumprimentos como uma conversa contínua: primeiro nome na abertura, sem repetir vocativo/oferta de ajuda a cada oi. Calor, energia e humor aparecem pelo contexto, sem roteiro fixo ou emoji obrigatório. Não altera autorização, dados profissionais, resposta estruturada ou histórico. Imagem ativa: 20261203-nav-persona-36ef89845dd9, autorizada e publicada somente em API/worker. Banco/fila/saúde/autenticação e preservação dos recursos alheios conferidos. Build e 40 testes aprovados (Redis externo skip), além de checagem real com identidade fictícia sem persistir chats.


## Persistência e memória — 03/12/2026

workspace.ts concentra pastas, opções de pasta em 20, listas em 100, movimentos de conversa, rascunhos e memórias do dono autenticado. Leituras de pastas/memórias usam views privadas; escritas revalidam acesso/autoria e usam os triggers universais. save_workspace concentra sincronização com comparação do rascunho em uma única chamada. Exclusão de pasta inativa todos os chats do dono na pasta em transação, com locks e recusa de pedidos pendentes.

GET/POST /v1/sophia/folders; POST /folders/:id/inactivate; POST /conversations/:id/workspace; GET/POST /memories; POST /memories/:id/state (confirm/forget), sob /v1/sophia. Contratos fechados recusam owner/approval escolhidos pelo cliente. Save manual confirma; proposta do modelo fica pendente. prepare_run entrega memórias recentes confirmadas; runtime limita a 6000 caracteres e disponibiliza busca adicional. Nenhuma memória de outro dono nem sugestão pendente entra no contexto.

[Modelagem/medições](../docs/application/17-persistencia-e-memoria-sophia.md), [SQLs atuais](../docs/database/supabase/sophia/readme.md). Publicada na release 20261203-nav-memory-eeb7c6165296; saúde, fila, banco e preservação dos recursos alheios conferidos.


Exclusão física corrigida e publicada em 20261203-nav-delete-47a7ecd571b6: rotas /delete são canônicas; /inactivate permanece alias de compatibilidade e também apaga fisicamente. Dono/acesso/locks/pedido pendente são verificados nas funções fechadas, sem DELETE direto do serviço. Mensagens são removidas antes da conversa; pastas incluem chats inativos vinculados. Memórias permanecem com origem nula. Diagnóstico check-sophia-deletion.mjs (opção --proposed para validar SQL canônico em rollback) cobre exclusão, dono, preservação e audit. Limpeza retroativa do solicitante foi autorizada separadamente e concluída.


Tom da Sophia revisado em 03/12/2026, publicado em 20261203-nav-voice-9a117c120ee2: diretrizes de conversa do Nextadv adaptadas em sophia-persona.ts. Continuidade contextual, linguagem cotidiana, primeiro nome ocasional, humor sem autocommentário, sem encerramentos genéricos, emojis/emoticons ou travessão autoral. Não há pós-processamento de histórico nem mudança dos contratos de conhecimento, memória ou autorização.


Memórias por alcance publicadas em 20261203-nav-office-memory-78d298a88a2c: pessoais do dono e do escritório, com sugestões abertas e publicação por admin/sophia.train. Workspace lê prévias pela view, detalhe sob demanda e escreve apenas por sophia.save_memory/set_memory_state. Sem INSERT/UPDATE direto em memories para edict_backend. Modelo usa memórias publicadas autorizadas e memory_read por partes; propostas continuam pendentes. Validado por 46 testes backend, 28 verificações transacionais de memória e duas situações reais sintéticas (quatro chamadas, nada persistido). Ver docs/application/18-memorias-pessoais-e-do-escritorio.md.

## Documentos, ensinamentos e contrato comum — 03/12/2026

Release atual `20261203-nav-contract-5b94018a147c`. Anexos comuns são transitórios: extração integral/conclusão no Supabase vinculadas ao chat, original temporário descartado ao concluir o turno, sem Backblaze/embeddings. Guardar no acervo é pedido pelo chat: original e extração integrais no Backblaze, metadados/índice no Supabase, mantendo IDs. Excluir chat remove seu material transitório exclusivo e preserva acervo/conhecimento independente.

Ensinar/corrigir ocorre pelo chat em sophia.trainings/sophia.skills; publicação exige aprovação expressa e sophia.train/admin. Sophia, organização e trained_task compartilham ferramentas de leitura com escopo autorizado. execution-contract.ts permite execução por código sem depender da interface; isso não cria agendamentos ou entregas autônomas.

Validações: 61 testes backend aprovados e um Redis externo não executado, 36 verificações transacionais, 28 funções canônicas comparadas. No worker publicado, análise/arquivamento e correção de ensinamento com provedores reais passaram com fontes sintéticas, rollback e limpeza exclusiva dos objetos criados. API/worker saudáveis; Redis e recursos dos 19 containers alheios preservados. [Ambiente](../docs/application/14-ambiente-backend-local.md), [contrato](../docs/application/21-contrato-de-subagentes.md), [diagnóstico](../docs/application/22-diagnostico-de-organizacao.md).
