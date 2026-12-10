# Ambiente do backend local em Docker

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Decisão de 04/12/2026: o backend deixou de rodar na VPS. O edict-backend roda no Docker local da estação, com o mesmo Compose (API, worker e Redis). O túnel SSH e o perfil ~/.ssh/edict-backend.conf foram removidos do desktop. As seções datadas a partir do diagnóstico de latência registram releases publicadas na antiga VPS e ficam como histórico.

## Execução local

Projeto Compose edict-backend, com os serviços api, worker e redis. Rede própria edict-backend_default; volumes edict-backend_documents e edict-backend_redis-data. Redis e worker não publicam portas. A API publica somente em 127.0.0.1:3100, sem domínio ou acesso externo.

O Compose lê edict-backend/.env.local, que fica fora do Git e contém somente SUPABASE_URL, SUPABASE_DATABASE_CONNECTION_STRING e SUPABASE_PUBLISHABLE_KEY, com a conexão do papel edict_backend. O .env.local da raiz guarda a conexão administrativa (postgres.<ref do projeto>), usada somente para aplicar DDL e pelos scripts de verificação; dele o desktop lê apenas a URL e a chave pública. Regra do usuário de 08/12/2026: API e worker nunca usam a conexão administrativa, e SQL de estrutura é aplicado pela conexão da raiz e conferido como edict_backend. O build do desktop recusa credenciais privadas nos artefatos. Credenciais das integrações continuam no Vault.

A conexão usa o papel técnico restrito edict_backend, pelo pooler do Supabase (usuário edict_backend.<ref do projeto>). A senha foi rotacionada em 04/12/2026 para a execução local, o que invalidou a credencial da antiga VPS. Não usar a conexão administrativa no backend.

## Operação

Na pasta edict-backend:

```powershell
docker compose up -d --build
docker compose ps
docker compose logs --tail 80 api worker
curl.exe --fail http://127.0.0.1:3100/health/live
```

Depois de alterar o código do backend, executar `docker compose up -d --build`. Não executar `down -v`, porque os volumes guardam o estado persistente do Redis e dos documentos. ops/compose.redis.yaml sobe somente o Redis, para executar a API pelo Node fora do Docker.

## Renomeação para Edict — 05/12/2026

O projeto Compose passou de next-backend para edict-backend, com imagem edict-backend:local. O volume de documentos foi copiado para edict-backend_documents (estava vazio); o Redis começou em volume novo, porque as filas também foram renomeadas. Os volumes antigos next-backend_documents e next-backend_redis-data e a imagem next-backend:local foram mantidos, sem uso, até o usuário decidir removê-los. O papel técnico foi renomeado para edict_backend, preservando a senha. O usuário do pooler em edict-backend/.env.local é edict_backend.<projeto>; a raiz usa postgres.<projeto> desde 08/12/2026.

## Desktop

O destino comum fica em edict-desktop-app/shared/backend.ts: http://127.0.0.1:3100. Os inicializadores (npm run dev e npm start) usam scripts/backend-local.mjs. Se a API não responder, o script executa `docker compose up -d` em edict-backend uma vez e acompanha /health/live a cada dois segundos.

O marcador da sessão fica em connecting durante a subida, ready quando a API está saudável e unavailable quando ela cai ou o Compose falha. As chamadas da Sophia aguardam enquanto o estado é connecting, seguem em ready e falham em unavailable. O estado volta a ready sozinho quando a API se recupera, sem reiniciar o Edict. Ao fechar o Edict, os containers continuam em execução, porque o Docker é dono deles. `npm run backend:watch` acompanha somente a saúde, para diagnóstico.

## Papel técnico no Supabase

edict_backend é um LOGIN de serviço, separado dos papéis dos colaboradores. Criado após autorização explícita, sem superusuário, BYPASSRLS, criação de banco/papéis, herança ou replicação. Limite de 40 conexões (12 até 08/12/2026); statement_timeout de 5 segundos; idle_in_transaction_session_timeout de 30 segundos.

| Destino | Acesso concedido |
| --- | --- |
| users.users | SELECT de id, auth_user_id, name, role_id, status |
| users.roles / users.permissions | SELECT de id, code, status |
| users.role_permissions | SELECT de role_id, permission_id, status |
| integrations.secrets | SELECT de id, name, status, integration_id |
| integrations.integrations | SELECT de id, status |
| vault.decrypted_secrets | SELECT de id/decrypted_secret e EXECUTE do auxiliar de decriptação usado pela view |
| sophia.conversations / sophia.messages | SELECT, INSERT, UPDATE; sem DELETE |
| audit.events | INSERT das colunas de evento, limitado às origens backend/sophia_runs e backend/document_uploads |
| Auxiliares | EXECUTE em users.current_actor_id, users.set_record_metadata e sophia.log_movement |

USAGE somente nos schemas envolvidos. Treze políticas RLS exclusivas do papel técnico permitem essas operações. O serviço pode acessar as conversas no banco; a API continua verificando sessão/permissão e filtrando owner_id. Não há ACL configurável por registro nem grants novos aos clientes anon/authenticated/service_role.

