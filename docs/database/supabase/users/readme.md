# Schema `users` — estrutura inicial

## Revisão de Usuários de 31/12/2026

O espelho desta pasta foi revisado no repositório e validado por instalação limpa em PostgreSQL descartável. Em 31/12/2026, a revisão foi aplicada no Supabase PostgreSQL 17.12 por DDL transitório em uma transação, depois de um ensaio com rollback no próprio banco. Os 16 cadastros e o papel existente mantiveram IDs, vínculos, CPF e `updated_at`, o gênero preenchido passou para `gender_id` e a troca não gerou movimentações no audit. API e worker foram recriados com o código novo logo depois. O acompanhamento está no [plano do vertical slice](../../../plans/revisao-de-usuarios.md). As seções datadas abaixo registram o desenho anterior.

Conferido no Supabase depois da aplicação, em transação desfeita: colunas, constraints, índices, ordem dos triggers de `users.users`, corpo das 13 funções igual ao espelho, grants por coluna (`authenticated` lê só `id` e `updated_at` da tabela; `edict_backend` lê `id` e `status` de papéis) e `active_actor_id` privada. Com a identidade de um cadastro ativo, `current_actor_id()`, `get_my_profile()`, as listas e opções da ponte, o perfil pessoal (só o titular, gênero por ID), a recusa de CPF parcial, a escrita versionada por `updated_at` com uma movimentação por gravação e as 59 views de outros schemas que dependem de `session_access` funcionaram. A conexão real do `edict_backend` resolve o mesmo ator que a sessão e recusa identidade sem cadastro; o cadastro inativado perde ator, perfil e listas.

- São dez tabelas de negócio. `users.users.gender_id` referencia `users.gender_types.id`; `my_personal_profile` fornece `gender_id` e `gender_label` separadamente. O CPF é opcional e, quando preenchido, tem 11 dígitos.
- Papéis têm UUID, nome e descrição, com os metadados comuns. O perfil devolve `role.id` e `role.name`. O ator da API e do worker leva `id`, `authId` e `name`. O estado do papel participa da validação ao escolher uma referência. Sessão é a identidade Auth vinculada a um cadastro ativo.
- Edição de usuários pelo desktop filtra pelo `updated_at` lido e envia apenas os campos alterados. O banco limpa as flags de gestão e liderança ao mudar unidade e a flag de liderança ao mudar setor. A atribuição na nova lotação é feita em uma gravação subsequente. `user_change_audit` registra a foto depois do preenchimento dos metadados.
- As views de opções usam `active` e `inactive` como valores técnicos. O renderer exibe os rótulos. O perfil pessoal mantém leitura e escrita restritas ao titular, com grants por coluna na view.

### Instalação limpa deste recorte

Pré-requisitos: `auth.users`, `auth.uid()`, `gen_random_uuid()` e os papéis `anon`, `authenticated`, `service_role` e `edict_backend`. Para instalar `users` com as suas dependências em uma base vazia, execute na ordem abaixo. Complete os demais objetos de `geo` e `audit` na instalação desses domínios.

1. `users/01_users_tables.sql`, `geo/01_geo_tables.sql` e `audit/01_audit_tables.sql`. A categoria de tabelas de `geo` adiciona a FK da cidade do usuário.
2. `users/03_users_functions.sql`, `users/02_users_views.sql` e `audit/03_audit_functions.sql`. As funções que consultam o diretório são resolvidas quando chamadas, após a instalação das views.
3. `users/04_users_triggers.sql`, `users/05_users_rls.sql`, `users/06_users_grants.sql` e `users/07_users_reference_data.sql`.

Os verificadores `check-users.mjs`, `check-catalogs.mjs` e `check-settings-policy.mjs` em `edict-desktop-app/tests/database` usam essa ordem em bancos descartáveis, com identidades e registros fictícios. Os espelhos são scripts de criação. O SQL de atualização da instância existente é transitório.

## Histórico do schema

