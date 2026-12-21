# Supabase central

## Agentes

O [schema `agents`](agents/readme.md) guarda a ficha de cada agente, suas ferramentas e o que elas acessam. Foi aplicado em 20/12/2026 e é sincronizado pelo worker a partir do código.

## Conversas

O [schema `messaging`](messaging/readme.md) reúne canais, contatos, conversas, mensagens e chamados. Filas e etapas alimentam as abas Atendimento, Financeiro, RH e Comercial. A primeira versão usa um provedor simulado, com 100 conversas e 20 mensagens por página, e contagens agrupadas no banco.

## Tarefas

O [schema `tasks`](tasks/readme.md) guarda as tarefas dos processos e os acompanhantes. Foi aplicado em 21/12/2026.

## Peças

O [schema `judiciary`](judiciary/readme.md) guarda tribunais, subseções, cidades atendidas, especialidade da perícia e jurisprudência, e o [schema `inss`](inss/readme.md), as agências. Foram aplicados em 21/12/2026.

O [schema `pleadings`](pleadings/readme.md) descreve tipos de peça com DOCX base único, assinaturas, treinamentos usados, gerações, rascunhos e pendências. Foi aplicado em 18/12/2026.

## Privacidade

O [schema proposto de privacidade](privacy/readme.md) descreve a guarda de acessos com consulta administrativa, versões do aviso e ciência dos colaboradores. O desenho está em descoberta e ainda não foi aplicado.

## Contexto do cliente

O schema [context](context/readme.md) foi aplicado em 08/12/2026: demandas da pessoa (cada assunto, que pode virar processo), movimentações (atendimentos, visitas, ligações, análises) e ligações de movimentações e documentos às demandas, com leitura em camadas para os agentes. A integração com a Sophia e a tela vem em seguida.

## Conversas da Sophia

Em 01/12/2026, o schema [sophia](sophia/readme.md) foi aplicado em transação: duas tabelas de conversas/mensagens, duas funções e seis triggers. Tabelas seguem status e metadados universais; movimentações geram audit. RLS habilitada, sem grants de leitura direta aos clientes. O backend consulta o dono autenticado. Nenhuma estrutura de schema gerenciado foi alterada; os grants do executor no Vault estao descritos abaixo. Os SQLs não contêm dados de usuários.

## Revisão atual: começar por `users`

Em 30/11/2026, o schema [users](users/readme.md) foi recriado em transação no Supabase PostgreSQL 17.12, após autorização do usuário e validação local dos SQLs. A pasta contém os sete scripts de criação e o descritivo da estrutura conferida: onze tabelas; a revisão de 02/12 acrescenta a gestão administrativa, totalizando 28 funções, 31 triggers e uma view privada. A conta Auth foi preservada e o perfil administrador solicitado foi configurado. A RPC do próprio perfil já atende o pós-login; as tabelas continuam privadas. Não foram migrados os dados antigos de `users` nem mantidas cópias de seus registros. Geo também foi implantado com 27 UFs, 5.571 cidades e a FK no cadastro, conforme [seu descritivo](geo/readme.md). A gestão inicial exige admin ativo e registra movimentações de users.users em audit; permissoes de RH/gestores e demais coberturas seguem pendentes; a função legada `public.count_records` foi preservada, mas depende das views antigas removidas e precisa de revisão própria.

O schema [audit](audit/readme.md) possui regras próprias para eventos automáticos imutáveis de movimentações, erros de banco/backend/frontend, integrações e gastos por aplicação/funcionalidade. A base inicial `audit.events` foi aplicada em 01/12/2026 para movimentações de secrets, com oito colunas e proteção de imutabilidade. A cobertura geral de outros domínios, erros e gastos permanece pendente. Não recebe o bloco de edição/inativação das tabelas de negócio; não permite CRUD manual ou exclusão dos eventos, nem por admin. Cada exclusão física concluída na origem deve gerar evento em audit. Ver também [exclusão e auditoria](../../plans/exclusao-e-log-de-movimentacoes.md).

## Integrações e Vault

O [descritivo de integrações](integrations/readme.md) documenta uma única tabela de metadados para as secrets: ID compartilhado com o Vault, nome e campos universais de estado/autoria. Os valores continuam somente no Vault. A criação dos sete SQLs estruturais foi autorizada em 01/12/2026 e validada em PostgreSQL 18 local, com Vault representado apenas pela identidade. A estrutura foi aplicada por `psql` no Supabase PostgreSQL 17.12 e conferida em `2026-12-01T12:30:53.809346Z`: nove colunas, quatro FKs, três checks, dois triggers e RLS, sem registros ou acesso direto de clientes. A página Configurações → Integrações está conectada às seis RPCs administrativas, com audit automático e metadados filtrados; valores permanecem no Vault.