Confirmado que o executor não tem hard delete, SELECT/UPDATE/DELETE de audit ou leitura do e-mail pessoal. Metadados universais e triggers permanecem ativos. O acesso ao Vault foi autorizado explicitamente; somente grants de leitura/execução, sem mudanças em suas estruturas ou valores.

Os SQLs por schema refletem políticas e grants conferidos. Pré-requisito para base nova: provisionar o papel edict_backend antes de aplicar as categorias de RLS/grants de users, integrations, audit e sophia. Senha e habilitação de LOGIN são provisionamento privado, não reference data ou SQL com credenciais.

## Capacidade de conexões e de pedidos — 08/12/2026

Decisão do usuário: o sistema deve atender muitos usuários logados (300 a 400) sem fila. Usuários logados não são conexões. O que conta é quantos pedidos chegam ao mesmo tempo, e cada consulta segura uma conexão só por algumas centenas de milissegundos.

| Limite | Valor | De quem é | Para que serve |
| --- | --- | --- | --- |
| Conexões do banco (`max_connections`) | 60 | Supabase, pelo tamanho do compute contratado | Teto real, dividido entre serviços do Supabase, a API de dados usada pelo desktop (`authenticator`) e o backend |
| `CONNECTION LIMIT` do papel `edict_backend` | 40 (era 12) | Nosso, no papel | Proteção: um vazamento de conexões no backend não toma o banco inteiro nem derruba o login, o painel e o acesso administrativo |
| Sessões do pooler em modo sessão (`pool_size`) | 15 | Supabase, pelo plano | Teto que de fato limita o backend: no máximo 15 sessões do papel `edict_backend` ao mesmo tempo. Acima disso, `EMAXCONNSESSION` ("max clients reached") |
| Conexões por processo (`database.poolSize`) | 6 (era 15) | Nosso, `settings.ts` | API + worker = 12, dentro das 15 do pooler, com folga para scripts |
| Sessões aquecidas (`database.warmConnections`) | 3 por processo | Nosso | Nenhum pedido paga a abertura de sessão (1,6 a 6 s pelo pooler em `us-west-2`) |
| Pedidos da Sophia simultâneos (`workers.concurrency`) | 4 (era 12) | Nosso, `settings.ts` | Cabe nas 6 conexões do worker: um pedido pode segurar uma sessão e pedir outra |

Com duas máquinas rodando o backend ao mesmo tempo com o mesmo papel, são até 24 sessões, acima das 15 do pooler: deixar o backend ligado em uma máquina só, ou reduzir `poolSize` antes.

**Revisão de 10/12/2026 (decisão do usuário):** o projeto está em desenvolvimento, então os limites seguem o plano atual em vez da meta de produção. O teste do controle do pod de GPU mostrou que o pooler do Supabase em modo sessão aceita só 15 sessões do papel; com 15 por processo, a API e o worker podiam passar disso sob carga. `poolSize` caiu para 6 e `workers.concurrency` para 4. Para produção, as opções anotadas são o modo transação do pooler (porta 6543; conferir antes o `statement_timeout` enviado na abertura da sessão e as sessões aquecidas) ou um `pool_size` maior no plano.

**Decisões pendentes do usuário** (ficam para depois): subir o compute do Supabase, que aumenta `max_connections` e a memória do banco, e migrar o projeto de `us-west-2` para São Paulo (`sa-east-1`), que reduz cada ida e volta ao banco de 220 a 880 ms para dezenas de milissegundos. É o maior ganho de velocidade disponível, mas é uma migração do projeto inteiro.

## Evidências da VPS (histórico, 01/12/2026)

- Imagem compilada na própria VPS e módulos carregados como usuário sem privilégios; nenhuma variável/arquivo de credenciais embutido.
- API com health/live 200 e acesso sem sessão recusado com 401.
- Worker ativo na fila; um agendamento técnico de limpeza registrado; volume de documentos gravável.
- Redis saudável, AOF ativo e sem porta pública.
- Três chamadas reais Terra no ambiente do worker validaram contrato, histórico canônico, contexto separado, idempotência, dono, metadados, inativação e INSERT de eventos de execução em audit.
- Todas as escritas do diagnóstico foram revertidas na transação externa; nenhum chat fictício ou evento diagnóstico permaneceu no banco.
- Os 19 containers anteriores mantiveram IDs, imagens, estados, início/restarts e portas. Suas imagens/tags, redes e volumes foram preservados. Apenas os três serviços, rede e dois volumes do Edict foram acrescentados.

O login real pelo desktop e a leitura autenticada de conversas foram validados pelo túnel, sem mensagens fictícias no banco. Tokens não apareceram no armazenamento do renderer. O inicializador start abriu o SSH e o Electron e encerrou seus processos corretamente no Windows. Não houve benchmark para 200 usuários ou exposição pública da API.


## Inicialização do Electron

Revisao de desempenho de 01/12/2026: Vite bundledDev habilitado apenas em desenvolvimento. A medicao de aproximadamente 1,4 segundo correspondia a renderizacao (ready-to-show), sem confirmar visibilidade nativa; o backend conectou em cerca de 2 segundos em paralelo. O teste de desenvolvimento confirmou estilos e Fast Refresh preservando o texto digitado. Nenhuma configuracao da VPS foi alterada nessa otimizacao.

