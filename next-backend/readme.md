# Backend do Next

Processamento para desktop, web e mobile: Nav, integrações, documentos para APIs externas, workers e crons. Cadastros comuns continuam nos componentes atuais e no Supabase. O projeto Docker chama-se **next-backend**.

## Execução local

Na pasta next-backend, com Docker iniciado:

```powershell
docker compose up -d --build
docker compose ps
```

API: 127.0.0.1:3100. Worker separado na mesma imagem. Redis privado, sem porta publicada. next-backend/.env.local contém somente SUPABASE_URL, SUPABASE_DATABASE_CONNECTION_STRING e SUPABASE_PUBLISHABLE_KEY. Valores fora do Git, imagem e clientes.

Em Node local, o carregador lê o .env.local da raiz e depois o do backend; credenciais do processo prevalecem. SUPABASE_URL normaliza /rest/v1/. SUPABASE_DATABASE_URL é apenas alias legado de leitura. Modelos, host/porta, concorrência e limites ficam em src/settings.ts; alterar exige rebuild/reinício. NODE_ENV=production é definido pela imagem.

Para Node fora do Docker, fornecer Redis no endereço local de settings e executar npm run build, npm start e npm run worker. dev/dev:worker observam dist; fontes TypeScript precisam ser recompiladas.

O desktop usa shared/backend.ts, reexportado por electron/backend-config.cts: 127.0.0.1:13100 é o túnel local para 127.0.0.1:3100 da VPS. As ferramentas npm run dev/npm start do desktop gerenciam esse SSH apenas nesta estação de desenvolvimento, em paralelo à abertura da janela. Chamadas da Nav aguardam a disponibilidade do túnel no processo principal. Tokens ficam no processo principal, e o perfil/chave SSH ficam fora do aplicativo. Reinicie a instância após mudanças em main/preload.

## Nav e conversas

Nav tem tom caloroso, próximo, energético, natural e objetivo, com humor adequado. Responde diretamente a conversas cotidianas; dados e ações dependem de especialistas autorizados.

LangGraph: memória → coordenação → especialistas → coordenação. Hoje existem somente my_profile e conversation_history. AgentFlow/Specialist são os contratos de expansão. Não há análise documental automática nem procedimento jurídico inventado.

Responses API usa store:false e Structured Outputs/Zod, com validação adicional de regras/referências. Catálogo GPT-5.6 Luna/Sol/Terra; Terra coordena e Luna compacta memória, sem fallback automático. A chave é localizada por OPENAI_KEY em integrations.secrets e lida no Vault por PostgreSQL com TLS/CA verificados. Deve haver exatamente uma secret ativa, com conjunto ativo quando associado. Não há UUID OpenAI no ambiente, cache de credenciais ou endpoint que devolva valores.

O schema nav possui conversations e messages, implantados no Supabase. O backend carrega o histórico canônico do dono. Cada chat começa sem contexto dos demais. Não há ACL configurável por registro nem histórico escolhido pelo cliente.

Originais permanecem no banco. O modelo recebe resumo incremental e até oito turnos recentes dentro de 24 mil caracteres, conforme settings. Resumo pode perder detalhes; o especialista de histórico consulta os originais da própria conversa. Não há memória global implícita.

Um chat admite uma resposta pendente. requestId é idempotente: repetição recupera resultado; conteúdo diferente gera conflito. O resultado permanece no PostgreSQL depois da expiração do job. Há lease de execução e tratamento de job perdido/falho; não há retomada de chamada paga interrompida ou checkpointer durável LangGraph.

Conversas/mensagens persistem entre sessões. Pastas, organização em pastas e rascunhos digitados continuam locais à sessão. Excluir conversa faz inativação. Encaminhamentos são **rascunhos não enviados**; entrega e notificação ainda não existem.

[Persona e contexto](../docs/application/13-nav-persona-e-contexto.md), [estrutura SQL](../docs/database/supabase/nav/readme.md).

## HTTP v1

Todas as rotas, exceto health/live, exigem sessão validada no Auth e acesso atual. Admin pode usar; outros papéis precisam de nav.run, ainda não cadastrada/atribuída automaticamente.