## Geo e referência pública

A carga inicial de geo foi autorizada pelo usuário e usa somente o catálogo original do IBGE. O arquivo `07_geo_reference_data.sql` contém esses cadastros públicos, com códigos únicos e atualização que preserva UUIDs e inativações. Não contém CEPs nem dados pessoais. A consulta de CEP da aplicação usará ViaCEP sob demanda; a interface e a exposição de geo na Data API ainda não foram configuradas.

## Formato dos SQLs

Scripts objetivos e legíveis de criação para uma base vazia com pré-requisitos declarados, separados por schema e categoria:

```text
<schema>/
├── readme.md
├── 01_<schema>_tables.sql
├── 02_<schema>_views.sql
├── 03_<schema>_functions.sql
├── 04_<schema>_triggers.sql
├── 05_<schema>_rls.sql
├── 06_<schema>_grants.sql
└── 07_<schema>_reference_data.sql
```

Durante descoberta, criar somente o descritivo Markdown. Os sete SQLs entram depois da revisão; categoria sem objetos pode conter um comentário objetivo. Não antecipar views, funções ou dados de referência sem necessidade.

Funções e RPCs ficam em `functions`; tabelas, tipos, sequências, índices e constraints em `tables`; RLS e políticas em `rls`; privilégios em `grants`. Dependências de instalação entre schemas e categorias devem ser declaradas: numeração por categoria não garante ordem completa de execução.

Não incluir cabeçalhos e configurações de `pg_dump`, proprietários do ambiente original, dados pessoais, segredos ou permissões amplas copiadas. Scripts de criação não são migrations, atualização automática de banco existente ou promessa de reexecução idempotente. Estado proposto, aprovado e conferido no banco devem ser identificados no documento.

## Extração antiga de `public`

A pasta `public` preserva o material extraído em 27/11/2026. Ele documenta apenas aquele schema observado naquela data; não é o padrão de apresentação dos novos SQLs nem comprova o estado remoto atual.

A extração anterior não incluiu os schemas gerenciados `auth`, `storage` e `vault`. Não contém dados de usuários ou conteúdo do Vault. Os arquivos antigos ainda não foram reformatados ou removidos nesta revisão.

O exportador legado `npm run db:snapshot -- supabase` usa `pg_dump`, cobre somente `public` e grava nas pastas atuais. Não o executar como rotina sobre scripts revisados, pois pode substituí-los por dumps. A adaptação do exportador será tratada separadamente.

## Acesso

O aplicativo usa configuração pública e a sessão do colaborador. Conexões privilegiadas e credenciais de administração não entram no aplicativo distribuído. Expor schemas personalizados na API exige decisão explícita, RLS e grants apropriados; criar `users` não amplia automaticamente seu acesso.

Antes de alterar banco ou scripts, seguir a [skill do repositório](../../skills/edict-database-mirrors/SKILL.md).

Em `2026-12-01T13:49:06.073467Z`, a revisão de integrações foi conferida com uma view privada de quatro metadados, nove funções e três triggers. A listagem antiga sem limite foi substituída por consulta com cursor de até 100 registros; filtros consultam até 50 opções por chamada. As seis RPCs validam admin ativo; não há acesso direto à view ou aos valores salvos.

Revisão de cadastro em conjunto conferida em `2026-12-01T15:38:01.156883Z`: integrations possui duas tabelas (cadastro de integrações e secrets vinculadas), dez funções, seis triggers, uma view de seis metadados e sete RPCs administrativas. A criação do conjunto é atômica e não armazena referências em JSON. Credenciais anteriores foram preservadas.


## Papel tecnico do backend

O executor do backend (hoje no Docker local; antes na VPS) usa edict_backend, criado apos autorizacao explicita em 01/12/2026. Treze politicas RLS e grants por colunas/operacoes foram conferidos em users, integrations, sophia e audit, com leitura delimitada da view Vault. Sem privilegios administrativos, hard delete ou leitura/alteracao/exclusao de audit; sem novos acessos diretos para clientes. A estrutura das tabelas e os dados foram preservados. Provisionar esse papel global antes das categorias 05/06 em uma base nova. [Escopo aplicado](../../application/14-ambiente-backend-local.md).