Correcao de 02/12/2026: Electron interativo usa windowsHide: false; a opcao true estava ocultando a janela ja renderizada no Windows. Teste do inicializador real confirma IsWindowVisible com perfil temporario, sem acessar o banco. Logs de rotina da inicializacao foram removidos; permanecem erros. Helpers SSH continuam ocultos e o acesso privado da VPS permanece igual.

## Diagnostico de latencia - 02/12/2026

Medicoes por trecho, sem instrumentacao permanente, sem alterar servicos/DNS/containers e sem logs novos no aplicativo. Oito chamadas health/live pela conexao existente: 73-128 ms, mediana 80 ms. Dentro da VPS, health/live estabilizou em 1,51-6,03 ms (primeira 59,39 ms). O valor do tunel inclui rede e HTTP; nao isola o custo criptografico do SSH.

PostgreSQL da VPS: primeira conexao 1296,67 ms; SELECT 1 em conexao aquecida 188,90-195,92 ms; consulta de perfil 189,64-194,57 ms. Health do Supabase Auth ficou em 597-651 ms aquecido (primeiro 1166,50 ms); isso nao mede validacao de uma sessao real.

Tres respostas reais curtas gpt-5.6-terra, uma chamada por execucao, aproximadamente 781-787 tokens de entrada e 62-64 de saida. Diagnostico executado no ambiente do worker com os servicos reais e conexao aquecida, dentro de transacao externa com savepoints; todas as escritas, inclusive audit, foram revertidas. Conferido que nenhum chat diagnostico permaneceu. A chave do Vault foi usada somente na VPS; nenhum segredo/texto de usuario/identificador foi impresso.

| Trecho | Execucao 1 (ms) | Execucao 2 (ms) | Execucao 3 (ms) |
| --- | ---: | ---: | ---: |
| Registrar mensagem | 1754,86 | 1717,26 | 1715,75 |
| Chamada HTTP completa ao modelo (incluida no runtime) | 1764,17 | 1638,14 | 1795,17 |
| Runtime completo (inclui modelo, perfil, contexto, Vault, escrita e audit) | 5703,62 | 5491,95 | 5685,58 |
| Ler resultado salvo | 380,49 | 381,85 | 383,75 |
| Total registrar + runtime + leitura | 7839,15 | 7592,26 | 7785,14 |

No total interno, 31 operacoes sequenciais de banco consumiram em media 5949,88 ms (~77%); o HTTP do modelo, 1732,49 ms. As operacoes incluem comandos de transacao, identidade, contexto e persistencia; nao sao 31 consultas redundantes. Os savepoints substituem BEGIN/COMMIT no diagnostico para permitir rollback. O total medio foi 7738,85 ms. Medidas de runtime e modelo se sobrepoem e nao devem ser somadas.

Fila estava com zero aguardando/ativo. Um unico job concluido retido mostrou 37 ms de espera e 7391 ms no worker; um unico evento real de audit mostrou 3932 ms entre sophia.started/completed (essa janela exclui preparacao anterior e nao equivale ao tempo do worker). Snapshots de CPU dos tres containers estavam abaixo de 1%; isso nao e teste de carga.

O desktop consulta status a cada 1800 ms e espera o retorno completo do provedor; nao existe streaming. Cada requisicao HTTP valida Auth e perfil e consulta o resultado. O total interno acima nao inclui autenticacao HTTP, espera de fila, espera de polling, IPC/renderizacao nem abertura de conexao fria; nao foi cronometrado um clique da sessao real ate a pintura. Diagnostico aponta reducao de round-trips de banco e entrega por eventos como prioridades para uma futura otimizacao, preservando autorizacao, transacoes e audit.


## Otimizacao aplicada e validada - 02/12/2026

Supabase recebeu oito funcoes (duas users/seis sophia), sem novas tabelas ou alteracao de registros. Registro, preparacao, conclusao, falha, resumo e leitura de resultado usam chamadas agrupadas. Autorizacao/ownership/lease continuam no banco; preparacao inclui contexto organizacional e conclusao/audit sao atomicos. API usa QueueEvents e espera HTTP limitada a 8 s para acordar ao concluir; desktop renova espera sem intervalo fixo de 1,8 s. Streaming parcial do modelo permanece fora desta etapa.

Release e3851cc25a33 compilada na VPS e implantada somente em api/worker do projeto edict-backend; Redis/volumes preservados. Os 19 containers dos demais projetos mantiveram IDs, imagens, inicio, reinicios e portas em comparacao antes/depois. DNS/dominio/proxy nao foram alterados. Credenciais continuam apenas nos arquivos privados do servidor, sem valores nos artefatos enviados.

Validacoes: 55 conferencias de banco com rollback e privilegios temporarios revertidos; testes de fonte/isolamento/revogacao/subagente e espera HTTP; cenario Redis real em namespace aleatorio isolado, incluindo entrega por evento, propriedade, 200 jobs ficticios, limite de concorrencia e limpeza apenas da propria fila. Esses jobs nao chamam modelos nem representam benchmark de 200 usuarios.

