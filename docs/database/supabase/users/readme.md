# Schema `users` — estrutura inicial

Data: 30/11/2026. Estado: schema `users` recriado em transação no Supabase PostgreSQL 17.12, após autorização do usuário. Aplicação confirmada em `2026-11-30T15:15:37.399437Z` e estrutura conferida em `2026-11-30T15:16:14.206078Z`. Os sete SQLs de criação refletem a estrutura observada, com os limites operacionais descritos abaixo.

## Como vamos trabalhar

O usuário apresenta as necessidades; avaliamos as consequências e validamos um assunto por vez. Após a revisão, o usuário autorizou excluir o schema remoto `users` atual e reconstruí-lo. A autorização não inclui remover objetos de outros schemas. Os SQLs abaixo implementam a estrutura inicial; permissões operacionais, geo e audit permanecem nos limites descritos a seguir.

## Estrutura aplicada e limites

- Onze tabelas, cinco funções, dois triggers por tabela, RLS habilitada e sete arquivos organizados por categoria. Nenhuma view foi acrescentada. O primeiro perfil administrador solicitado foi configurado no banco; seus registros não são versionados.
- Todas as tabelas mantêm estado, criação, atualização e inativação com data e autoria. O banco define os metadados; valores de autoria enviados livremente na gravação não são aceitos como identidade do executor.
- Nome limitado a 120 caracteres, dois e-mails e um celular. Campos pessoais sem obrigatoriedade confirmada permanecem opcionais; não foram impostos catálogos de gênero, vestuário, bancos ou tipos de Pix.
- Unidades/setores/cargos/contratos têm código único somente entre ativos. Códigos técnicos de papéis e permissões são únicos em todos os estados. CPF e chave Pix ainda não recebem unicidade, pois sua regra não foi fechada. E-mail corporativo é único entre usuários ativos; `auth_user_id` permanece globalmente único.
- Salários preservam valor e moeda e permitem somente um registro ativo por usuário. A troca deve inativar o anterior e inserir o novo na mesma transação; ainda não existe RPC operacional de alteração salarial.
- Pix exige usuário e conta pertencente ao mesmo usuário, por FK composta. Não há array nem indicador de conta/chave principal.
- `city_id` é `uuid` opcional com FK para `geo.cities.id`, criada na implantação de geo em 30/11/2026. O catálogo possui 27 UFs e 5.571 cidades da base municipal oficial do IBGE; a relação é completada por `01_geo_tables.sql`, depois de instalar a base de `users`.
- O primeiro perfil foi vinculado à conta Auth existente, com unidade, setor e papel `admin` ativos, conforme solicitado. Não foi inventado um catálogo de permissões: admin mantém acesso integral pelas regras do papel. Dados pessoais e IDs dessa configuração não entram nos scripts de criação.
- RLS permanece habilitada sem políticas permissivas e sem acesso direto às tabelas para clientes. `authenticated` recebe somente USAGE no schema e EXECUTE na RPC `users.get_my_profile()`. Essa função SECURITY DEFINER usa `search_path` fixo, resolve `auth.uid()` sem parâmetros e retorna apenas o contexto de um usuário e papel ativos. Chamadas anônimas são recusadas. O desktop já usa essa RPC antes de abrir Início; telas de RH, gestores e TI continuam pendentes.
- `guard_hard_delete` exige admin ativo e bloqueia a exclusão enquanto a integração com audit não existir. Não há caminho liberado para apagar registros sem produzir o evento obrigatório. A criação do schema `audit` não integra esta entrega.
- Triggers de metadados não são a integração de auditoria de movimentações. Essa integração permanece pendente; os scripts não a apresentam como pronta.

### Funções aplicadas

| Função | Responsabilidade |
| --- | --- |
| `users.current_actor_id()` | Resolver o usuário ativo pelo identificador de `auth.uid()` |
| `users.is_admin()` | Verificar usuário e papel ativos com código `admin` |
| `users.set_record_metadata()` | Preencher e preservar criação, atualização e inativação; usada por trigger |
| `users.get_my_profile()` | Retornar somente o contexto do próprio perfil ativo, com unidade, setor, papel e permissões ativas; sem dados financeiros |
| `users.guard_hard_delete()` | Bloquear exclusão não administrativa e exclusão sem integração audit; usada por trigger |

As funções têm `search_path` fixo. Apenas `users.get_my_profile()` é executável por clientes autenticados; as auxiliares permanecem internas. Em operações de instalação sem identidade de sessão, a autoria humana pode ficar nula, conforme a regra já documentada para bootstrap e sistema.

### Recriação e conferência no Supabase

O schema `users` foi substituído pela estrutura nova e vazia na transação autorizada. Os dados antigos não foram migrados nem mantidos em cópia local. O usuário recusou a preservação dos registros anteriores; o arquivo temporário de recuperação criado nesta operação e sua pasta foram removidos.