> **Permissões (31/12/2026).** Vigente: desde 05/12/2026 não há permissões por papel. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui, e a única checagem é `users.require_session()` / `users.session_access`. Em revisão: o modelo novo, em que papéis recebem permissões e `admin` é um papel como os outros, está no [plano de permissões e papéis](../../../plans/permissoes-e-papeis.md) e especificado na seção [Permissões e papéis — proposta de 31/12/2026](#permissões-e-papéis--proposta-de-31122026). As seções com data anterior que falam de permissões, `is_admin()`, `settings_access` ou admin com acesso automático descrevem desenhos já removidos.

Data: 30/11/2026. Estado: schema `users` recriado em transação no Supabase PostgreSQL 17.12, após autorização do usuário. Aplicação confirmada em `2026-11-30T15:15:37.399437Z` e estrutura conferida em `2026-11-30T15:16:14.206078Z`. Os sete SQLs de criação refletem a estrutura observada, com os limites operacionais descritos abaixo.

## Como vamos trabalhar

O usuário apresenta as necessidades; avaliamos as consequências e validamos um assunto por vez. Após a revisão, o usuário autorizou excluir o schema remoto `users` atual e reconstruí-lo. A autorização não inclui remover objetos de outros schemas. Os SQLs abaixo implementam a estrutura inicial; permissões operacionais, geo e audit permanecem nos limites descritos a seguir.

## Estrutura aplicada e limites

- Onze tabelas, 23 funções, 31 triggers, doze views (onze projeções de leitura e settings_access privada), RLS habilitada e sete arquivos organizados por categoria. Gestão administrativa acrescentada em 02/12/2026. O primeiro perfil administrador solicitado foi configurado no banco; seus registros não são versionados.
- Todas as tabelas mantêm estado, criação, atualização e inativação com data e autoria. O banco define os metadados; valores de autoria enviados livremente na gravação não são aceitos como identidade do executor.
- Nome limitado a 120 caracteres, dois e-mails e um celular. Campos pessoais sem obrigatoriedade confirmada permanecem opcionais. Gênero usa o catálogo de tipos. Vestuário, bancos e tipos de Pix continuam sem catálogo.
- Unidades/setores/cargos/contratos não têm coluna code. Códigos técnicos de papéis e permissões são internos e únicos em todos os estados. CPF e chave Pix ainda não recebem unicidade, pois sua regra não foi fechada. E-mail corporativo é único entre usuários ativos; `auth_user_id` permanece globalmente único.
- Salários preservam valor e moeda e permitem somente um registro ativo por usuário. A troca deve inativar o anterior e inserir o novo na mesma transação; ainda não existe RPC operacional de alteração salarial.
- Pix exige usuário e conta pertencente ao mesmo usuário, por FK composta. Não há array nem indicador de conta/chave principal.
- `city_id` é `uuid` opcional com FK para `geo.cities.id`, criada na implantação de geo em 30/11/2026. O catálogo possui 27 UFs e 5.571 cidades da base municipal oficial do IBGE; a relação é completada por `01_geo_tables.sql`, depois de instalar a base de `users`.
- O primeiro perfil foi vinculado à conta Auth existente, com unidade, setor e papel `admin` ativos, conforme solicitado. Dados pessoais e IDs dessa configuração não entram nos scripts de criação.
- RLS permanece habilitada sem políticas permissivas e sem acesso direto às tabelas para clientes. `authenticated` recebe USAGE no schema e EXECUTE na RPC `users.get_my_profile()` e nas sete RPCs de gestão descritas abaixo, que exigem admin ativo. Essa função SECURITY DEFINER usa `search_path` fixo, resolve `auth.uid()` sem parâmetros e retorna apenas o contexto de um usuário e papel ativos. Chamadas anônimas são recusadas. O desktop já usa essa RPC antes de abrir Início; telas de RH, gestores e TI continuam pendentes.
- **Escrita direta (06/12/2026, decisão do usuário):** sem RPC de CRUD. Criar, editar, inativar/reativar e excluir `users.users` e os catálogos (`sectors`, `units`, `job_positions`, `contract_types`, `roles`) são `INSERT`/`UPDATE`/`DELETE` direto, por qualquer usuário logado e ativo (RLS com `users.current_actor_id()`). Grants por coluna: `users.users` aceita só os dez campos do cadastro inicial e `status`; catálogos aceitam `name`, `description` e `status` (o `code` de papéis é gerado no banco). Validações: CHECKs da tabela (inclusive nome até 120 e descrição até 4096 nos catálogos) e triggers `users.check_user` (formato do e-mail, e-mail igual ao da conta de login, reativação só com unidade/setor/papel ativos) e `users.require_active_references` (referência escolhida ou trocada precisa estar ativa; trigger comum a todos os schemas). Campos universais por `set_record_metadata`, audit pelos triggers. FKs RESTRICT continuam bloqueando a exclusão de registros em uso (`23503`). As linhas abaixo que citam RPCs e funções de escrita são históricas.
- Exclusão física (revisão de 05/12/2026, substituída pela escrita direta em 06/12/2026): o `DELETE` é direto, por qualquer usuário ativo. Não há trigger de guarda nem proteção do papel admin/último admin. Tabelas sem função de exclusão (bank_accounts, pix, salaries) não são excluídas. FKs RESTRICT são preservadas.
- Triggers de metadados e auditoria são distintos. users.users registra criação/edição/inativação/reativação/exclusão em audit.events sem copiar dados pessoais; a cobertura das outras tabelas continua pendente.

### Funções aplicadas

| Função | Responsabilidade |
| --- | --- |
| `users.current_actor_id()` | Resolver o usuário ativo pelo identificador de `auth.uid()` |
| `users.set_record_metadata()` | Preencher e preservar criação, atualização e inativação; usada por trigger |
| `users.get_my_profile()` | Retornar somente o contexto do próprio perfil ativo, com unidade, setor e papel; sem dados financeiros. Passa a devolver as permissões com a proposta de 31/12/2026 |

As funções têm `search_path` fixo. `users.get_my_profile()` e as sete RPCs administrativas descritas no recorte de gestão são executáveis por clientes autenticados; as auxiliares permanecem internas. Em operações de instalação sem identidade de sessão, a autoria humana pode ficar nula, conforme a regra já documentada para bootstrap e sistema.

### Recriação e conferência no Supabase

O schema `users` foi substituído pela estrutura nova e vazia na transação autorizada. Os dados antigos não foram migrados nem mantidos em cópia local. O usuário recusou a preservação dos registros anteriores; o arquivo temporário de recuperação criado nesta operação e sua pasta foram removidos.

Antes do commit, foi executado um ensaio com rollback. A operação definitiva verificou a preservação das definições, privilégios e identidade dos objetos externos; os triggers internos de integridade pertencentes às FKs do próprio `users` foram reconstruídos conforme necessário. A conta existente em `auth.users` foi preservada.

Após o commit, foram conferidos: onze tabelas vazias; quatro funções com `search_path` fixo; 22 triggers; 77 campos universais; RLS em todas as tabelas; ausência de privilégios de tabela/schema/função para `anon`, `authenticated` e `service_role`; tipos e limites dos campos críticos; índices de salário ativo/e-mail; FKs de Pix. Nenhuma view foi criada. Depois dessa entrega, geo foi implantado com a base oficial e a FK de cidade foi validada; essa conferência antecedeu a implantação de audit. A cobertura atual de users.users está descrita no recorte de 02/12 abaixo.

Dependência legada identificada: `public.count_records(text,jsonb)` foi preservada sem alteração, mas seu corpo referencia views antigas removidas de `users`, como `profile_details` e `unit_list`. Essa função não é compatível com a estrutura nova e deve ser adaptada ou removida em tarefa própria autorizada para `public`. Não foram criadas views de compatibilidade nem modificados outros schemas para mantê-la funcionando.

### Integração do próprio perfil

Em 30/11/2026, a leitura via RPC e o primeiro perfil administrador foram configurados e conferidos no Supabase. O schema `users` já estava na lista de schemas expostos; não foi alterada a exposição de outros schemas. As tabelas seguem privadas. A RPC não aceita ID de usuário como argumento, não retorna dados financeiros e não oferece escrita.

A validação remota confirmou: perfil da própria sessão visível para `authenticated`; perfil de identidade sem vínculo retorna nulo; usuário ou papel inativos retornam nulo; leitura direta de `users.users` continua negada; `anon` não executa a RPC. As alterações usadas nos testes de inativação foram revertidas com rollback e o perfil permaneceu ativo. O endpoint anônimo foi recusado com HTTP 401 / código 42501. Conferência concluída em `2026-11-30T18:01:32.969716Z`.

### Validação local concluída

Os sete arquivos foram executados em uma transação sobre PostgreSQL 18 temporário, com schemas/roles fictícios locais representando somente as dependências mínimas de Supabase Auth. Não foram copiados registros reais. Foram conferidos: onze tabelas e 77 campos universais; RLS e ausência de privilégios de clientes; limite de nome; autoria não falsificável na gravação; preservação da criação; inativação e reativação; conflito de código na reativação; unicidade do salário ativo e preservação de valor/moeda anteriores; rejeição de Pix com conta de outro usuário; bloqueios de hard delete. O servidor e os arquivos temporários de teste foram removidos.

Esse teste não constitui validação dos fluxos reais de autenticação e gestão de usuários, geo ou audit. A conferência estrutural remota foi realizada separadamente, conforme registrado acima.

### Requisitos informados

- Schema próprio `users`, com informações pessoais, endereço, vestuário, salário, contas bancárias e Pix.
- Unidade, setor, papel, tipo de contrato e cargo em tabelas próprias, referenciadas pelo usuário.
- Setores e unidades independentes: nenhum vínculo restringe quais setores podem existir em cada unidade.
- Flags de gestor da unidade e líder do setor. A liderança de setor vale somente dentro da unidade do usuário, determinada pelo par `unit_id` + `sector_id`.
- Papéis configuráveis, com permissões atribuídas aos papéis. `admin` é um papel como os outros: pode tudo porque recebeu todas as permissões. A exclusão física exige a permissão `records.delete` (proposta de 31/12/2026).
- Todas as tabelas de negócio da aplicação, em qualquer banco e schema, seguem `status` (`active`/`inactive`), `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at` e `inactivated_by`. O conjunto inclui associações e históricos. O usuário definiu `audit` como schema próprio de eventos imutáveis, fora desse bloco de CRUD; não inventar outras exceções.
- Salários em tabela própria com histórico. Contas bancárias em `bank_accounts`; chaves Pix em `pix`, vinculadas ao usuário e à conta, com criação, atualização e inativação individuais.
- Movimentações, exclusões físicas, erros do banco/backend/frontend, resultados de integrações e gastos por aplicação/funcionalidade são registrados em `audit`, sem edição ou exclusão dos eventos.
- Base reutilizável para funções, RPCs e componentes, evitando tabelas e views sem necessidade concreta.
- SQLs legíveis de criação, separados nas sete categorias já adotadas. Primeiro revisar este documento; depois gerar SQL.

### Estrutura proposta

| Tabela                   | Finalidade                                                          |
| ------------------------ | ------------------------------------------------------------------- |
| `users.users`            | Cadastro, dados pessoais, endereço, vestuário, vínculos e liderança |
| `users.units`            | Unidades do escritório                                              |
| `users.sectors`          | Setores independentes das unidades                                  |
| `users.roles`            | Papéis, como `admin`; cada um recebe permissões                     |
| `users.permissions`      | Catálogo de permissões, copiado do código (proposta de 31/12/2026)  |
| `users.role_permissions` | Permissões atribuídas aos papéis                                    |
| `users.contract_types`   | Tipos de contrato                                                   |
| `users.job_positions`    | Cargos                                                              |
| `users.salaries`         | Salários do usuário, preservando os registros anteriores            |
| `users.bank_accounts` | Contas bancárias vinculadas ao usuário |
| `users.pix` | Chaves Pix vinculadas ao usuário e à conta bancária |

Chaves Pix ficam em tabela própria, sem array na conta bancária. Não criar associação que limite setores por unidade: o usuário referencia sua unidade e seu setor independentemente. A proposta tem um papel, uma unidade e um setor por usuário.

O schema [geo](../geo/readme.md) está implantado com a base oficial de UFs/cidades do IBGE. O fluxo definido para CEP usa ViaCEP sob demanda e encontra a cidade pelo código IBGE, sem importar uma base global de CEPs.

## Convenções de colunas

Proposta: nomes físicos em inglês, `snake_case`; descrições de interface em português. Usar `uuid` para identidades, `timestamptz` para instantes e `date` para datas civis. CPF, CEP, telefone, agência e conta são texto, preservando zeros. Valores monetários usam decimal exato, nunca ponto flutuante.

Todas as tabelas de negócio da aplicação compartilham os sete campos obrigatórios de estado, criação, atualização e inativação, incluindo todas as tabelas de `users`, salários, contas bancárias, associações de permissões e referências geográficas. O [contrato universal de arquitetura](../../../plans/exclusao-e-log-de-movimentacoes.md#padrão-universal-de-estado-autoria-e-exclusão-lógica) está confirmado. O schema [audit](../audit/readme.md) tem regras próprias de eventos imutáveis e não recebe esse bloco de CRUD. A tabela abaixo inclui também a identificação do registro, com tipos físicos propostos:

| Coluna           | Tipo proposto           | Regra e finalidade                                              |
| ---------------- | ----------------------- | --------------------------------------------------------------- |
| `id`             | `uuid`                  | PK estável; nunca reaproveitada após exclusão                   |
| `status`         | `text`                  | Obrigatório; somente `active` ou `inactive`; padrão `active`    |
| `created_at`     | `timestamptz`           | Obrigatório; definido pelo banco                                |
| `updated_at`     | `timestamptz`           | Obrigatório; atualizado pelo banco                              |
| `created_by`     | `uuid`, opcional        | FK para `users.users.id`; autor humano, quando aplicável        |
| `updated_by`     | `uuid`, opcional        | FK para `users.users.id`; último autor humano, quando aplicável |
| `inactivated_at` | `timestamptz`, opcional | Momento da inativação vigente                                   |
| `inactivated_by` | `uuid`, opcional        | FK para `users.users.id`; autor da inativação, quando aplicável |

`status` aceita somente `active` ou `inactive`. Inativar preenche `inactivated_at` e `inactivated_by`, atualiza `updated_at` e `updated_by` e preserva `created_at` e `created_by`. Reativar limpa os campos de inativação, atualiza os campos de última alteração e preserva os eventos anteriores em `audit`. Não substituir esse conjunto por `deleted_at` ou datas de negócio.

As FKs de autoria descritas no bloco são a proposta para os cadastros de negócio. Para essas FKs, recomenda-se `SET NULL` se o autor for fisicamente excluído; o retrato textual permanece no audit. Os eventos de audit possuem autoria e origem próprias, sem FKs dependentes dos registros operacionais. O primeiro admin e execuções de sistema podem não ter autor humano; não inventar um usuário para satisfazer uma FK. FKs de negócio têm regra própria abaixo.

O padrão é universal para as tabelas de negócio criadas pela aplicação, em qualquer banco ou schema, inclusive os futuros. `audit` é a exceção explicitamente definida pelo usuário: eventos automáticos, sem CRUD manual, inativação ou exclusão. Schemas gerenciados pelo Supabase, como `auth`, não são alterados por esta revisão.

## `users.users`

O bloco comum acima se aplica integralmente. Salários, contas bancárias e chaves Pix ficam nas tabelas relacionadas abaixo. O cadastro do usuário permanece o mesmo ao atualizar esses registros.

### Identidade e contato

| Coluna            | Tipo proposto  | Obrigatoriedade    | Descrição                                           |
| ----------------- | -------------- | ------------------ | --------------------------------------------------- |
| `auth_user_id`    | `uuid`         | Ao habilitar login | FK única para `auth.users.id`                       |
| `name`            | `varchar(120)` | Sim                | Nome completo, com limite de 120 caracteres         |
| `cpf`             | `text`         | A validar          | CPF do usuário                                      |
| `birth_date`      | `date`         | A validar          | Data de nascimento; campo proposto, ainda a validar |
| `gender`          | `text`         | Opcional           | Nome do tipo de gênero em `users.gender_types`      |
| `corporate_email` | `text`         | Para acesso        | E-mail corporativo utilizado no login               |
| `personal_email`  | `text`         | A validar          | E-mail pessoal de contato                           |
| `phone`           | `text`         | A validar          | Um único telefone celular                           |

O e-mail corporativo é o mesmo utilizado pela identidade no Supabase Auth. Uma alteração deve manter cadastro e autenticação consistentes; não são dois e-mails de acesso diferentes. O e-mail pessoal serve para contato pessoal.

`users.users` é o cadastro da aplicação; `auth.users` mantém a autenticação. Não armazenar senha, hash ou tokens no cadastro. A FK opcional antes de habilitar login ainda precisa de validação.

A proposta mantém `auth_user_id` único em todos os estados. Inativar o cadastro não exclui automaticamente a conta Auth; o serviço deve negar operações de usuários inativos.

### Endereço e vestuário

| Coluna               | Tipo proposto                | Descrição                               |
| -------------------- | ---------------------------- | --------------------------------------- |
| `postal_code`        | `text`                       | CEP usado na pesquisa do endereço       |
| `address`            | `text`                       | Endereço                                |
| `address_number`     | `text`                       | Número                                  |
| `address_complement` | `text`                       | Complemento                             |
| `neighborhood`       | `text`                       | Bairro                                  |
| `city_id` | `uuid`, opcional | FK para `geo.cities.id`, com exclusão de cidade referenciada bloqueada |
| `clothing_size`      | `text`                       | Tamanho de roupa; opções a validar      |

Na interface, usar “Endereço” e “Cidade”. O estado é obtido pela cidade vinculada em `geo`, sem duplicar a relação em campos independentes. A estrutura de `geo` e essa FK já foram aplicadas e conferidas.

Fluxo pretendido: digitar CEP, pesquisar os dados geográficos disponíveis, preencher o endereço e vincular a cidade encontrada, permitindo conferência e complemento pelo usuário. A consulta de exemplo ViaCEP → código IBGE → `geo.cities` foi validada; sua integração na interface e a exposição de geo na Data API ainda estão pendentes.

Não acrescentar campos de vestuário além do tamanho de roupa sem necessidade informada.

### Vínculos e liderança

| Coluna             | Tipo proposto | Obrigatoriedade proposta | Descrição                                                      |
| ------------------ | ------------- | ------------------------ | -------------------------------------------------------------- |
| `unit_id`          | `uuid`        | Para usuário ativo       | FK para `users.units.id`; unidade principal                    |
| `sector_id`        | `uuid`        | Para usuário ativo       | FK para `users.sectors.id`; setor principal                    |
| `role_id`          | `uuid`        | Para usuário ativo       | FK para `users.roles.id`; papel de autorização                 |
| `contract_type_id` | `uuid`        | A validar                | FK para `users.contract_types.id`                              |
| `job_position_id`  | `uuid`        | A validar                | FK para `users.job_positions.id`                               |
| `is_unit_manager`  | `boolean`     | Sim; padrão `false`      | É gestor da unidade de `unit_id`                               |
| `is_sector_leader` | `boolean`     | Sim; padrão `false`      | É líder do setor de `sector_id` dentro da unidade de `unit_id` |

Gestor, líder e cargo descrevem responsabilidades; não concedem permissões automaticamente. Integrar o setor TI também não torna alguém admin. Alterar papéis, liderança e vínculos exige autorização específica, inclusive quando o usuário pode editar seus contatos.

Confirmado pelo usuário em 30/11/2026: a liderança de setor é local à unidade do usuário. O escopo é o par `unit_id` + `sector_id`; a flag não confere liderança sobre o mesmo setor em outras unidades. Isso não exige tabela de associação unidade–setor nem restringe quais setores podem existir em cada unidade. Quantidade de líderes por par e gestores por unidade ainda não foi definida; não impor unicidade sem essa decisão.

Ao transferir unidade ou setor, recomenda-se confirmar explicitamente a flag correspondente, em vez de transportá-la silenciosamente. Gestão de várias unidades por pessoa não seria representada por uma única FK e estas flags.

## Cadastros auxiliares

Cada tabela abaixo utiliza o bloco comum de identificação, estado e autoria.

| Tabela                 | Colunas específicas propostas                                            | Significado                                                                        |
| ---------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `users.units`          | `name text`, `description text` opcional                    | Nome da unidade; endereço da unidade fica fora até necessidade confirmada |
| `users.sectors`        | `name text`, `description text` opcional                    | Nome do setor; sem `unit_id`                                              |
| `users.contract_types` | `name text`, `description text` opcional                    | Tipos configuráveis, sem valores semeados nesta etapa                              |
| `users.job_positions`  | `name text`, `description text` opcional                    | Cargos configuráveis; sem associação obrigatória a setor ou unidade                |
| `users.roles`          | `code text` (gerado), `name text`, `description text` opcional           | Papéis; o `code` não concede nada                                                  |

`users.permissions` e `users.role_permissions` estão especificadas na seção [Permissões e papéis — proposta de 31/12/2026](#permissões-e-papéis--proposta-de-31122026).

## Salários, contas bancárias e chaves Pix

As tabelas relacionadas preservam o histórico sem duplicar o cadastro do usuário. O controle de acesso continua sendo por papel e operação; não haverá concessão manual de permissão por registro.

### `users.salaries`

Esta tabela usa o bloco comum completo: `id`, `status`, `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at` e `inactivated_by`.

| Coluna específica | Tipo proposto   | Descrição                                                                                            |
| ----------------- | --------------- | ---------------------------------------------------------------------------------------------------- |
| `user_id`         | `uuid`          | FK obrigatória para `users.users.id`; vários registros históricos podem apontar para o mesmo usuário |
| `amount`          | `numeric(14,2)` | Valor do salário                                                                                     |
| `currency_code` | `varchar(3)` | Moeda do salário, identificada por código de três letras em maiúsculas, como `BRL` (real) ou `USD` (dólar americano) |

Cada registro guarda o valor e sua moeda. Ao alterar o valor ou a moeda do salário, preservar o registro anterior como `inactive` e cadastrar o novo como `active`, na mesma operação. Não sobrescrever a combinação antiga e não criar um novo usuário. A proposta mantém um salário ativo por usuário.

`created_at` e `created_by` identificam quando e por quem cada registro foi criado; `updated_at` e `updated_by` identificam sua última alteração. Não substituir esse padrão por campos adicionais de datas. O audit registra a movimentação, enquanto esta tabela mantém o histórico salarial consultável.

### `users.bank_accounts`

Esta tabela guarda os dados da conta bancária; as chaves Pix são registros relacionados em `users.pix`. Ela usa o mesmo bloco comum completo: `id`, `status`, `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at` e `inactivated_by`.

| Coluna específica | Tipo proposto                      | Descrição                                                                      |
| ----------------- | ---------------------------------- | ------------------------------------------------------------------------------ |
| `user_id`         | `uuid`                             | FK obrigatória para `users.users.id`                                           |
| `bank_code`       | `text`                             | Banco; forma de identificação a validar                                        |
| `branch_number`   | `text`                             | Agência                                                                        |
| `account_number`  | `text`                             | Conta e dígito                                                                 |
| `account_type`    | `text`                             | Tipo de conta; opções a validar                                                |

Uma alteração que substitua dados bancários pode preservar a versão anterior como `inactive` e criar a nova como `active`. Não há conceito de conta ou chave “primária”. A quantidade de contas simultaneamente ativas ainda precisa ser definida.

A titularidade já é determinada pelo usuário relacionado. Não acrescentar identificação de terceiros ao modelo sem uma necessidade informada.

### `users.pix`

Cada chave é um registro próprio, com o bloco comum completo: `id`, `status`, `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at` e `inactivated_by`.

| Coluna específica | Tipo proposto | Descrição |
| --- | --- | --- |
| `user_id` | `uuid` | FK obrigatória para `users.users.id` |
| `bank_account_id` | `uuid` | FK obrigatória para `users.bank_accounts.id`; a conta deve pertencer ao mesmo usuário |
| `key_type` | `text` | Tipo da chave Pix; opções a validar |
| `key_value` | `text` | Valor da chave Pix |

Criar, atualizar, ativar e inativar cada chave de forma independente, com as permissões correspondentes. A existência da tabela permite controlar cada chave separadamente; a segurança depende também da validação das operações e dos vínculos.

Confirmado pelo usuário: cada Pix deve estar obrigatoriamente vinculado ao usuário e à sua conta bancária. `user_id` e `bank_account_id` não são opcionais. A relação é com `users.bank_accounts`, que guarda as contas dos usuários, não com uma tabela de instituições bancárias.

O banco deve garantir que `user_id` corresponda ao usuário da conta indicada por `bank_account_id`, inclusive em atualizações. Não basta conferir isso no formulário. A forma física dessa integridade será definida nos SQLs.

Não criar indicador de chave principal. Regras de unicidade das chaves e quantidade de chaves ativas ainda precisam de validação. O controle segue por papel e operação, sem concessão manual de permissões por registro.

## Acessos de RH, gestores e TI

Fora do escopo atual. O [plano de permissões](../../../plans/permissoes-e-papeis.md) não tem permissão por setor, unidade ou registro, nem para dados de RH (salário, contas e Pix), que continuam sem tela. O desenho antigo de RH, gestor de unidade e TI como admin foi abandonado.

## Soft delete, duplicidades e relacionamentos

Padrão geral em [exclusão e auditoria](../../../plans/exclusao-e-log-de-movimentacoes.md).

- Quem tem a permissão de uma página inativa, reativa e vê os inativos dela. Nas páginas livres, todo usuário ativo.
- Consultas operacionais listam ativos; o filtro Status mostra os inativos.
- `inactive` preserva registro, vínculos e identificador. Inativar unidade ou setor não altera automaticamente seus usuários; impedir novas atribuições a cadastros inativos.
- Recomendação para FKs de negócio: bloquear hard delete de registros referenciados, sem cascatas genéricas. Dependências devem ser resolvidas explicitamente, mesmo por admin.
- Cadastro, conta Auth e arquivos externos possuem exclusões distintas. Remover uma conta Auth não deve apagar automaticamente dados corporativos.
- Inativar usuário deve bloquear novas operações mesmo com token válido. O serviço confere cadastro ativo; cache e sessão local precisam respeitar o encerramento do acesso.

Para um campo reutilizável após inativação, propõe-se unicidade apenas entre ativos, aplicada pelo banco. A coluna `status` sozinha não faz isso. Unicidade de `(valor, status)` também não serve: impediria vários inativos com o mesmo valor.

Exemplo: A ativo tem código X; A é inativado; B pode receber X se essa for a regra do cadastro. Reativar A deve apontar conflito com B, sem substituí-lo ou trocar referências antigas de A para B.

| Campo ou vínculo                                | Proposta de regra                                                                                                 |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| PK e `auth_user_id`                             | Unicidade global; não liberar por inativação                                                                      |
| Código técnico de papel ou permissão            | Unicidade global e identidade estável                                                                             |
| Código/nome de unidade, setor, cargo e contrato | Unicidade entre ativos somente onde aprovada; normalização a definir                                              |
| CPF do usuário                                  | Pendente: pessoa cadastral persistente ou novo cadastro após inativação? Recomenda-se reativar a pessoa existente |
| E-mails                                         | Corporativo para login e pessoal para contato; unicidade do corporativo deve ser compatível com Auth              |
| Par papel–permissão                             | Um par; revogar/reativar por atualização                                                                          |

## Funções e RPCs reutilizáveis

Contratos pretendidos para as próximas operações; as cinco funções listadas no início estão implementadas nos scripts; os demais contratos continuam futuros:

| Contrato               | Responsabilidade                                                                  |
| ---------------------- | --------------------------------------------------------------------------------- |
| Resolver usuário atual | Partir da identidade autenticada; conferir cadastro e papel ativos                |
| Conferir permissão     | Concessão vigente ao papel da sessão; negar por padrão                            |
| Atualizar datas        | Compartilhar função de trigger entre metadados compatíveis                        |
| Registrar auditoria    | Compartilhar autoria, correlação e formato; cada domínio define campos permitidos |
| Inativar/reativar      | Validar estado, escopo, dependências e conflitos de unicidade                     |
| Excluir fisicamente    | Conferir `records.delete`, validar FKs e auditar resultado confirmado             |
| Editar cadastro        | Limitar campos: editar contato não autoriza mudar papel, salário ou liderança     |

Não duplicar autorização por tela ou criar uma RPC por campo. Também não expor RPC genérica que aceite qualquer tabela, coluna ou SQL do cliente. Reutilizar funções internas e oferecer operações públicas de domínio delimitadas.

Proposta: direitos do chamador por padrão; `SECURITY DEFINER` somente onde necessário, com `search_path` fixo, referências qualificadas e autorização explícita. Evitar políticas que consultem recursivamente a própria tabela protegida. Autoria vem da sessão ou serviço autenticado, nunca de identificador livre enviado pelo cliente/modelo.

Escolher schemas e RPCs expostos na API. Criar `users` não o publica automaticamente. Definir RLS e privilégios mínimos explicitamente, sem copiar grants amplos ou confiar no trigger antigo de `public`, que não cobre o novo schema. `audit` não aceita escrita arbitrária de clientes.

Papéis da aplicação diferem de `anon`, `authenticated` e `service_role` do Supabase/PostgreSQL. Admin da aplicação não recebe credencial privilegiada do banco.

O controle é por papel e permissão. Não implementar permissão por registro, por setor ou por unidade.

## Views, consultas e componentes

- As leituras administrativas de Configurações usam projeções privadas em views, com colunas explícitas; listagens, filtros e retornos de gravação reutilizam essas projeções.
- Usuários usa user_overview; os cinco catálogos usam sectors_overview, units_overview, job_positions_overview, contract_types_overview e roles_overview. Não materializar nem duplicar registros.
- Clientes consultam as views diretamente pelo Supabase, com filtros/paginação e perfil carregado no login. SELECT nas tabelas continua bloqueado; funções permanecem nas gravações.
- Componentes previstos: formulário cadastral, seletor de cadastros ativos, estado ativo/inativo, listagem paginada, conflitos e confirmação de exclusão física para quem tem `records.delete`.
- Ocultar ações na interface não substitui autorização no serviço.
- Não criar gerador de CRUD nem componentes executáveis antes de fechar o contrato de usuários.

## Organização dos SQLs de criação

| Arquivo                       | Conteúdo                                                |
| ----------------------------- | ------------------------------------------------------- |
| `01_users_tables.sql`         | Schema, tabelas, chaves, constraints e índices          |
| `02_users_views.sql`          | Views necessárias; comentário de ausência se não houver |
| `03_users_functions.sql`      | Funções e RPCs utilizadas                               |
| `04_users_triggers.sql`       | Triggers das funções já criadas                         |
| `05_users_rls.sql`            | RLS e políticas                                         |
| `06_users_grants.sql`         | Privilégios mínimos                                     |
| `07_users_reference_data.sql` | Referências aprovadas; nenhum dado pessoal              |

A instalação inicial de 30/11/2026 usava `01` → `02` → `03` → `04` → `05` → `06` → `07`. A ordem do espelho revisado está em [Instalação limpa deste recorte](#instalação-limpa-deste-recorte).

Os arquivos são scripts objetivos de criação, sem ruído de `pg_dump`, proprietários do ambiente original ou comandos destrutivos. Não são migrations, scripts de drop ou atualização automática de banco existente. Arquivos sem objetos possuem comentário explicativo, sem simular funcionalidade implementada.

A recriação autorizada já foi aplicada por SQL transitório em uma transação, com conferência dos objetos externos e sem retenção de cópias dos dados antigos. Os arquivos versionados não incluem o DROP nem seu histórico de execução. Uma nova recriação destrutiva exige nova autorização; não reaplicar estes scripts como atualização de um schema existente.

## Pontos para validar, um assunto por vez

1. Unicidade e reutilização de identificadores após inativação, especialmente CPF e e-mail corporativo.
2. Regras de unicidade das chaves Pix e quantidade de contas/chaves ativas por usuário.
3. Operações concretas de RH e gestores e eventual limite de líderes por unidade–setor.
4. Obrigatoriedade dos campos e opções dos cadastros.
5. Integração do fluxo ViaCEP na interface, exposição de geo na Data API e eventual enriquecimento futuro de localidades.
6. Exclusão de registros referenciados e da conta Auth.
7. Permissões de leitura e contrato físico de audit, mantendo seus eventos imutáveis e o registro de cada exclusão física na origem.

## Referências técnicas

- [PostgreSQL 17 — índices parciais](https://www.postgresql.org/docs/17/indexes-partial.html).
- [PostgreSQL 17 — RLS por linha](https://www.postgresql.org/docs/17/ddl-rowsecurity.html).
- [PostgreSQL 17 — triggers e transações](https://www.postgresql.org/docs/17/trigger-definition.html).
- [Supabase — schemas personalizados](https://supabase.com/docs/guides/api/using-custom-schemas).


## Executor do backend (papel edict_backend)

Em 01/12/2026, apos autorizacao explicita, o papel tecnico edict_backend recebeu somente os acessos necessarios a execucao. As categorias 05/06 refletem as politicas e grants conferidos no banco. Nao foram alterados dados pessoais, papeis dos colaboradores, grants de clientes ou estruturas das tabelas.

Pre-requisito de instalacao nova: provisionar edict_backend antes das categorias de RLS/grants. O papel e global ao banco; senha/LOGIN sao provisionamento privado e nao entram nos SQLs. Nao reaplicar os scripts de criacao sobre a base existente. Escopo, colunas e validacoes em [ambiente do backend](../../../application/14-ambiente-backend-local.md).

## Gestao de usuarios em Configuracoes - 02/12/2026

Escopo autorizado: aba Usuarios com componentes globais existentes, listagem em lotes de 100, filtros por nome/unidade/setor/papel/status e opcoes em lotes de 20. Formularios mantem tamanho fixo, um campo por linha e rolagem interna; criacao e edicao incluem somente nome, CPF, e-mail profissional, setor, unidade, papel e flags de lider/gestor. Demais dados pessoais, endereco, cargo, contrato e financas ficam para as telas de RH; a gestao dos catalogos permanece separada.

A implementacao deste recorte administra perfis em users.users. Preserva auth_user_id dos perfis existentes e nao cria contas, senhas ou vinculos Auth automaticamente; novos perfis ficam sem conta Auth vinculada. O e-mail corporativo de um perfil vinculado precisa continuar correspondente ao Auth. Isso nao implica implementacao da administracao de login/senha.

Acesso inicial somente pelo papel admin ativo, como na pagina de Integracoes; nao concede permissoes automaticas a RH, gestores ou TI. RPCs revalidam a sessao no banco. Uma view privada contem apenas resumo; os oito campos editaveis sao consultados somente ao abrir edicao. Nao ha acesso direto de clientes a tabelas/views nem credencial privilegiada distribuida.

Inativar/reativar preserva datas/autoria universais. Hard delete e administrativo, confirmado e transacional com audit, somente users.users neste recorte. Relacoes RESTRICT existentes bloqueiam exclusao de usuario com salarios/contas/conversas ou outros vinculos; nao ha cascatas novas. Protecao serializada impede excluir/inativar/rebaixar o ultimo admin ativo com identidade Auth. Nao altera o ciclo de vida dos eventos imutaveis de audit nem remove contas Auth.

Estado: RPCs aplicadas e conferidas no Supabase em 02/12/2026. Onze tabelas preservadas, uma view privada, dezoito funcoes e 24 triggers. Nenhuma conta Auth criada/modificada, sem grants de administracao para edict_backend ou novos papeis.

| RPC | Contrato |
| --- | --- |
| list_users | Cursor UUID, filtros validados por nome/status/unidade/setor/papel e limite fixo 100 |
| user_options | Opcoes pesquisaveis 20 por pagina; filtros usam registros existentes, formularios usam catalogos ativos |
| get_user | Resumo e oito campos do cadastro inicial: nome, CPF, e-mail profissional, setor, unidade, papel e flags de lider/gestor |
| (escrita direta) | `INSERT`/`UPDATE` com os dez campos do cadastro inicial (grants por coluna); `UPDATE status` inativa/reativa; `DELETE` exclui, bloqueado por vínculos. As antigas `save_user`, `set_user_status` e `delete_user` foram removidas em 06/12/2026 |

require_user_admin, managed_user_row, log_user_change e protect_last_admin sao auxiliares internos, sem EXECUTE para clientes. user_overview nao tem SELECT para clientes. A auditoria ocorre antes da movimentacao na mesma transacao; falhas desfazem o evento e a mutacao. Ator de bootstrap sem sessao e system; movimentacoes autenticadas usam a identidade atual, preservada durante as alteracoes de FKs de autoria. A protecao do ultimo admin serializa alteracoes com lock transacional.

Reconstrucao: criar users.01 e geo.01, users.02 antes de users.03 (managed_user_row depende da view). audit.01 deve existir antes de ativar/escrever com os triggers de users.04. Aplicar users.05/06/07 conforme os pre-requisitos globais, incluindo o papel tecnico edict_backend. Nenhuma ordem linear de schemas deve ser presumida.

Verificacao remota atual: 48 conferencias em transacao revertida, incluindo ACLs/anon, metadados, CRUD, auditoria, ultimo admin, vinculos bloqueantes, catalogos/geo e limites 100/20 e preservacao de dados de RH ao editar. O unico perfil real foi preservado; registros de teste e eventos foram revertidos. Probe manual reutilizavel: edict-desktop-app/tests/database/check-users.mjs, usando a conexao administrativa existente e edict-backend compilado. Requer autorizacao para o ambiente; nao faz chamadas a providers nem cria contas Auth.

## Refinamento de formulario - 02/12/2026

Seletores de usuarios e integracoes passaram para 20 por lote no SQL e no contrato global, com seis linhas visiveis e Vazio como primeira opcao. Cidade e exibida como Cidade - UF nas opcoes, detalhe e CEP. Nova RPC resolve_postal_city(text,text), somente para admin autenticado, resolve a identidade existente por codigo IBGE e UF; retorna null quando nao ha correspondencia ativa e nao grava registros. Catalogo de CEPs nao e importado.

A consulta ViaCEP foi preparada no Electron main com endpoint fixo, validacao de CEP de oito digitos, timeout e resposta validada. A base de consulta e resolucao de cidade continua disponivel para o futuro formulario de RH. O modal administrativo atual nao inclui endereco, nascimento ou dados financeiros, conforme o recorte confirmado abaixo.


## Cadastro inicial em Configurações (02/12/2026)

Contrato aprovado: criação e edição administrativas usam apenas nome, CPF, e-mail profissional, setor, unidade, papel, líder de setor e gestor de unidade. Os demais dados continuam nas tabelas existentes, destinados à futura gestão de RH.

Aplicado e conferido no Supabase em 02/12/2026: get_user retorna somente esses oito campos editáveis; save_user aceita somente esse conjunto e altera apenas essas colunas. Dados pessoais adicionais, endereço, cargo, contrato e dados financeiros não são reenviados nem zerados pelo modal. Permissões, Auth, status e auditoria mantêm suas regras atuais.

Validação: 48 conferências transacionais revertidas, incluindo rejeição de campos extras e comparação de todas as colunas fora do cadastro inicial antes/depois da edição. Somente as funções get_user e save_user foram substituídas; identidades, proprietários, grants e registros existentes foram preservados.


## Contexto organizacional para Sophia - 02/12/2026

Aplicado e conferido no Supabase em 02/12/2026. resolve_sophia_actor(auth_id, actor_id opcional) resolve identidade/permissoes vigentes; get_organizational_context(auth_id) retorna somente identidade profissional, referencias de setor/unidade/papel, flags e listas de lideres/gestores ativos. Ambas sao ferramentas exclusivas do backend; IDs vem da sessao validada, sem grants de leitura direta adicionais para dados de RH. Identidade e contexto nao sao copiados para schema de IA, indices vetoriais ou tabelas novas. Contexto e atual por turno, sem cache global de autorizacao.

Contexto conferido pelo papel restrito edict_backend: clientes authenticated/anon/service_role nao executam as novas funcoes; nenhum grant adicional direto a CPF, financas, setor ou unidade foi concedido. Contagem atual: onze tabelas, uma view, dezoito funcoes e 24 triggers. As fixtures e a habilitacao temporaria de SET ROLE do diagnostico foram revertidas.


## Catalogos em Configuracoes - contrato aprovado em 02/12/2026

Abas: Usuarios, Setores, Unidades, Cargos, Tipos de contratos e Papeis, seguidas de Integracoes. Conferido no banco: users.sectors, users.units, users.job_positions, users.contract_types e users.roles ja sao tabelas proprias. users.users referencia cada uma por FK; nao ha restricao entre catalogos de unidades e setores.

Setores, unidades, cargos e tipos de contratos administram somente name e description. Papeis administram somente name, description e atribuicoes de permissoes; code e interno e automatico. Todos preservam status e metadados universais. Listagem por cursor UUID limita 100; filtros nome/codigo/status e seletores pesquisaveis limitam 20. Operacoes exigem admin atual, revalidado depois do lock administrativo. Nao conceder acesso direto a tabelas/views. A leitura dos catalogos passa pelas views privadas descritas na revisao de 02/12/2026 abaixo, sem tabelas novas.

Papeis atribuem permissoes existentes por users.role_permissions. O editor consulta permissoes em lotes de 20 e salva apenas adicoes/remocoes, preservando atribuicoes ainda nao carregadas. Alteracoes do papel e das atribuicoes sao atomicas; remover permissao inativa o vinculo, reatribuir reativa. O papel admin mantem todas as permissoes e nao pode perder seu codigo, ser inativado ou excluido pelo catalogo. Este recorte nao cadastra novas permissoes.

Exclusao fisica exige admin e preserva FKs RESTRICT; registros em uso devem ser inativados. Os cinco catalogos e role_permissions passam a registrar movimentacoes automaticas em audit.events na mesma transacao. Demais tabelas sem cobertura continuam bloqueadas para hard delete. Aplicado e conferido no Supabase em 02/12/2026: onze tabelas e uma view preservadas, 28 funcoes e 31 triggers. Nenhum cadastro existente alterado pela instalacao.


Revisao de Papeis: formulario possui somente nome, descricao e permissoes existentes. O identificador code e interno, gerado no PostgreSQL para novos papeis e preservado na edicao; nao e campo editavel ou filtro desta tela. O codigo admin existente continua sendo a identidade tecnica de autorizacao. Permissoes aparecem somente pelo nome, sem resource/action/code como campos de preenchimento. Os vinculos continuam em role_permissions, sem array ou duplicacao em roles.


Validacao dos catalogos e Papeis simplificado: 84 verificacoes transacionais com rollback de fixtures/eventos, incluindo ACLs, limites 100/20, auditoria, permissoes fora da primeira pagina, codigo de papel gerado/preservado e payload de codigo recusado, protecao do admin, FKs RESTRICT e reuso de codigos ativos nos demais catalogos. Corpos das 28 funcoes comparados aos SQLs e grants/triggers conferidos. RPCs novas: list_catalog, catalog_options, role_permission_options, save_catalog, set_catalog_status e delete_catalog. Auxiliares catalog_table/catalog_row e triggers protect_admin_role/log_catalog_change permanecem privados. Nao foram criadas tabelas/views, alterados dados pessoais ou ampliados privilegios do executor edict_backend.


## Correcao de campos e permissao settings.manage - 02/12/2026 (histórico; permissões removidas em 05/12/2026)

Cadastro de setores, unidades, cargos e tipos de contratos tem somente nome/descricao. code foi um campo nao solicitado; a remocao fisica da coluna foi expressamente autorizada e aplicada nesses quatro catalogos, sem CASCADE e com FKs preservadas. Nao ha campo de codigo no cadastro nem na listagem. Apenas roles preserva code tecnico automatico, necessario a identidade admin. Contratos/RPCs/tabelas da interface usam nome/descricao e o papel inclui permissoes existentes.

Permissao aprovada: settings.manage (Gerenciar configuracoes), resource settings, action manage. Libera Configuracoes e as operacoes de leitura/cadastro/edicao/inativacao/reativacao nas abas. Hard delete continua exclusivo de admin; settings.manage nao permite promover usuarios ao papel admin, alterar usuarios administrativos ou editar o papel admin. Novas permissoes serao definidas por funcionalidade. Administrador tem acesso total automatico e a mesma estrutura de formulario de criacao/edicao, exibindo o catalogo de permissoes como acesso completo.


Conferido apos a autorizacao de exclusao: code nao existe em sectors/units/job_positions/contract_types; roles conserva seu identificador tecnico usado na autorizacao. Catalogos aceitam somente nome/descricao; role_permissions continua separada. A permissao settings.manage foi cadastrada por autorizacao expressa e e aplicada pelas RPCs de users/integrations, pela ponte e pelas paginas; apenas atribuir essa permissao nao torna o usuario admin. Guardas de hard delete permanecem administrativas e o payload nao permite promocao ao papel admin por um gerente de configuracoes.

can_manage_settings e auxiliar privado, sem EXECUTE para clientes. require_user_admin/require_secret_admin mantem os nomes historicos por compatibilidade e agora verificam settings.manage ou admin. Mutacoes de integrações usam o mesmo lock administrativo e revalidam a autorizacao apos espera. O catalogo de permissoes efetivas do papel admin retorna todas as permissoes ativas em lotes de 20, independentemente de vinculos individuais.


Estado final da revisao: 29 funcoes em users, uma view privada e onze tabelas; 31 triggers preservados. Os quatro catalogos nao possuem code, e suas dependencias locais de check/indice foram removidas junto da coluna apos autorizacao. O papel conserva code interno. 39 corpos de funcao users/integrations correspondem aos scripts, com can_manage_settings privado e sem privilegios adicionais do executor. Catalogos: 88 verificacoes revertidas; politica: 12 verificacoes, incluindo nove cenarios SQL somente de leitura e acesso total implicito do admin. Nao foram criadas contas Auth nem persistidas fixtures.


## Views de leitura dos catálogos — revisão de 02/12/2026

Estado: aplicado no Supabase e comparado aos SQLs de criação em 02/12/2026. A revisão substitui a decisão anterior de consultar tabelas diretamente nas RPCs de catálogo.

| View privada | Origem | Colunas |
| --- | --- | --- |
| users.sectors_overview | users.sectors | id, name, description, status, updated_at |
| users.units_overview | users.units | id, name, description, status, updated_at |
| users.job_positions_overview | users.job_positions | id, name, description, status, updated_at |
| users.contract_types_overview | users.contract_types | id, name, description, status, updated_at |
| users.roles_overview | users.roles | id, name, code, description, status, updated_at |

code de Papéis continua interno e não vira campo de formulário; nos demais retornos RPC continua null por compatibilidade, sem coluna nas tabelas/views. As views são comuns, privadas e security_invoker, sem SELECT para PUBLIC, anon, authenticated, service_role ou edict_backend. Não filtram registros inativos, necessários para administração e reativação.

list_catalog, catalog_options e catalog_row passam a ler essas projeções. user_options também usa as cinco views para seletores do formulário de usuários. A lista fechada de catálogos permanece obrigatória; nenhum nome de relação vindo do cliente é interpolado sem validação. RPCs conservam autorização settings.manage/admin, limites 100/20, filtros NULL, cursor e formato de resposta. Escritas, auditoria, FKs e proteção administrativa continuam nas tabelas e funções existentes. Não criar índices novos sem evidência de necessidade; o SQL reescrito pela view conserva acesso aos índices das tabelas.


Medição SQL: mediana de três execuções por catálogo, com EXPLAIN ANALYZE e sessão autenticada administrativa, na base atual. Antes: setores 0,414 ms; unidades 0,669 ms; cargos 0,373 ms; contratos 0,395 ms; papéis 0,364 ms. Depois: 0,456 / 0,396 / 0,382 / 0,398 / 0,405 ms, respectivamente. Tempos incluem a execução da RPC no banco, não a rede nem a interface; amostra pequena de cadastros não é estimativa para uma base grande. A mudança padroniza a arquitetura, sem ganho de velocidade demonstrado nesta amostra.

Validação desta revisão: 138 verificações de catálogos e 48 de usuários no Supabase, com rollback integral das fixtures/eventos; quatro cenários Electron de CRUD, permissões e filtros/paginação aprovados. Nova conexão confirmou seis views, onze tabelas, 29 funções e 31 triggers em users, com os quatro corpos de função alterados idênticos aos SQLs canônicos.


## Leitura direta e perfil reutilizado — correção de 02/12/2026

Estado: aplicado no Supabase. Esta revisão substitui o transporte por RPC descrito nas seções anteriores. Todas as leituras de Configurações são GETs de views via Supabase; o Electron usa o perfil e as permissões já recebidos no login. Não chama get_my_profile ao trocar de aba, abrir edição ou paginar; mudanças próprias e recusas explícitas de acesso continuam podendo atualizar o perfil.

settings_access é uma view privada que concentra a regra admin/settings.manage antes expressa em can_manage_settings; essa função permanece privada para as escritas e delega à mesma regra. As views expostas têm security_invoker=false e security_barrier=true com autorização explícita via subconsulta não correlacionada: a decisão é avaliada no banco dentro da leitura (InitPlan), sem chamada HTTP extra e sem avaliação por registro. Não depender apenas da interface nem conceder SELECT nas tabelas. As views recebem somente SELECT de authenticated; anon/service_role/edict_backend não ganham acesso às projeções. Sessão sem acesso recebe zero registros; INSERT/UPDATE/DELETE nas views são proibidos por grants.

| View | Uso |
| --- | --- |
| user_overview | Tabela de usuários, com resumo profissional |
| sectors_overview, units_overview, job_positions_overview, contract_types_overview, roles_overview | Tabelas e seletores de vínculos ativos |
| user_edit_details | row/fields somente dos oito campos administrativos para edição, sem dados de RH |
| catalog_filter_options | Valores distintos de nome/status dos cinco catálogos |
| user_filter_options | Valores distintos dos filtros de usuários e opções de cidades para o futuro formulário de RH |
| permissions_overview | Permissões ativas disponíveis |
| role_permissions_overview | Permissões atribuídas e acesso completo do papel admin |
| settings_access | Decisão interna de autorização; não é acessível diretamente pelo cliente |

Foram removidas as seis RPCs de leitura list_users, user_options, get_user, list_catalog, catalog_options e role_permission_options. Escritas, metadados, auditoria e auxiliares internos permanecem. Retornos de gravações ainda usam catalog_row/managed_user_row internamente; não constituem requisição adicional de leitura. Opções distintas são projeções comuns, sem armazenamento duplicado.

Limites 100/20 são aplicados nos construtores fixos de consulta na ponte, com cursor id para tabelas e offset estável para opções; o servidor aplica os filtros e LIMIT/OFFSET recebidos. Não há LIMIT fixo dentro da view que corte o universo antes dos filtros. Buscas escapam sintaxe PostgREST e os metacaracteres da busca por expressão regular; colunas, schemas e views não são escolhidos livremente pelo renderer. Para instalações novas: users.01 e geo.01 antes de users.02; em seguida funções/triggers/RLS/grants conforme as dependências existentes. Não criar grants de escrita nas views.

Validação final da leitura direta: build, 46 testes de núcleo e dez cenários afetados de interface aprovados nas execuções finais; 144 verificações de catálogos, 48 de usuários e 12 de política no Supabase, com fixtures/eventos revertidos. Confirmados GETs das views e uma única consulta de perfil no login ao navegar pelas sete abas, ausência das oito RPCs removidas, 31 funções restantes nos dois schemas idênticas aos SQLs canônicos, grants somente de leitura e autorização em InitPlan com no máximo uma execução por consulta. Buscas verificadas com acentos, aspas, %/_/* e barra invertida.

## Meu perfil — 11/12/2026

Aplicado e conferido no Supabase de desenvolvimento. Os registros usados na validação foram revertidos antes de confirmar a estrutura.

O primeiro recorte de edição do titular contemplou `name`, `gender`, `personal_email` e `birth_date`. Nome é obrigatório. Gênero é opcional e a interface usa DD/MM/AAAA para nascimento, com ISO no transporte. E-mail pessoal é contato independente do login. Dados ausentes permanecem nulos.

### Tipos de gênero

O catálogo `users.gender_types` foi aplicado ao Supabase de desenvolvimento em 11/12/2026. Segue os campos universais e guarda `id` UUID e `name` único. A coluna existente `users.users.gender` referencia `name`, preservando seu tipo e mantendo o campo opcional. Os tipos iniciais são Masculino, Feminino e Outros. `user_filter_options` fornece os tipos ativos ao seletor de perfil. Uma referência existente inativa pode permanecer durante a edição de outros campos. O catálogo tem leitura pela projeção autenticada e a atualização do perfil continua pela projeção do titular.

`users.my_personal_profile` é uma projeção atualizável do próprio perfil ativo, delimitada por `users.current_actor_id()` e `WITH LOCAL CHECK OPTION`. O cliente envia somente o delta por `UPDATE` da projeção, que escreve em `users.users` com grants por coluna. Os triggers existentes validam dados, mantêm a autoria e registram a movimentação. Configurações mantém seu recorte administrativo.

Quando uma foto de `users.users` contém gênero, e-mail pessoal ou nascimento, somente o titular vê seu conteúdo integral na Auditoria. Para outras sessões, a projeção preserva o evento e informa a restrição de leitura da foto. Os comprovantes de privacidade e o histórico administrativo de acessos pertencem ao desenho separado de [privacidade](../privacy/readme.md).

### Página de perfil

Estrutura ampliada e conferida no Supabase de desenvolvimento em 11/12/2026. As alterações de dados usadas nos testes foram revertidas. A validação no Electron conferiu a troca de abas, o vínculo para consulta e o salvamento do perfil.

A página tem as abas **Meus dados** e **Privacidade e LGPD**. A primeira agrupa dados pessoais, endereço e vínculo profissional. Nome, gênero, nascimento, e-mail pessoal, celular, endereço e tamanho de roupa são editáveis. CPF, e-mail corporativo, cargo, tipo de contrato, setor, unidade e papel são exibidos para consulta. Cidade e UF são apresentadas juntas a partir do vínculo com o catálogo do IBGE.

**OAB (18/12/2026).** `users.users.oab` guarda UF e número, como `MG123456`. É opcional, única e editada pelo titular em Dados pessoais, que aceita a forma `OAB/MG 123.456`. O trigger confere a UF no catálogo do IBGE. As peças leem daqui a OAB de quem assina.

Para instalação nova, crie `users.current_actor_id()` e as tabelas de `geo` antes de `users.my_personal_profile`. Os campos de endereço e contato do titular seguem a mesma proteção das fotos de gênero e nascimento na Auditoria.


## Campos operacionais em Configurações — revisão de 02/12/2026

Estado: aplicado e conferido no Supabase. O recorte administrativo agora permite exatamente dez campos: name, cpf, corporate_email, sector_id, unit_id, job_position_id, contract_type_id, role_id, is_sector_leader e is_unit_manager. Cargo e tipo de contrato usam as tabelas/FKs existentes, sem colunas novas. Permanecem opcionais; atribuições novas exigem referência ativa. A edição preserva uma referência inativa já existente se não for alterada, como nos outros vínculos.

user_edit_details projeta somente esses campos editáveis, e save_user insere/atualiza somente esse conjunto. Endereço, dados bancários/Pix, salário e demais dados pessoais não participam do formulário nem são sobrescritos. Leituras continuam diretamente nas views pelo perfil do login; não recriar RPC de leitura. Esta revisão não acrescenta cargo/contrato ao contexto organizacional enviado à Sophia.

Validação deste recorte: 56 verificações no Supabase, com rollback dos cadastros/eventos temporários, incluindo criação, edição, limpeza e rejeição de referências inválidas de cargo/contrato. Demais colunas pessoais/endereço/financeiras preservadas. user_edit_details e save_user seguem nas mesmas categorias e conservam grants, auditoria e proteções administrativas.

## Pesquisa organizacional entre pessoas e unidades — aplicada e conferida

Implementação de 02/12/2026 em [pesquisa organizacional da Sophia](../../../application/15-pesquisa-organizacional-sophia.md). SQLs desta seção foram aplicados em transação no Supabase e conferidos com o executor restrito após aprovação explícita de publicação. Demais objetos previamente conferidos permanecem como documentado acima.

Projeção privada nova: organization_directory, com userId, name, jobPosition, unit, sector, isSectorLeader e isUnitManager. Não é view de Configurações e não tem SELECT para os clientes nem para edict_backend; somente os núcleos definer a utilizam. Sem tabelas novas ou duplicação de registros.

Auxiliares privados: organization_search_key(text) normaliza apenas caixa/acentos para comparar nomes literais; organization_profile(uuid) monta o perfil profissional comum e listas de vinte líderes/gestores, com totais. Sem tokenização, embeddings ou índice derivado de conhecimento. Cargo vem da FK job_position_id existente. Campos de papel/permissões e dados de RH não integram esse retorno.

RPC nova query_organization(uuid,jsonb), exclusiva de edict_backend: operações profile/people/units/sectors, filtros fechados, referências UUID resolvidas pelo executor, projeções list/count, cursor UUID e até vinte linhas. Valida acesso Sophia vigente e não restringe o alvo à lotação do solicitante. Retorna versão/operação, linhas ou perfil, total real, completude e cursor; status inativo não participa das consultas. Opções de interface continuam no limite 20 e tabelas no limite 100, sem mudança.

get_organizational_context(uuid) passa a reutilizar organization_profile e deixa de retornar papel; resolve_sophia_actor mantém autorização interna inalterada. Todos os helpers continuam privados. Os índices existentes de usuário/unidade/setor são preservados; não foi criado índice sem evidência de necessidade. Busca parcial literal de nomes pode percorrer os candidatos; esta entrega não a apresenta como busca indexada ou benchmark de escala.

Aplicação deve ser coordenada com o backend: preparar imagem, interromper apenas API/worker do Edict, aplicar projeção/funções/grants em transação e iniciar a nova release. O contrato antigo é incompatível com o parser estrito novo e vice-versa; em falha, restaurar a definição anterior de get_organizational_context junto da imagem anterior. Fixtures/eventos e concessões temporárias dos diagnósticos foram totalmente revertidos. Aplicação e publicação concluídas na release 20261202-organization-48c287c4ea43. Inventário conferido: onze tabelas, treze views, 26 funções e 31 triggers. Nenhuma tabela ou coluna de negócio foi adicionada; as mudanças são a projeção privada, três funções novas, a atualização do contexto próprio e os grants exclusivos do executor.

Conferência posterior à publicação: 60 verificações do diretório aprovadas no banco efetivamente aplicado, com rollback integral das fixtures/eventos. Os quatro corpos de função correspondem aos SQLs canônicos; grants dos quatro papéis clientes/executor e as sete colunas da projeção profissional foram conferidos.


Permissões Sophia aplicadas em 03/12/2026: sophia.run (Conversar com a Sophia, acesso já validado pelo backend) e sophia.train (Treinar a Sophia, publicar/gerenciar conhecimento do escritório). Os papéis continuam atribuindo permissões; pessoais não exigem treinamento. get_my_profile/resolve_sophia_actor retornam todas as permissões ativas para admin automaticamente; outros papéis mantêm somente vínculos ativos. Nenhum papel adicional recebeu permissões automaticamente.

## Permissões e papéis — proposta de 31/12/2026

Estado: **proposta**, não aplicada no banco. Decisões do usuário no [plano de permissões e papéis](../../../plans/permissoes-e-papeis.md); aqui fica o desenho das tabelas, funções e travas de `users`, antes do SQL.

### Modelo

- O catálogo de permissões é uma lista fixa no código (`edict-backend/src/permissions.ts`, a criar), copiada para o banco pelo worker ao iniciar, como as fichas dos agentes. Ninguém cria permissão pela tela nem à mão.
- Papéis recebem permissões em Configurações → Papéis. O usuário tem um papel e pode o que esse papel recebeu.
- `admin` é um papel como os outros. A atribuição de permissões usa `users.roles.id`. O nome do papel é de apresentação.

### `users.permissions`

Catálogo copiado do código. Bloco universal de colunas; `created_by` e `updated_by` nulos, porque quem grava é o sistema (autor exibido "Edict").

| Coluna | Tipo | Descrição |
| :--- | :--- | :--- |
| `id` | `uuid` | PK |
| `code` | `varchar(80)` | Chave estável, única, no padrão `<escopo>.<nível>` (`^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$`), terminando em `manage`, `own`, `access` ou `delete` |
| `name` | `varchar(120)` | Nome na tela, no molde "Escopo · nível" |
| `description` | `varchar(3000)` | O que a permissão cobre, mostrado em Papéis |
| `queue_name` | `varchar(80)`, opcional | Nome da fila de `messaging.queues` que a permissão cobre |
| `practice_area_name` | `varchar(80)`, opcional | Nome da área de `matters.practice_areas` que a permissão cobre |
| `sort_order` | `integer` | Ordem em Papéis, vinda do código |
| bloco universal | | `status`, `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at`, `inactivated_by` |

- **Ligação a fila e área pelo nome:** é a pendência 1 do plano, na proposta de ligar pelo nome, como o desktop já faz nas abas de Peças. No máximo uma das duas colunas é preenchida. As tabelas `messaging.queues` e `matters.practice_areas` não mudam.
- **Sincronização:** o worker insere as novas, atualiza nome, descrição e alvo das existentes e inativa as que saíram do código. Quando o nome de fila ou área não existe no banco, registra em `failures` (`permission_target_missing`) e a permissão não libera nada até ser corrigida.
- **Escrita:** só pelo backend (`edict_backend`). Clientes leem pela view.

### `users.role_permissions`

| Coluna | Tipo | Descrição |
| :--- | :--- | :--- |
| `role_id` | `uuid` | FK para `users.roles.id`, RESTRICT |
| `permission_id` | `uuid` | FK para `users.permissions.id`, RESTRICT |
| bloco universal | | `active` concede; `inactive` revoga |

- PK composta (`role_id`, `permission_id`). Revogar e conceder de novo é atualizar o mesmo par, e o audit registra cada mudança.
- A concessão vale só com papel, permissão e par ativos.
- Escrita direta em Configurações → Papéis, com `settings.manage`, como os outros cadastros (sem RPC de CRUD).

### Funções

| Função | Responsabilidade |
| :--- | :--- |
| `users.my_permissions()` | `text[]` com os códigos ativos do papel do usuário da sessão; vazio sem sessão. `STABLE`, `SECURITY DEFINER`, `search_path` fixo. Usada como `(SELECT users.my_permissions())` para calcular uma vez por consulta |
| `users.has_permission(code)` | Atalho para `code = ANY(users.my_permissions())`, usado em policies e funções |
| `users.get_my_profile()` | Passa a devolver `permissions` (os códigos). O desktop monta sidebar, abas, rotas e botões a partir dela |
| `users.guard_settings_access()` | Trigger: recusa a gravação que deixaria nenhum usuário ativo com `settings.manage` |

### Travas

- **Último acesso a Configurações.** `users.guard_settings_access()` confere, ao fim da gravação, se ainda existe usuário ativo com papel ativo que tem `settings.manage` ativa. Se não existir, recusa com uma mensagem própria, que a tela mostra no toaster ("Essa é a última pessoa com acesso a Configurações."). Roda em:
  - `users.role_permissions`: revogar ou excluir o par;
  - `users.users`: trocar o papel, inativar ou excluir;
  - `users.roles`: inativar ou excluir o papel.
  Usa um lock transacional para duas gravações simultâneas não passarem juntas.
- **Próprio papel.** `users.check_user` recusa quando o usuário da sessão altera o próprio `role_id`, mesmo com `settings.manage`.
- **Exclusão definitiva.** As policies `FOR DELETE` de todos os schemas passam a exigir `users.has_permission('records.delete')`, fora as exceções do plano (conversas e pastas da Sophia pelo dono, limpezas do sistema).

### Leitura em `users`

- `roles_overview` passa a trazer as permissões de cada papel. Uma view `permissions_overview` lista o catálogo ativo para o bloco de Papéis.
- As views das abas de Configurações (`user_overview`, `user_edit_details`, `*_overview` dos catálogos) passam a exigir `settings.manage`. As listas de opções usadas por outras páginas (`catalog_filter_options`, `user_filter_options`) e `my_personal_profile` continuam só com a sessão.
- `organization_directory` e `users.query_organization` continuam livres para todo usuário ativo, com os campos já limitados.

### Dia da troca

Sem dados no SQL de criação. Na aplicação, em transação: o worker copia o catálogo; o papel `admin` recebe todas as permissões; os outros papéis em uso recebem as permissões que seus usuários precisam, combinadas com o usuário antes. Só depois as policies passam a conferir.