Diagnostico real da Sophia passou: memoria e isolamento por conversa, idempotencia, resposta sobre setor/unidade/liderancas e subagente Sol selecionando ferramenta e concluindo com fonte. Ausencia de liderancas e resultado valido. Planejamento/conclusao do subagente sao fases distintas para evitar repeticao de ferramentas. Todas as conversas/eventos diagnosticos foram revertidos; nenhum chat sintetico permaneceu.

Comparacao do fluxo interno, com conexao aquecida: antes media 7738,85 ms e 31 viagens de banco; depois tres respostas curtas em 2329/2066/2180 ms, media 2191,67 ms, cinco viagens por resposta. Aproximadamente 72% menos tempo nesta amostra. O numero inclui registro, runtime, Vault, persistencia e leitura do resultado; exclui login/autenticacao HTTP, fila, transporte do desktop e pintura. A amostra e pequena e as saidas novas tinham 38-39 tokens, ante 62-64 anteriores; nao e garantia de tempo do clique ate a tela. Comando repetivel: check-sophia.mjs --latency no ambiente privado do worker.


## Revisão de português da Sophia — 02/12/2026

Release da revisão de português: 20261202-nav-ptbr-3198d1ee609a; imagem edict-backend:20261202-nav-ptbr-3198d1ee609a, também marcada local. Atualizado somente sophia-persona.ts a partir da versão anterior conferida. Após aprovação explícita do usuário, api/worker foram recriados com --no-deps; Redis permaneceu com o mesmo ID, volumes e estado. Inventário dos 19 containers de outros projetos permaneceu idêntico (IDs, imagens, estado, início/restarts e portas). DNS/domínio/proxy não foram alterados.

Uma primeira verificação sem sessão usou /health/ready, que exige autenticação e retornou 401; o procedimento restaurou automaticamente os serviços anteriores antes da nova publicação. Verificação final usa /health/live e as mesmas verificações internas de banco/fila do ready dentro do container. Banco, fila e presença da nova persona no artefato foram confirmados. Arquivo de preparo removido; current aponta para a nova release e a configuração privada preserva modo 600.

## Pesquisa organizacional — publicada em 02/12/2026

Release `20261202-organization-48c287c4ea43` publicada após aprovação explícita do usuário. O bloqueio inicial da revisão automática foi resolvido pela autorização. Projeção, quatro corpos de função (três novos) e grants de users aplicados em transação, durante breve parada somente de API/worker do Edict; ambos foram recriados com --no-deps e a mesma rede/volumes. current aponta para essa release e edict-backend:local para sua imagem. Nenhum .env foi enviado: configuração privada existente preservada no servidor com modo 600.

Verificações dentro do worker, com credencial edict_backend: acesso ao banco/fila, identidade autorizada, perfil profissional tipado com cargo, ausência de role/permissões, RPC nova funcional e endpoint recusando acesso sem sessão. Comparação integral do inventário antes/depois: Redis manteve ID/estado/início; os 19 containers de outros projetos mantiveram IDs/imagens/estado/início/reinícios/portas. Redes, volumes e imagens de outros projetos permaneceram idênticos. DNS/domínio/proxy não foram alterados. Arquivos temporários de publicação removidos.

Inventário users: onze tabelas, treze views, 26 funções e 31 triggers. Validações funcionais e contrato em [pesquisa organizacional](15-pesquisa-organizacional-sophia.md).

## Saudação da Sophia — publicada em 02/12/2026

Release da revisão de saudação: `20261202-nav-chat-93a942ccfb76`, imagem `edict-backend:20261202-nav-chat-93a942ccfb76` também marcada local. Publicação aprovada explicitamente junto do checkpoint. API/worker recriados com --no-deps, preservando configuração privada modo 600 e sem DDL. current aponta para essa release.

Verificados health/live, conectividade do banco/fila, presença da nova persona no worker e recusa de acesso sem sessão. Comparação antes/depois confirmou Redis e os 19 containers alheios com IDs/imagens/estado/início/reinícios/portas idênticos; redes, volumes e imagens dos demais projetos também idênticos. DNS/domínio/proxy não foram alterados. Publicação tem restauração automática da imagem/symlink anterior em falha; não foi necessária.

O desktop possui mensagens do usuário à direita e Sophia à esquerda, indicador de espera alinhado, cubo atenuado e metadados de fontes sem linha técnica visível. Build, quatro cenários Electron, 39 testes de backend e saudação real com identidade fictícia passaram antes de publicar. Nenhuma conversa de diagnóstico foi persistida.

## Organização de grupos e tom da Sophia — publicada em 02/12/2026

Release ativa: `20261202-nav-updates-5eb8b703999e`, imagem `edict-backend:20261202-nav-updates-5eb8b703999e` também marcada local. Checkpoint 1f15073 criado e enviado à main antes de publicar, conforme solicitado. Fonte da imagem comparada por hash com o backend do checkpoint. current aponta para esta release; somente API/worker do Edict foram recriados com --no-deps. Configuração privada preservada com modo 600; sem DDL, alteração de DNS/domínio/proxy ou publicação de credenciais.

