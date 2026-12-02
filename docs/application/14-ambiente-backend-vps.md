# Ambiente do backend na VPS

Implantado e conferido em 01/12/2026. Escopo aprovado: somente next-backend, sem alterar domínio, DNS, proxy, firewall ou recursos existentes de outros projetos.

## Instalação privada

Diretório: /opt/next-backend. O apontamento current identifica a release 0bd1fd24c47c em releases/. Imagem next-backend:0bd1fd24c47c, também identificada como next-backend:local.

Projeto Compose next-backend, com next-backend-api-1, next-backend-worker-1 e next-backend-redis-1. Rede própria next-backend_default; volumes next-backend_documents e next-backend_redis-data.

API publicada somente em 127.0.0.1:3100. Redis e worker sem portas publicadas. Não há labels Traefik, conexão às redes dos outros projetos ou URL pública. O serviço executa integrações/filas sem domínio. O desktop desta estação foi conectado à VPS por um túnel SSH local: 127.0.0.1:13100 encaminha para 127.0.0.1:3100 da VPS. npm run dev/npm start gerenciam o túnel em paralelo à abertura do Electron. Chamadas da Nav aguardam a confirmação de disponibilidade antes de enviar a sessão. O Docker local na porta 3100 permanece independente.

O arquivo privado current/.env.local tem permissão 600 e contém somente SUPABASE_URL, SUPABASE_DATABASE_CONNECTION_STRING e SUPABASE_PUBLISHABLE_KEY. A conexão usa o papel técnico restrito; a conexão administrativa do desenvolvimento não foi transferida. Credenciais não entram na imagem, artefato de código ou Git.

## Operação

Usar explicitamente o projeto e o arquivo do Next:

```sh
docker compose --project-name next-backend -f /opt/next-backend/current/compose.yaml ps
docker compose --project-name next-backend -f /opt/next-backend/current/compose.yaml logs --tail 80 api worker
curl --fail http://127.0.0.1:3100/health/live
```

Atualizações devem verificar o projeto/porta, preparar imagem própria e preservar volumes. Não usar prune global, reiniciar o Docker ou executar comandos Compose dos outros projetos.

ops/compose.redis.yaml permite iniciar apenas a infraestrutura sem credenciais. A implantação completa usa compose.yaml; a entrada no Compose completo preservou o container Redis já criado. Não executar down -v: os volumes contêm estado persistente.

## Papel técnico no Supabase

next_backend é um LOGIN de serviço, separado dos papéis dos colaboradores. Criado após autorização explícita, sem superusuário, BYPASSRLS, criação de banco/papéis, herança ou replicação. Limite de 12 conexões; statement_timeout de 5 segundos; idle_in_transaction_session_timeout de 30 segundos.

| Destino | Acesso concedido |
| --- | --- |
| users.users | SELECT de id, auth_user_id, name, role_id, status |
| users.roles / users.permissions | SELECT de id, code, status |
| users.role_permissions | SELECT de role_id, permission_id, status |
| integrations.secrets | SELECT de id, name, status, integration_id |
| integrations.integrations | SELECT de id, status |
| vault.decrypted_secrets | SELECT de id/decrypted_secret e EXECUTE do auxiliar de decriptação usado pela view |
| nav.conversations / nav.messages | SELECT, INSERT, UPDATE; sem DELETE |
| audit.events | INSERT das colunas de evento, limitado às origens backend/nav_runs e backend/document_uploads |
| Auxiliares | EXECUTE em users.current_actor_id, users.set_record_metadata e nav.log_movement |

USAGE somente nos schemas envolvidos. Treze políticas RLS exclusivas do papel técnico permitem essas operações. O serviço pode acessar as conversas no banco; a API continua verificando sessão/permissão e filtrando owner_id. Não há ACL configurável por registro nem grants novos aos clientes anon/authenticated/service_role.

Confirmado que o executor não tem hard delete, SELECT/UPDATE/DELETE de audit ou leitura do e-mail pessoal. Metadados universais e triggers permanecem ativos. O acesso ao Vault foi autorizado explicitamente; somente grants de leitura/execução, sem mudanças em suas estruturas ou valores.