| Método/rota | Uso |
| --- | --- |
| GET /health/live | Saúde pública |
| GET /health/ready | Banco/fila autenticados |
| POST /v1/nav/runs | Registra mensagem, enfileira e retorna 202 |
| GET /v1/nav/runs/:requestId?conversationId=UUID | Resultado da própria conversa |
| GET /v1/nav/conversations?after=cursor | Até 100 conversas, nextCursor |
| GET /v1/nav/conversations/:id?beforeTurn=N | Até 100 mensagens sem cortar pares, beforeTurn |
| POST /v1/nav/conversations/:id/inactivate | Inativação; bloqueia chat ocupado |
| POST /v1/documents | Um PDF temporário até 10 MB |

Entrada: {requestId: UUID, conversationId: UUID, message: texto até 12 mil caracteres}. Campos extras são recusados.

Saída: requestId, status waiting/active/completed/failed e result quando disponível. result.reply contém version, conversationId, requestId, kind, text, sources e handoff. kind é reply/clarify/unavailable/handoff_draft/error; delegate é interno ao grafo.

Desktop consulta andamento a cada 1,8 segundo, inclusive ao alternar chats. Sem streaming. Retry de rede mantém o ID, recuperando uma resposta já gravada. Após falha concluída, uma nova geração precisa de nova mensagem.

Uploads são infraestrutura temporária independente, removida pelo cron após 24h. Não há anexo no contrato da Nav, OCR local, drive ou navegador no backend.

## Docker e VPS

Compose publica somente loopback. O deploy privado na VPS foi concluído em 01/12/2026, sem domínio/DNS/proxy. A API continua em loopback e pode ser acessada por túnel SSH. HTTPS e acesso publico pelos demais clientes ficam separados. A VPS utiliza next_backend, papel técnico criado com autorização explícita e privilégios limitados de autorização/Vault/nav e INSERT de audit. A conexão administrativa local não foi transferida. [Ambiente e evidências](../docs/application/14-ambiente-backend-vps.md).

Redis usa AOF everysec, snapshot horário quando há alterações, volume redis-data, noeviction e 256 MB para dados; falha abrupta pode perder o último segundo. Backups/monitoramento são necessários à operação.

Limites iniciais: quatro execuções globais, até 500 pendentes como controle aproximado. API 1 GB/1 CPU, worker 2 GB/2 CPUs e Redis 1 GB/0,5 CPU são limites, não consumo medido ou capacidade comprovada para 200 pessoas. Rate limiting é por usuário nesta API; múltiplas réplicas exigem controle distribuído.

attempts=1, maxStalledCount=0 e retries OpenAI desativados. Falha não prova ausência de cobrança. Não há reconciliação de efeitos externos.

Movimentações em nav geram audit na transação, sem texto de mensagens. Eventos de execução registram início/conclusão/falha; conclusão registra tokens totais e por chamada/modelo. Não há preços monetários calculados ou garantia de uso contabilizado após falha externa.

## Validação

npm test verifica contratos, autorização, Vault, isolamento, fontes, especialistas, encaminhamento e memória. O teste Redis exige TEST_REDIS_URL apenas no ambiente de testes; usa filas únicas e as limpa. Sem Redis é marcado skip.

npm run check:vault verifica somente leitura. npm run check:nav **faz três chamadas reais**, verifica isolamento/histórico/autoria/auditoria e reverte todas as escritas diagnósticas. Requer admin ativo e schema nav. Não imprime chaves ou IDs pessoais.

Em 01/12/2026, o diagnóstico confirmou respostas reais Terra via Vault, contexto lembrado apenas no chat original, persistência, idempotência, dono, metadados, soft delete e audit. A compactação também foi validada com uma chamada real Luna, preservando os turnos recentes. O mesmo diagnóstico também passou dentro do worker da VPS com a credencial restrita e eventos de execução reais, mantendo todas as escritas em rollback. Isso não comprova acesso ao Sol ou capacidade para 200 usuários. Testes Electron usam transporte simulado e são distintos dessa checagem real.