Verificados health/live, banco/fila, presença da persona revisada e método inactivateMany. O artefato publicado recebeu teste de rota com serviço de exclusão simulado e dois IDs fictícios (204); chamada sem sessão na API ativa foi recusada (401). Nenhum registro real foi excluído na publicação. Diagnóstico transacional anterior no Supabase conferiu atomicidade, propriedade, bloqueio de conversa em andamento, idempotência, metadados e audit, com rollback integral.

Comparação de inventário antes/depois: Redis preservado; os 19 containers de outros projetos mantiveram IDs/imagens/estado/início/reinícios/portas. Redes, volumes e imagens alheias idênticos. Primeira tentativa falhou na codificação do script antes de executar alterações; serviços anteriores foram conferidos saudáveis e o envio foi repetido com UTF-8 explícito. Publicação final concluída sem necessidade de restauração.

Desktop precisa ser reaberto para carregar a atualização do validador IPC que permite inactivate com lista de IDs. Pastas/vínculos continuam locais; excluir grupo também inativa suas conversas, em transação única. Conversas externas não são afetadas. Documentação funcional: [Sophia e conversas](08-sophia-e-conversas.md).


## Continuidade das saudações — publicada em 03/12/2026

Release ativa: 20261203-nav-persona-36ef89845dd9, imagem edict-backend:20261203-nav-persona-36ef89845dd9, também marcada como edict-backend:local. Publicação e checkpoint autorizados explicitamente pelo usuário. Artefato gerado somente com fontes/build/certificado público, conferido por manifest de 31 arquivos; nenhum .env local foi enviado. Configuração privada existente copiada no próprio servidor com modo 600.

Somente API/worker recriados com --no-deps e imagem já compilada; current atualizado após verificações. Health/live 200, API sem sessão 401, worker pronto, conectividade do banco/fila e nova persona conferidos. Redis e 19 containers de outros projetos mantiveram IDs/imagens/estado/início/reinícios/portas; redes, volumes e imagens dos demais projetos idênticos. Sem alteração de DNS/domínio/proxy ou DDL. Restauração automática preparada e não necessária.

40 testes backend passaram, com Redis externo skip. Diagnóstico de geração na imagem candidata usou apenas identidade e mensagens fictícias, sem gravar conversas/eventos. A persona passou a reconhecer cumprimentos repetidos como continuidade, com primeiro nome na abertura e sem reiniciar ofertas de atendimento. Não há publicação dos textos visíveis de progresso: essa implementação continua pendente no desktop.


## Persistência e memória — publicada em 03/12/2026

Release ativa: 20261203-nav-memory-eeb7c6165296, imagem edict-backend:20261203-nav-memory-eeb7c6165296, também marcada local. Banco recebeu extensão compatível de sophia (folders, memories, folder_id/draft e save_workspace), preservando dados anteriores. Quatro tabelas, duas views, dez funções, quatorze triggers e doze políticas; corpos de funções conferidos contra SQLs canônicos e grants diretos aos clientes revogados. Papéis técnicos existentes e schemas gerenciados preservados.

Candidato compilado com manifest de 32 arquivos; canary com cinco chamadas reais e identidades/contexto/memórias fictícios, sem gravar chats/memórias no banco. API/worker atualizados com --no-deps, Redis e os 19 containers de outros projetos preservados; imagens, redes e volumes alheios idênticos no inventário. Saúde, fila, leitura das duas views e EXECUTE restrito de save_workspace conferidos; endpoint folders sem sessão retornou 401. Configuração privada 600, sem envio de .env ou alteração de DNS/domínio/proxy. Rollback automático preparado e não necessário.

SQLs/desenho/testes/limites: [persistência e memória](17-persistencia-e-memoria-sophia.md). Prévia sintética do modal: edict-desktop-app/.cache/screenshots/sophia-memories-light.png. Reabrir o desktop carrega o preload atualizado; nenhum processo interativo preexistente foi encerrado.


## Exclusão física de chats — publicada em 03/12/2026

Release ativa: 20261203-nav-delete-47a7ecd571b6, imagem edict-backend:20261203-nav-delete-47a7ecd571b6, também marcada local. Somente API/worker recriados. Funções sophia.delete_conversations/delete_folder exclusivas do backend (SECURITY DEFINER com search_path fixo) e guarda de dono somente para folders/conversations/messages. Sem DELETE direto para edict_backend. Memórias independentes preservadas por ON DELETE SET NULL da origem; auditoria permanece imutável. Estado atual: quatro tabelas, duas views, doze funções e quatorze triggers.

Saúde, fila, privilégios restritos e DELETE HTTP sem sessão (401) conferidos. Redis e 19 containers alheios mantiveram inventário; redes/volumes/imagens alheias preservados. Sem DNS/domínio/proxy ou mudança de credenciais. Arquivo de envio removido. Dezenove verificações de banco com rollback, 42 testes backend (Redis externo skip), 17 testes de núcleo e cenário de interface passaram.

