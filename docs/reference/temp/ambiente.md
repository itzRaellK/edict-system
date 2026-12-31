# Caminhos de execução e ambiente local

## Como a aplicação chega ao banco

| Caminho | Exemplo | Componentes |
| --- | --- | --- |
| Data API do Supabase | Editar um usuário, listar leads, abrir Meu perfil | Renderer React → `window.edict` no preload → IPC no processo principal Electron → cliente Supabase com a sessão → views, tabelas ou funções do domínio |
| API local | Abrir uma conversa de WhatsApp, consultar uma peça, ligar um pod | Renderer → preload → Electron principal com bearer da pessoa → Fastify em `127.0.0.1:3100` → serviço de domínio → banco ou provedor |
| Processamento assíncrono | Enviar WhatsApp, gerar uma peça, responder pela Sophia | API → BullMQ no Redis → worker → banco, provedor ou arquivos → retorno ou atualização de leitura pela interface |
| SQLite por conta | Operações do IPC de rascunho local | Renderer quando houver consumidor → preload → Electron principal → worker thread do SQLite no diretório da conta |

O [launcher do desktop](../../../edict-desktop-app/scripts/backend-local.mjs) acompanha `/health/live`. Quando precisa iniciar os serviços, sobe o Compose de tratamento primeiro e depois o Compose do backend, e publica o estado para o Electron. [BackendConnection](../../../edict-desktop-app/electron/backend-connection.cts) aguarda o estado do launcher para liberar o transporte configurado. O [preload](../../../edict-desktop-app/electron/preload.cjs) expõe o contrato de IPC, e o [processo principal](../../../edict-desktop-app/electron/main.cts) valida a origem da chamada.

## Onde cada componente roda

| Componente | Responsabilidade |
| --- | --- |
| Supabase PostgreSQL | Schemas compartilhados da aplicação, views, funções, RLS, FKs, grants e triggers. É externo aos containers locais. |
| Supabase Auth | Autentica a conta. `users.users.auth_user_id` liga a identidade ao cadastro Edict. |
| Supabase Vault | Mantém valores de credenciais. `integrations.secrets` guarda metadados e o backend usa acesso privado. |
| Container `api` | Fastify, API local, integração de serviços e ponto de entrada do webhook autorizado. Resolve o ator e usa o papel técnico `edict_backend` para a conexão com o Supabase. |
| Container `worker` | Consome filas e executa Sophia, documentos, mensageria, Peças e manutenção. Usa a mesma imagem base da API e a conexão restrita com o Supabase. |
| Container `redis` | BullMQ com AOF e estado operacional compartilhado, como presença. |
| Serviço `editor` | ONLYOFFICE para a edição Word de Peças. O Compose prevê `127.0.0.1:3101` e troca de arquivos e callbacks com a API. |
| Container `ocr` | OCR do Compose de tratamento, na rede privada `edict-treatment`, sem porta publicada no host pelo arquivo de Compose. |
| Backblaze B2 e volume de documentos | Objetos de acervo no B2 e material transitório no volume compartilhado da API e do worker, conforme o fluxo documental. |
| Electron | Interface React, preload, processo principal e SQLite local. Roda na máquina da pessoa, fora do Compose. |

[Compose do backend](../../../edict-backend/compose.yaml) · [Compose de tratamento](../../../edict-backend/treatment/compose.yaml) · [Inicialização da API](../../../edict-backend/src/api.ts) · [Worker e filas](../../../edict-backend/src/worker.ts) · [Ambiente oficial](../../application/14-ambiente-backend-local.md)

## Autorização no caminho atual

- **Electron → Supabase.** A sessão do Supabase acompanha a Data API. A checagem acontece nas views, RLS e funções, de acordo com os grants. O código da ponte valida os dados das chamadas e escolhe o caminho previsto para cada operação.
- **Electron → API.** A API valida a identidade e resolve o ator no banco. `withSession` atribui a identidade Auth à transação em consultas feitas como a pessoa. Rotas técnicas e funções com privilégios próprios aplicam seu contrato em cada serviço. [Autenticação da API](../../../edict-backend/src/auth.ts) · [Sessão no banco](../../../edict-backend/src/record-management.ts)
- **Worker.** Um job de pessoa leva as referências do contexto de execução. Jobs de sistema, manutenção e provedor seguem o contrato técnico de cada domínio. [Worker](../../../edict-backend/src/worker.ts)

## Verificação local de 31/12/2026

- Docker mostrou os containers `api`, `worker`, `redis` e `ocr` em execução. `api`, `redis` e `ocr` estavam `healthy`. O serviço `worker` não tem healthcheck próprio no Compose.
- `GET /health/live` em `127.0.0.1:3100` retornou HTTP 200. É a verificação de liveness. O estado da sessão e os fluxos de negócio exigem verificações próprias.
- Nenhum container `editor` apareceu na listagem dos projetos Edict, e a porta local `3101` recusou a conexão naquele momento.
- A conferência foi somente leitura. Não houve login de usuário, uso de credenciais, consulta de negócio no Supabase nem alteração no ambiente.