Fontes: [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [LangGraph](https://docs.langchain.com/oss/javascript/langgraph/graph-api), [BullMQ](https://docs.bullmq.io/guide/going-to-production), [Vault](https://supabase.com/docs/guides/database/vault).


## Banco agrupado e contexto organizacional - 02/12/2026

users.resolve_nav_actor/get_organizational_context sao funcoes exclusivas do executor. O contexto inclui somente identidade profissional, cargo, setor, unidade, flags, lideres do mesmo setor/unidade e gestores da mesma unidade. Ausencias e multiplas liderancas sao explicitas. Informacoes de RH e credenciais nao entram no contexto do modelo. Nao ha tabelas de conhecimento duplicadas ou embeddings.

nav.register_run/prepare_run/finish_run/fail_run/get_run_result/save_run_summary agrupam as operacoes antes distribuidas em varios comandos de rede. Autorizacao atual, dono, bloqueios, lease e auditoria permanecem no banco. prepare devolve perfil, contexto da conversa e contexto organizacional em uma chamada; finish revalida e grava resposta/audit atomicamente. Falha tecnica pode encerrar um pedido revogado, apenas mediante correspondencia Auth/perfil e dono; nunca devolve conteudo. Chamadas ao modelo acontecem fora de transacoes.

O subagente nao e uma RPC nem uma persona de atendimento: recebe um objetivo, seleciona ferramentas, consulta evidencias e conclui para a Nav. Ferramentas podem ter contrato de entrada tipado e até três rodadas de consulta/raciocínio no especialista organizacional; a última decisão conclui sem novas consultas. Consultas idênticas compartilham resultado somente no turno atual. Fontes sao obrigatorias apos uma consulta, inclusive para ausencia de liderancas. Tokens das chamadas do subagente integram uso/auditoria da execucao.

Validacao final em 02/12/2026: funcoes aplicadas, backend e3851cc25a33 implantado na VPS, respostas organizacionais Terra e execucao real Sol confirmadas. Diagnosticos foram revertidos. Fluxo interno curto passou de 31 para cinco viagens ao banco e de 7,74 s para 2,19 s medios (tres amostras novas, sem incluir autenticacao HTTP/transporte/pintura; tamanhos de saida variaram). Conferencias detalhadas em docs/application/14-ambiente-backend-vps.md.

## Pesquisa organizacional

`organization-directory.ts` valida os contratos, resolve nomes/referências e aplica escopos; `agents/organization.ts` coordena essas ferramentas no LangGraph. `OrganizationDirectory` é injetado no worker. Ferramentas: get_my_organization e query_organization. Nenhuma role/permissão, CPF, contato ou finança é entregue como conhecimento ao modelo. Não há embeddings nem cópia de cadastros.

Ver [contrato e exemplos](../docs/application/15-pesquisa-organizacional-nav.md). `node scripts/check-directory.mjs --proposed` verifica SQLs propostos e consultas no banco com rollback integral. A opção `--live-synthetic` acrescenta chamadas reais ao provedor, com leitor bloqueado fora dos IDs/nomes sintéticos criados na transação; nenhum dado cadastral real é enviado nesse diagnóstico. Não imprime textos, chaves ou identificadores pessoais.

Estado da pesquisa organizacional de 02/12/2026: aplicada no Supabase e publicada com aprovação explícita na release 20261202-organization-48c287c4ea43. Banco, fila, contrato profissional e preservação dos recursos alheios conferidos.

## Exclusão de conversas de um grupo — publicada

POST /v1/nav/conversations/inactivate recebe somente conversationIds (1–1000 UUIDs únicos), autentica pelo mesmo fluxo da Nav e chama Conversations.inactivateMany. Locks ordenados, conferência de dono/pedido em andamento e revalidação de acesso antecedem um único UPDATE transacional. Audit/metadados são os existentes; sem DDL ou hard delete. Lote já inativado pode ser reenviado sem novos eventos de alteração. Inativação individual reutiliza a mesma implementação.

As pastas são locais à sessão: a API não recebe um folderId nem autoriza por esse identificador; somente IDs de conversas do dono autenticado. A exclusão visual do grupo só ocorre após sucesso do lote. Diagnóstico sem modelo: node scripts/check-nav-deletion.mjs, com fixtures e privilégios temporários totalmente revertidos. Imagem ativa: 20261202-nav-updates-5eb8b703999e; publicada com aprovação explícita após envio do checkpoint à main. Reabrir o desktop para usar o contrato atualizado da ponte.


## Tom da Nav — revisão publicada em 03/12/2026

Persona acompanha cumprimentos como uma conversa contínua: primeiro nome na abertura, sem repetir vocativo/oferta de ajuda a cada oi. Calor, energia e humor aparecem pelo contexto, sem roteiro fixo ou emoji obrigatório. Não altera autorização, dados profissionais, resposta estruturada ou histórico. Imagem ativa: 20261203-nav-persona-36ef89845dd9, autorizada e publicada somente em API/worker. Banco/fila/saúde/autenticação e preservação dos recursos alheios conferidos. Build e 40 testes aprovados (Redis externo skip), além de checagem real com identidade fictícia sem persistir chats.