Após confirmação explícita adicional, limpeza real somente das conversas já inativas da conta solicitante: oito conversas e 36 mensagens excluídas, zero memórias vinculadas, nenhuma conversa restante nessa conta. Commit e preservação de conteúdo/status/confirmação de eventuais memórias verificados antes do commit. Nenhum backup/exportação de mensagens criado.


## Histórico em lotes de 20 — publicado em 03/12/2026

Release ativa: 20261203-nav-history-89737e495235, imagem edict-backend:20261203-nav-history-89737e495235. Comparação com a release anterior mostrou alteração somente em src/conversations.ts e src/settings.ts. Nenhuma alteração de schema, credenciais ou contexto do modelo. API/worker atualizados; limite compilado 20, saúde e inicialização do worker conferidos; histórico sem sessão retorna 401. Redis e os 19 containers alheios preservados, assim como suas imagens/redes/volumes. Sem alterações de DNS/domínio/proxy.

Validação local: builds de backend/desktop, 45 testes backend aprovados (um teste externo Redis ignorado); cenários Electron de paginação automática sem salto/duplicação, troca durante busca e recuperação de histórico passaram. Cursor preserva pares; inserção anterior mantém posição antes da pintura e não força o final enquanto a pessoa lê.


## Tom conversacional do Nextadv adaptado à Sophia — 03/12/2026

Release ativa: 20261203-nav-voice-9a117c120ee2. Artefato difere do anterior apenas em src/agents/sophia-persona.ts; sem DDL ou alteração de modelos, memória, contexto e transporte. API/worker saudáveis, instruções compiladas verificadas e limite de histórico 20 preservado. Requisição sem sessão retorna 401. Redis, 19 containers alheios e suas imagens/redes/volumes preservados; nenhuma alteração de DNS/domínio/proxy ou credenciais.

Validação: builds de backend/desktop, 45 testes backend aprovados (um teste externo Redis ignorado), 18 testes de núcleo/transporte e quatro cenários Electron pertinentes aprovados. Novo cenário reproduziu a leitura redundante antes da correção e passou após distinguir conteúdo local conhecido de metadados remotos sem histórico. Busca atrasada controlada por liberação explícita, evitando depender de um atraso temporal na execução do teste. Nesta rodada não houve chamada paga ao modelo nem gravação de chats reais para avaliar o estilo.


## Memórias pessoais e do escritório — 03/12/2026

Release ativa 20261203-nav-office-memory-78d298a88a2c. Schema sophia estendido preservando memórias como pessoais; duas funções de escrita privadas novas e seleção limitada por alcance. Quatro tabelas, duas views, quatorze funções/triggers e dez políticas. edict_backend não tem INSERT/UPDATE direto em memories. Permissões sophia.run/sophia.train cadastradas; admin recebe todas as ativas em get_my_profile/resolve_sophia_actor. Fonte canônica das cinco funções alteradas conferida.

API/worker saudáveis, funções verificadas na VPS, leituras sem sessão retornam 401. Redis, 19 containers e imagens/redes/volumes alheios preservados. Sem DNS/domínio/proxy ou credenciais alterados. 28 verificações transacionais de memória e 19 de exclusão passaram após aplicação; não alteram Auth. Duas situações sintéticas com modelo real, quatro chamadas, confirmaram os escopos sem salvar chats/memórias. Revisão funcional, limites e nota de compatibilidade para rollback estão no documento 18.


## Acervo documental — 03/12/2026

Release ativa `20261203-nav-documents-6ad0938c5a2e`, construída com 35 arquivos de fonte/configuração/certificado explicitamente selecionados, sem .env no envio. O arquivo privado foi copiado somente dentro da VPS. Leitura de PDF conferida em container isolado, sem rede, antes da ativação.

API/worker atualizados, saúde 200 e rota de original sem sessão 401. Acesso ao banco conferido com edict_backend, sem DELETE direto nas versões, e bucket privado acessível por Vault. Redis, 19 containers alheios, suas imagens, redes e volumes preservados. Porta continua apenas 127.0.0.1:3100; sem DNS, domínio, proxy ou firewall alterados.

Dentro do worker publicado, um teste real com PDF/CSV sintéticos percorreu upload, conferência de bytes, OCR externo, entendimento, índice vetorial, RAG, texto completo e histórico com anexos. A Sophia identificou números divergentes entre páginas e a página visual sem camada textual. Banco revertido; quatro objetos sintéticos removidos. Inspeção final do prefixo confirmou nenhum objeto de teste remanescente. Nenhuma conta Auth criada ou modificada.

Supabase: quatro tabelas, uma view, cinco funções, quinze índices, quatro políticas e treze triggers em documents; sete fontes de função conferidas contra os SQLs canônicos, incluindo prepare_run/register_document_run. Quinze verificações transacionais documentais e dezenove de exclusão passaram. Suíte backend: 53 aprovados, um teste Redis externo ignorado. Núcleo desktop relacionado: 21 aprovados; cenário Electron de anexo sem texto, reabertura e download íntegro aprovado. [Fluxo e limites](19-documentos-e-acervo.md).