Antes do commit, foi executado um ensaio com rollback. A operação definitiva verificou a preservação das definições, privilégios e identidade dos objetos externos; os triggers internos de integridade pertencentes às FKs do próprio `users` foram reconstruídos conforme necessário. A conta existente em `auth.users` foi preservada.

Após o commit, foram conferidos: onze tabelas vazias; quatro funções com `search_path` fixo; 22 triggers; 77 campos universais; RLS em todas as tabelas; ausência de privilégios de tabela/schema/função para `anon`, `authenticated` e `service_role`; tipos e limites dos campos críticos; índices de salário ativo/e-mail; FKs de Pix. Nenhuma view foi criada. Depois dessa entrega, geo foi implantado com a base oficial e a FK de cidade foi validada; audit continua ausente.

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
- Papéis configuráveis, com permissões atribuídas aos papéis. O papel `admin` tem todas as permissões da aplicação; somente usuários com esse papel podem excluir fisicamente registros.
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
| `users.roles`            | Papéis, incluindo `admin`                                           |
| `users.permissions`      | Catálogo de permissões por funcionalidade e operação                |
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

Todas as tabelas de negócio da aplicação compartilham os sete campos obrigatórios de estado, criação, atualização e inativação, incluindo todas as tabelas de `users`, salários, contas bancárias, associações de permissões e referências geográficas. O [contrato universal de arquitetura](../../exclusao-e-log-de-movimentacoes.md#padrão-universal-de-estado-autoria-e-exclusão-lógica) está confirmado. O schema [audit](../audit/readme.md) tem regras próprias de eventos imutáveis e não recebe esse bloco de CRUD. A tabela abaixo inclui também a identificação do registro, com tipos físicos propostos:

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
| `gender`          | `text`         | A validar          | Gênero; opções de preenchimento a validar           |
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
| `users.units`          | `code text`, `name text`, `description text` opcional                    | Código e nome da unidade; endereço da unidade fica fora até necessidade confirmada |
| `users.sectors`        | `code text`, `name text`, `description text` opcional                    | Código e nome do setor; sem `unit_id`                                              |
| `users.contract_types` | `code text`, `name text`, `description text` opcional                    | Tipos configuráveis, sem valores semeados nesta etapa                              |
| `users.job_positions`  | `code text`, `name text`, `description text` opcional                    | Cargos configuráveis; sem associação obrigatória a setor ou unidade                |
| `users.roles`          | `code text`, `name text`, `description text` opcional                    | Papéis; `code = admin` é reservado e protegido contra edição comum                 |
| `users.permissions`    | `code text`, `resource text`, `action text`, `description text` opcional | Código reconhecido pelo serviço, recurso e operação                                |

`code` e `name` são obrigatórios; `resource` e `action` também, nas permissões. Unicidade de nomes e códigos cadastrais deve ser decidida por tabela. Códigos técnicos de papéis e permissões permanecem globalmente únicos, inclusive inativos, para não representar poderes diferentes no histórico. Nomes exibidos podem mudar sem alterar o código.

O catálogo de permissões acompanha capacidades implementadas. Criar um registro no painel não cria uma função nova nem faz o serviço reconhecê-la. A gestão cria papéis e associa permissões existentes.

### `users.role_permissions`

| Coluna                             | Tipo proposto                     | Descrição                                  |
| ---------------------------------- | --------------------------------- | ------------------------------------------ |
| `role_id`                          | `uuid`                            | FK obrigatória para `users.roles.id`       |
| `permission_id`                    | `uuid`                            | FK obrigatória para `users.permissions.id` |
| `status`                           | `text`                            | `active` concede; `inactive` revoga        |
| `created_at`, `updated_at`         | `timestamptz`                     | Criação e última alteração                 |
| `created_by`, `updated_by`         | `uuid`, opcionais                 | Autoria humana, conforme convenção comum   |
| `inactivated_at`, `inactivated_by` | `timestamptz` e `uuid`, opcionais | Momento e autor da revogação vigente       |

Proposta: PK composta por `role_id` e `permission_id`, sem `id` adicional. Revogar e reativar por atualização do mesmo par; audit preserva mudanças. A concessão exige usuário, papel, permissão e associação ativos.

Admin ativo recebe todas as permissões operacionais por uma regra central, inclusive novas permissões, sem depender de associações individuais. Identificá-lo pelo código reservado e protegido, não pelo nome exibido ou booleano editável pelo próprio usuário.

Hard delete exige papel `admin` mesmo que outro papel receba uma permissão com esse nome. Recomenda-se impedir exclusão, inativação ou rebaixamento do último admin ativo, inclusive em operações concorrentes. O primeiro admin exige procedimento controlado, ainda a desenhar.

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

| Acesso               | Administração pretendida                                                                       |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| RH                   | Cadastrar, ativar, inativar e atualizar dados, salário, contrato, cargo, setor e unidade       |
| Gestor de unidade    | Administrar os colaboradores da própria unidade, com as operações autorizadas para essa função |
| TI com papel `admin` | Todas as permissões, incluindo redefinição de senha e exclusão física                          |

Usar telas próprias para cada finalidade, compartilhando cadastro e funções. As permissões são atribuídas aos papéis; não criar tabela de autorizações por registro ou exigir concessão manual por colaborador. A equipe do gestor é determinada automaticamente pela unidade dele.

As operações devem conferir o papel, os campos permitidos e a unidade aplicável no serviço. Os detalhes de cada permissão de RH e gestores ainda serão validados; não conceder administração de papéis ou exclusão física a essas funções por consequência de poder editar o cadastro.

## Soft delete, duplicidades e relacionamentos

Padrão geral em [exclusão e auditoria](../../exclusao-e-log-de-movimentacoes.md).

- Usuário comum com permissão pode inativar dentro de seu escopo; isso não autoriza inativar qualquer registro.
- Consultas operacionais listam ativos. Ver inativos e reativar exige permissão própria.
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
| Conferir permissão     | Admin ou concessão vigente do papel, recurso, ação e escopo; negar por padrão     |
| Atualizar datas        | Compartilhar função de trigger entre metadados compatíveis                        |
| Registrar auditoria    | Compartilhar autoria, correlação e formato; cada domínio define campos permitidos |
| Inativar/reativar      | Validar estado, escopo, dependências e conflitos de unicidade                     |
| Excluir fisicamente    | Conferir admin ativo, validar FKs e auditar resultado confirmado                  |
| Editar cadastro        | Limitar campos: editar contato não autoriza mudar papel, salário ou liderança     |

Não duplicar autorização por tela ou criar uma RPC por campo. Também não expor RPC genérica que aceite qualquer tabela, coluna ou SQL do cliente. Reutilizar funções internas e oferecer operações públicas de domínio delimitadas.

Proposta: direitos do chamador por padrão; `SECURITY DEFINER` somente onde necessário, com `search_path` fixo, referências qualificadas e autorização explícita. Evitar políticas que consultem recursivamente a própria tabela protegida. Autoria vem da sessão ou serviço autenticado, nunca de identificador livre enviado pelo cliente/modelo.

Escolher schemas e RPCs expostos na API. Criar `users` não o publica automaticamente. Definir RLS e privilégios mínimos explicitamente, sem copiar grants amplos ou confiar no trigger antigo de `public`, que não cobre o novo schema. `audit` não aceita escrita arbitrária de clientes.

Papéis da aplicação diferem de `anon`, `authenticated` e `service_role` do Supabase/PostgreSQL. Admin da aplicação não recebe credencial privilegiada do banco.

O controle definido é por papel, funcionalidade e operação, com a equipe do gestor determinada pela unidade. Não implementar permissões individuais por registro. Concessões individuais do planejamento antigo não fazem parte deste desenho.

## Views, consultas e componentes

- Nenhuma view é necessária inicialmente. Começar com colunas explícitas e joins de FKs.
- Criar view somente para consulta estável compartilhada, com benefício e autorização demonstrados; não uma por tabela ou tela.
- Componentes previstos: formulário cadastral, seletor de cadastros ativos, estado ativo/inativo, listagem paginada, conflitos e confirmação de exclusão física para admin.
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

Para este conjunto inicial, a ordem validada é `01` → `02` → `03` → `04` → `05` → `06` → `07`, em uma única transação. Requer PostgreSQL com `gen_random_uuid()`, `auth.users`, `auth.uid()` e os papéis PostgreSQL `anon`, `authenticated` e `service_role`, já existentes no Supabase. O schema `users` deve estar ausente. Esses scripts não criam geo ou audit. Instalar os sete scripts de `geo` depois: `01_geo_tables.sql` acrescenta a FK de cidade, resolvendo a dependência entre os dois schemas. Audit continua separado.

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


## Executor do backend na VPS

Em 01/12/2026, apos autorizacao explicita, o papel tecnico next_backend recebeu somente os acessos necessarios a execucao. As categorias 05/06 refletem as politicas e grants conferidos no banco. Nao foram alterados dados pessoais, papeis dos colaboradores, grants de clientes ou estruturas das tabelas.

Pre-requisito de instalacao nova: provisionar next_backend antes das categorias de RLS/grants. O papel e global ao banco; senha/LOGIN sao provisionamento privado e nao entram nos SQLs. Nao reaplicar os scripts de criacao sobre a base existente. Escopo, colunas e validacoes em [ambiente do backend](../../../application/14-ambiente-backend-vps.md).