Os SQLs por schema refletem políticas e grants conferidos. Pré-requisito para base nova: provisionar o papel next_backend antes de aplicar as categorias de RLS/grants de users, integrations, audit e nav. Senha e habilitação de LOGIN são provisionamento privado, não reference data ou SQL com credenciais.

## Evidências

- Imagem compilada na própria VPS e módulos carregados como usuário sem privilégios; nenhuma variável/arquivo de credenciais embutido.
- API com health/live 200 e acesso sem sessão recusado com 401.
- Worker ativo na fila; um agendamento técnico de limpeza registrado; volume de documentos gravável.
- Redis saudável, AOF ativo e sem porta pública.
- Três chamadas reais Terra no ambiente do worker validaram contrato, histórico canônico, contexto separado, idempotência, dono, metadados, inativação e INSERT de eventos de execução em audit.
- Todas as escritas do diagnóstico foram revertidas na transação externa; nenhum chat fictício ou evento diagnóstico permaneceu no banco.
- Os 19 containers anteriores mantiveram IDs, imagens, estados, início/restarts e portas. Suas imagens/tags, redes e volumes foram preservados. Apenas os três serviços, rede e dois volumes do Next foram acrescentados.

O login real pelo desktop e a leitura autenticada de conversas foram validados pelo túnel, sem mensagens fictícias no banco. Tokens não apareceram no armazenamento do renderer. O inicializador start abriu o SSH e o Electron e encerrou seus processos corretamente no Windows. Não houve benchmark para 200 usuários ou exposição pública da API.


## Tunel do desktop nesta estacao

O destino comum fica em next-desktop-app/shared/backend.ts. Os inicializadores usam scripts/backend-tunnel.mjs; o perfil externo ~/.ssh/next-backend.conf referencia a chave existente, sem alterar a configuracao SSH global. Exemplo sem credenciais em scripts/backend-tunnel.ssh.example.

Conexao exclusiva por inicializador: porta 13100 ocupada gera erro e preserva o processo existente. SSH usa BatchMode, StrictHostKeyChecking e ExitOnForwardFailure. Falha/aborto fecha somente o processo criado; o encerramento espera o evento close, inclusive no Windows. Nao ha fallback ao Docker local. Em queda posterior do SSH, reiniciar o Next restabelece o tunel.

O modo dev prepara compilacao/Vite e SSH em paralelo, abrindo a janela sem aguardar a rede. Falha local encerra os recursos criados; falha no SSH mantem a interface aberta e impede chamadas da Nav. Um marcador por execucao em .cache/backend-connections confirma health/live ao processo principal, sem credenciais; estado invalido/ausente/interrompido ou espera superior a 15 segundos recusa a chamada. O encerramento remove apenas seu marcador e seus processos. Uma instancia de desenvolvimento ja aberta foi preservada quando a porta 1420 estava ocupada. Reabrir a instancia e necessario para usar a nova ponte compilada.

Build e 36 testes de nucleo passaram; tres cenarios Electron confirmaram login, conversas e recuperacao de historico com transporte simulado. Separadamente, o tunel e o login/leitura de conversas reais pela VPS foram validados. Nenhuma senha ou token foi impresso, e nenhum chat diagnostico foi criado nessa verificacao do desktop.

Revisao de desempenho de 01/12/2026: Vite bundledDev habilitado apenas em desenvolvimento. A medicao de aproximadamente 1,4 segundo correspondia a renderizacao (ready-to-show), sem confirmar visibilidade nativa; o backend conectou em cerca de 2 segundos em paralelo. O teste de desenvolvimento confirmou estilos e Fast Refresh preservando o texto digitado. Nenhuma configuracao da VPS foi alterada nessa otimizacao.

Correcao de 02/12/2026: Electron interativo usa windowsHide: false; a opcao true estava ocultando a janela ja renderizada no Windows. Teste do inicializador real confirma IsWindowVisible com perfil temporario, sem acessar o banco. Logs de rotina da inicializacao foram removidos; permanecem erros. Helpers SSH continuam ocultos e o acesso privado da VPS permanece igual.