## Contrato comum, anexos transitórios e ensinamentos — 03/12/2026

Release `20261203-nav-contract-5b94018a147c`, imagem construída com manifesto de 39 arquivos, hashes verificados e leitura de PDF validada em container sem rede. Nenhum .env foi enviado; credenciais foram copiadas somente dentro da VPS. Atualizados apenas api/worker.

Saúde 200, recurso documental sem sessão 401, banco com papel edict_backend e escrita restrita às funções autorizadas. Conferidos archive_chat_version, revise_training e ausência de UPDATE direto em skills. Vault/bucket privado e gravação/leitura/remoção de temporário no volume conferidos. Redis e os 19 containers alheios permaneceram com os mesmos IDs/imagens/estados/início/restarts/portas; suas imagens, redes e volumes também foram preservados. Sem DNS/domínio/proxy/firewall; API continua apenas em 127.0.0.1:3100.

Validação local: 61 testes backend aprovados, um teste externo de Redis não executado; 59 testes de núcleo desktop, quatro cenários Electron de anexos/ensino/arquivamento/nova tentativa e nova conferência da correção de texto repetido. Builds do backend e desktop aprovados. Banco: 36 verificações transacionais com rollback e comparação das 28 funções canônicas de sophia/documents, desconsiderando apenas CRLF/LF; grants privados conferidos.

No worker publicado, com papel restrito, OpenAI e Backblaze reais: análise avulsa preservou extração completa no chat sem arquivo no B2/índice/treinamento; pedido de acervo preservou original/extração e os mesmos IDs, com metadados de download na resposta. Correção pelo chat atualizou o mesmo ensinamento/skills, preservou critério não alterado e manteve proposta sem publicação. Banco sempre revertido; os dois objetos B2 sintéticos criados foram removidos. A proposta real da imagem fornecida pelo usuário não foi publicada nem alterada por esses testes.

Interface não oferece seletor de finalidade ou formulário de entendimento. Falha de envio fica junto à mensagem em vermelho, com uma única ação Tente novamente, sem diagnóstico técnico abaixo do compositor. Reenvio preserva arquivo e IDs na sessão aberta, sem duplicar a mensagem. Reiniciar o desktop para carregar main/preload atualizados. [Contrato](21-contrato-de-subagentes.md) e [diagnóstico de organização](22-diagnostico-de-organizacao.md).


## Base de conhecimento e feedback de exclusão

Release `20261203-nav-knowledge-febbb7898b0d`. API e worker atualizados. Saúde 200, acesso documental sem sessão 401 e papel restrito no Supabase. Redis, portas e os outros 19 containers com suas imagens, redes e volumes foram preservados.

Validação: 65 testes de backend aprovados (um cenário externo de Redis ignorado), 59 testes de núcleo do desktop e dois cenários no Electron. O teste do Supabase executou proposta, concorrência, CRUD independente e última referência de arquivo com rollback. Comparadas 34 funções canônicas. No Backblaze, dois objetos sintéticos verificaram exclusão restrita à chave e repetição segura. O worker retenta a remoção de fontes arquivadas que perderam a última referência ativa. [Fluxo](20-ensinamentos-e-skills.md).


## Definições explicadas pela Sophia

Release `20261204-nav-definitions-7e6691b29d27`. A Sophia explica memória pessoal, memória do escritório, treinamento e skill a partir das definições do Edict. Resposta validada com o modelo em um turno sintético. API e worker atualizados, com Redis e os 19 containers dos outros projetos preservados.


## Arquivo atual por documento

Release `20261204-single-document-044ca4645c0b`. O Supabase mantém um UUID por documento. Os vínculos de chat e do índice usam o mesmo ID. Ficaram as três tabelas documents, sections e message_documents. A baixa do único registro inativo já purgado ficou no audit. O acervo usa `ai/materials/{document_id}/original.ext` e o texto integral correspondente em `extracted.json`.

A alteração foi validada em rollback com anexos sintéticos, arquivo preservado após arquivar, controle de acesso e limpeza após a última referência. Aplicação conferida com 34 funções do SQL canônico. Passaram 68 testes do backend e três cenários do Electron. API e worker atualizados na VPS, saúde 200 e recurso sem sessão 401. Redis e os 19 containers dos outros projetos foram preservados.


## Contexto persistido da execução

Release `20261204-workflow-context-dc86a3d4e6d4`. O schema workflows foi aplicado com uma tabela de contexto e cinco funções. A validação em rollback confirmou duas etapas sucessivas, idempotência, recusa de contexto desatualizado, isolamento por ator e rejeição de um campo de parecer. O worker de operações aceita um job interno de Controle de Qualidade Documental para alimentar uma execução com fatos, achados e pendências curtas. A Sophia mantém a resposta no histórico da conversa.

Passaram 69 testes do backend. API e worker foram atualizados, com saúde 200, acesso privado conferido e Redis e os 19 containers alheios preservados. [Contrato de contexto](../database/supabase/workflows/readme.md).


## Andamento visível da Sophia

Release `20261204-nav-progress-a50cbc9f50e8`. O worker informa a etapa e a contagem de páginas concluídas. As consultas de status acordam no evento de progresso ou na conclusão. O Redis guarda o estado transitório de cada pedido. O Supabase conserva o resultado e o histórico.

A compilação do desktop, dois cenários do Electron, a suíte local do backend e o teste isolado no Redis passaram. API e worker atualizados, saúde 200 e acesso restrito conferidos. Redis e os outros 19 containers foram preservados.

## Parecer de qualidade documental

Release `20261204-nav-quality-d40777214c10`. A Sophia apresenta os achados por página, indica o campo afetado quando reconhecível e aponta a ação necessária. Um PDF sintético confirmou a inspeção e a indicação de rotação na resposta. A verificação da publicação confirmou saúde da API, acesso restrito e preservação do Redis e dos 19 containers de outros projetos.

## Preparação de documentos

Release `20261204-document-preparation-4574d1d882a1`. O parecer prioriza legibilidade e achados visuais. O subagente agrupa, separa, gira e nomeia PDFs para envio. O chat permite baixar ou guardar cada resultado com o serviço comum de envio de documentos. O volume privado guarda os arquivos preparados por tempo limitado.

Um lote fictício confirmou a separação e a rotação na imagem da VPS. Foram conferidas as consultas de autorização usando IDs fictícios, a saúde da API e a preservação do Redis e dos 19 containers alheios. Os testes locais cobriram a confirmação do envio, a repetição com o mesmo ID e a limpeza ao excluir a conversa.

Release `20261204-document-cpf-3a737f63f6c4`. O backend reutiliza a normalização do CPF informado e aplica a máscara ao nome dos novos PDFs. O nome continua armazenado no campo existente. A suíte do backend, o cenário do Electron e a saúde da API na VPS foram verificados.

Release `20261204-prepared-send-bd1079228a9d`. A Sophia apresenta o destino do lote preparado e interpreta a confirmação no contexto da oferta. O chat e a ação individual de guardar usam a mesma rotina de envio ao acervo pessoal. O teste do modelo usou metadados fictícios e envio simulado. O Electron confirmou a atualização das ações do lote. Saúde e acesso restrito da API foram conferidos na VPS.

Release `20261204-prepared-batch-1bc031965a80`. Essa revisão introduziu a operação compartilhada de envio em lote. Os testes confirmaram uma chamada para o lote, nova tentativa sem duplicação e preservação do download dos PDFs individuais. A API e o worker passaram na verificação da VPS.

Release `20261204-prepared-conversation-9753a46afea9`. Na interface da Sophia, a confirmação por mensagem envia o lote inteiro ao acervo pessoal. A lista exibe os PDFs para download. O teste no Electron confirmou o fluxo, e a API e o worker passaram na verificação da VPS.

Release `20261204-document-recovery-105f11e9ab5f`. Se a leitura automática falhar, o preparo pode continuar com o PDF original autorizado. A leitura faz uma nova tentativa em falha transitória. O PDF fica disponível para continuar após a resposta sobre o CPF. Uma execução com o modelo, PDF fictício e falha de leitura simulada confirmou a pergunta pelo CPF e a preparação no turno seguinte. A API e o worker passaram na verificação da VPS.

Release `20261204-client-documents-55ac335cfc37`. A consulta autenticada do acervo pessoal por CPF atende Clientes e a Sophia. A verificação em leitura confirmou os seis PDFs do lote, a correspondência dos metadados no Backblaze e a ausência de resultados para uma conta alheia. O desktop foi validado com um PDF fictício de duas páginas, incluindo prévia, navegação e download. A API e o worker passaram na verificação da VPS.

Release `20261204-document-purpose-705e8c874461`. A Sophia distingue o preparo para um cliente, a intenção de guardar documentos pessoais e a proposta de conhecimento. Um lote preparado para cliente fica impedido de seguir para documentos pessoais.

Release `20261204-document-language-c788e64bd2dc`. A Sophia descreve o resultado em linguagem de escritório e esclarece de quem são os documentos quando o pedido é ambíguo. Três pedidos fictícios confirmaram as respostas do modelo, incluindo preparo para cliente e confirmação para guardar um documento pessoal. A API e o worker passaram na verificação da VPS.

Release `20261204-nav-terminology-108fea733694`. As respostas da Sophia usam os mesmos termos para explicar as ações, esclarecer a intenção e pedir confirmação. A revisão foi validada com cinco pedidos fictícios e com os serviços da VPS em execução.

Release `20261204-nav-chat-attachments-b8276793ee99`. Retira as ferramentas e as rotas de gravação de anexos para o colaborador. A Sophia interpreta a finalidade pelo contexto. A revisão foi validada no modelo, na API e no Electron, incluindo a consulta a arquivos já guardados e a lista de PDFs preparados.

Release atual `20261204-nav-training-search-a9a444b6cdba`. A Sophia busca treinamentos ativos e publicados por título parcial e termos do conteúdo, com tolerância a letras vizinhas trocadas. A leitura de treinamentos e habilidades usa parâmetros estruturados. O catálogo real foi consultado em modo somente leitura e o modelo foi validado com material fictício.
