# Schema `customers`: leads, guias e clientes

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Data: 05/12/2026. Estado: **aplicado e conferido no Supabase em 05/12/2026**, após autorização explícita do usuário, numa transação junto com `matters` e as três permissões. Testes de sessão feitos com ROLLBACK passaram. Com admin: criar e listar leads, ler opções, recusar CPF mascarado e gravar audit sem dados pessoais. Sem permissão comercial: zero leads, zero opções e gravação recusada. Os schemas foram expostos ao PostgREST; chamadas anônimas recebem 42501. A página Comercial foi construída no desktop (ver abaixo).

## Objetivo

O escritório capta leads e parte deles vira cliente. A captação conta com **guias**: pessoas que moram perto das unidades, conhecem a região e indicam clientes. Os guias são pagos, então cada lead registra por qual guia chegou.

O ADVBox serve de referência de cadastro completo de cliente. O Edict separa a captação (leads) do cadastro completo (clientes).

## Decisões confirmadas pelo usuário

1. **Leads e clientes ficam em tabelas separadas.** Na conversão, o Edict leva os dados já conhecidos para o formulário de cliente, e o usuário completa o cadastro.
2. **Guias:** cadastro simples, somente nome, `notes` e o bloco universal (que já inclui `status`). O lead tem FK opcional para o guia.
3. **Situação do lead:**
   - É uma tabela, `lead_situations`, com `sort_order` para a ordem da lista.
   - Situações iniciais, na ordem: Documentação completa, Em análise, Pendente. Protocolado foi removido em 05/12/2026.
   - `status` fica reservado ao ativo/inativo universal; o estado de negócio de qualquer registro se chama situação (`situation`), na tela "Situação".
4. **Lead:**
   - **Obrigatórios:** nome, CPF, tipo de processo, unidade e situação.
   - **Opcionais:** telefone, endereço (rua e número num único campo), bairro, cidade, guia e `notes` (até 3000 caracteres).
5. **Unidade:** vem por padrão do perfil de quem cadastra e pode ser alterada no formulário. A autoria segue o padrão universal.
6. **Cidade:** `city_id` (IBGE) ou `city_name` (distrito ou vilarejo sem registro próprio), nunca os dois.
   - Há um único campo: a pessoa pesquisa e, ao escolher uma opção, o Edict grava só o ID.
   - Texto digitado que não vira uma opção escolhida é gravado em `city_name`, ao sair do campo ou pela opção "Usar “…” (sem cadastro no IBGE)".
7. **CPF:** segue o padrão de `users`. O formulário remove a máscara (`cpfDigits`) e grava só os 11 dígitos; a máscara (`formatCpf`) existe apenas na tela. Não há validação de dígitos verificadores nem unicidade. Telefone segue a mesma regra.
8. **Comercial:**
   - A sidebar ganha a página **Comercial**, com duas abas: **Comercial externo** e **Comercial online**.
   - Cada lead pertence a uma das duas (`channel`: `external` ou `online`).
   - Cada pessoa vê somente a aba que sua permissão libera. Admin vê tudo.
   - Usuários sem acesso comercial não veem a página.
9. **Permissões:**
   - `commercial_external.access` e `commercial_online.access` permitem ver e cadastrar leads da respectiva aba.
   - `leads.manage` permite editar, alterar a situação e inativar leads nas abas acessíveis, além de gerenciar guias e situações de leads.
   - Hard delete é exclusivo de admin, com evento em `audit`.
10. **Tipo de processo:** fica no schema [`matters`](../matters/readme.md). O lead guarda só o tipo, e a área vem dele.

## Estrutura

| Objeto | Conteúdo |
| --- | --- |
| `lead_situations` | `name` (80, único sem diferenciar maiúsculas), `sort_order` |
| `guides` | `name` (120), `notes` (3000) |
| `leads` | `channel`, `name` (120), `cpf` (11 dígitos), `phone` (10–13 dígitos), `address` (200), `neighborhood` (120), `city_id`/`city_name`, `unit_id`, `matter_type_id`, `guide_id`, `situation_id`, `notes` (3000) |
| `session_permissions`, `channel_access` | Views privadas com as permissões da sessão (admin recebe todas) e as abas acessíveis |
| `leads_overview`, `lead_edit_details`, `lead_options`, `lead_filter_options` | Leitura de lista, formulário e opções; filtradas pelas abas acessíveis |
| `guides_overview`, `lead_situations_overview` | Leitura dos auxiliares para quem tem `leads.manage` |
| `check_lead` | Trigger: o tipo de ação escolhido precisa ter área ativa |

Todas as tabelas têm o bloco universal, metadados por `users.set_record_metadata` e eventos em `audit.events` sem dados pessoais. Os clientes leem pelas views protegidas.

**Escrita direta (06/12/2026, decisão do usuário):** sem RPC de CRUD. Leads, clientes, origens, guias e situações de leads são `INSERT`/`UPDATE`/`DELETE` direto, por qualquer usuário logado e ativo (RLS com `users.current_actor_id()`), com grants por coluna. O canal do lead e o lead de origem do cliente são gravados só na criação (sem grant de UPDATE). Validações: CHECKs das tabelas (CPF/CNPJ, telefone, CEP, cidade por id ou texto, RG só PF) e triggers `users.require_active_references` (unidade, tipo de ação, situação, guia, cidade, estado, origem, lead e usuário escolhidos precisam estar ativos) e `customers.check_lead`. O app envia os textos já aparados e `NULL` nos vazios. FKs RESTRICT bloqueiam a exclusão de registros em uso. As funções antigas (`save_lead`, `save_client`, `save_origin`, `save_catalog` e as de status/exclusão) foram removidas.

**Gerenciamento pela Sophia (08/12/2026).** A implementação usa as mesmas views, validações e triggers no cadastro de clientes. As políticas `sophia_client_*` e os grants correspondentes dão ao papel técnico `edict_backend` o acesso necessário para verificar a proposta e aplicá-la sob a identidade do usuário ativo. A sessão é limitada à transação. A leitura direta da tabela pelo executor se restringe a `id`, `status` e `updated_at`. Os dados de revisão e opções vêm das views autorizadas. Os blocos Sophia dos arquivos 05 e 06 foram aplicados no Supabase em 08/12/2026 pela conexão administrativa da raiz e conferidos como `edict_backend`. Os arquivos completos são espelhos para criação de schema novo. O fluxo e o estado de ativação estão em [Gerenciamento de registros pela Sophia](../../../application/21-contrato-de-subagentes.md#gerenciamento-de-registros-pela-sophia).

**Leads pela Sophia e repetição de CPF (decisões do usuário em 08/12/2026; aplicado no Supabase no mesmo dia pela conexão administrativa e conferido como `edict_backend`, com testes em ROLLBACK).**

- **Lead pode repetir CPF.** A repetição é sinalizada internamente, sem campo editável. `leads_overview.same_cpf_count` conta os **outros** leads com o mesmo CPF, em qualquer canal e status. A contagem é calculada na leitura, sem coluna gravada, e se ajusta sozinha quando um lead é excluído ou tem o CPF corrigido. O índice `leads_cpf_idx` sustenta a contagem e a busca por CPF. Na tabela do Comercial, o "!" ao lado do CPF indica a repetição. O tooltip informa a quantidade, e o clique filtra por aquele CPF.
- **Um cliente por CPF/CNPJ (09/12/2026).** Índice único `clients_document_key`, ativo ou inativo; a tela mostra "Já existe cliente com este CPF/CNPJ" e a Sophia bloqueia o item, pedindo reativação do inativo. `client_options` ganhou `sort_order` (sempre 0), no formato das opções de leads.
- **Conversão pela Sophia (09/12/2026).** Clientes usam o contrato universal (lote de até 50). Criar cliente com o CPF de um lead ativo ainda sem cliente é a conversão desse lead (o mais recente, se o CPF se repetir): o cartão diz "Converter em cliente", grava `lead_id` e completa com os dados do lead (telefone, endereço, bairro, cidade, origem, unidade e anotações) o que a pessoa não informou. `edict_backend` recebeu INSERT em `clients.lead_id` para isso. O gatilho `clients_lead_situation` marca o lead como Documentação completa, como na tela.
- **Lead não é criado para quem já é cliente.** `check_lead` recusa o `INSERT` (ou a troca de CPF) quando há cliente, ativo ou inativo, com esse CPF em `clients.document`. A recusa usa a mensagem `lead_client_exists` (SQLSTATE `23505`). A tela e a Sophia informam que o cliente já tem cadastro completo na página Clientes. A conversão de lead em cliente não é afetada.
- **Criação pela Sophia, em lote, no chat.** O lote tem até 50 leads, com um cartão por lead. Os dados vêm só do que a pessoa informou.
  - **Comercial externo ou Comercial online:** a pessoa informa a modalidade, que fica definida na criação. A Sophia pergunta diretamente qual das duas quando falta essa escolha.
  - **Situação:** "Pendente" quando não informada.
  - **Unidade:** a do perfil quando não informada.
  - **Tipo de processo:** obrigatório e informado pela pessoa. A Sophia consulta a lista ativa em `customers.lead_options`, com origem em `matters.matter_types`, também usada pelo formulário do lead.
  - **Nomes de catálogo** (tipo de processo, cidade, situação, guia, origem): a busca ignora acentos e maiúsculas. Guias e origens aceitam palavras em ordem. Tipos de processo também aceitam palavras em outra ordem e oferecem nomes cadastrados para esclarecer correspondências ambíguas ou aproximadas.
  - **Itens bloqueados:** aparecem no cartão com o motivo e nunca são gravados (CPF de cliente existente, dado inválido ou referência não encontrada). O CPF repetido em outros leads só gera aviso.
  - **Confirmação:** a pessoa pode tirar itens antes de confirmar. A gravação recusa antes os CPFs que viraram cliente e insere os demais num único `INSERT` (os triggers rodam por linha). Se o banco recusar o lote, cada lead é regravado em savepoint próprio: a falha de um não desfaz os outros, e o cartão mostra o resultado de cada um.
  - **Acesso de `edict_backend` (contrato universal de cadastros, aplicado em 08/12/2026):** políticas `sophia_lead_select/insert/update/delete`, leitura de `leads_overview`, `lead_options` e `lead_edit_details`, `SELECT (id,status,updated_at)`, `INSERT` e `UPDATE` das colunas do formulário (o canal só na criação) e `DELETE` em `leads`. As alterações gravam só as colunas pedidas, sem ler os dados da tabela. A confirmação por voz fica para etapa posterior.
- **Clientes não podem ser duplicados** (CPF/CNPJ em `document`). A trava (índice único e checagem da Sophia, com oferta de reativar o inativo) é a etapa seguinte.

Para a ponte Electron consultar os schemas, `customers` e `matters` entram em `pgrst.db_schemas` do papel `authenticator`.

## Página Comercial no desktop

- **Sidebar:** o botão Comercial (ícone de maleta) só aparece quando a pessoa tem `commercial_external.access`, `commercial_online.access` ou é admin.
- **Abas:** as rotas são `#/comercial/externo` e `#/comercial/online`, e cada aba aparece só com a permissão correspondente. O componente é `src/components/commercial/CommercialPage.tsx`.
- **Tabela de leads:** usa os componentes globais (`DataTable`, filtros, modal fixo `user`).
  - Lotes de 100 linhas e opções de 20.
  - Filtros, nesta ordem: CPF, Nome, Tipo de processo, Cidade, Unidade, Guia, Situação; Status aparece só para admin.
  - CPF, nome e cidade vêm da view `lead_filter_options` (por página, só com valores de leads visíveis à sessão). A busca de CPF ignora máscara e espaços.
  - Quem não é admin vê só leads ativos: as views (`leads_overview`, `lead_filter_options`, `guides_overview`, `lead_situations_overview`) aplicam `status='active' OR users.admin_access`.
  - A tabela não exibe a coluna Status.
- **Formulário:** quatro grupos (Dados do lead, Processo, Endereço e Captação).
  - O tipo de processo só abre depois da área e filtra por ela.
  - A cidade é um único campo de busca que aceita texto livre.
  - A unidade vem do perfil, e CPF e telefone saem só com dígitos.
- **Ações por permissão:**
  - Editar e inativar aparecem só com `leads.manage`.
  - Excluir aparece só para admin.
- **Ponte:** `window.edict.leads`, com contrato em `shared/leads.ts`. A leitura vai direto às views de `customers` pelo Supabase do processo principal, e as escritas usam as RPCs.
- **Testes:** `tests/commercial.spec.ts` cobre o admin com as duas abas e o cadastro, a pessoa só com acesso ao online (sem editar e com cidade em texto livre) e a pessoa sem permissão (sem o botão Comercial).
- **Ainda não feito:**
  - telas de gestão de guias, situações de leads, áreas e tipos de ação (os dados e as RPCs já existem);
  - busca por nome ou CPF;
  - conversão de lead em cliente.

## Ordem de instalação

1. `users`, `geo` e `audit`.
2. `matters`, nos arquivos 01 a 07.
3. `customers`, nos arquivos 01 a 07.
4. As três permissões novas em `users/07_users_reference_data.sql`.

## Clientes e origens (05/12/2026)

Aplicado e conferido no Supabase com ensaio em ROLLBACK, a pedido do usuário. O schema continua `customers`; a tabela é `clients` (o termo da advocacia para a relação advogado-cliente).

- **`customers.clients`:**
  - Pessoa física (`individual`, padrão) ou jurídica (`company`), com as mesmas colunas; a tela muda os rótulos (Nome/Razão social, CPF/CNPJ) e oculta o RG na pessoa jurídica.
  - `document` guarda só dígitos (11 ou 14, conforme o tipo). `identity_number` é o RG.
  - `phone` e `postal_code` também guardam só dígitos.
  - Endereço: `address` (rua e número), `neighborhood`, cidade e estado. Com `city_id` (IBGE), o estado é derivado; com texto livre, `city_name` e `state_id` opcional.
  - Captação: `unit_id` (padrão: unidade do perfil) e `origin_id`. `lead_id` é único e liga o cliente ao lead convertido.
  - `notes` (3000) chega enriquecido quando o cliente vem de um lead.
- **`customers.origins`:** origem da captação, com `name` único, `user_id` opcional (um usuário pode ter várias origens) e `description`. Os leads também ganharam `origin_id`.
- **Acesso:**
  - Clientes: qualquer usuário ativo vê, cadastra, edita e inativa (`client_access`).
  - Inativos e hard delete: só admin.
  - Origens: gestão por `settings.manage`/admin, em Configurações → Origens.
- **CEP:** `customers.resolve_postal_city` resolve a cidade do ViaCEP pelo código IBGE para qualquer usuário ativo, sem importar CEPs. A consulta não sobrescreve campos editados enquanto ela rodava.
- **Página Clientes:**
  - Página única, sem abas. As origens ficam em Configurações → Origens. Os documentos serão acessados pela ação do próprio cliente; a antiga busca de PDFs por CPF saiu da interface e continua disponível para a Sophia.
  - Tabela: Nome, CPF/CNPJ, Bairro, Cidade, Origem e Ações.
  - Filtros: Nome ou CPF/CNPJ (um único campo, com busca de documento por dígitos), Bairro, Cidade, Origem e Status (só admin).
- **Conversão:**
  - Na tabela de leads, "Converter em cliente" abre o formulário de cliente com nome, CPF, telefone, endereço, cidade, unidade, origem e anotações do lead.
  - Depois de salvo, a ação some daquele lead (`leads_overview.client_id`).
  - Ao criar lead ou cliente, a origem é sugerida quando há exatamente uma origem vinculada a quem cadastra.
- **Dados fictícios:** em 05/12/2026, a pedido do usuário, foram inseridos 200 clientes de MG e BA e 8 origens fictícias. Os CPFs e CNPJs têm dígito verificador propositalmente inválido, e os registros trazem `notes = 'Registro fictício para testes.'` para identificação e remoção. Eles não estão nos SQLs versionados.
- **Testes:** `tests/clients.spec.ts`.

## Pontos em aberto

1. **Conversão:** o lead convertido continua na lista de leads, sem a ação de converter. Falta decidir se ele deve mudar de situação ou sair da lista.
2. **Tipos de ação:** a lista inicial ainda precisa ser aprovada. Sem nenhum tipo cadastrado, não é possível criar leads (ver `matters`).

## Ajuste de 05/12/2026

Aplicado com autorização numa transação, após ensaio com ROLLBACK:

- Protocolado removido, com evento em `audit`.
- `lead_statuses` virou `lead_situations`, e `lead_status_id` virou `situation_id`.
- `street` e `street_number` viraram `address` (200).
- As views foram recriadas, as funções atualizadas e os grants reaplicados.
- Não havia leads cadastrados.

## Situação do lead ao virar cliente (08/12/2026)

Decisão do usuário: promover um lead a cliente significa que a documentação ficou completa. Quando um cliente é criado (ou passa a apontar) para um lead (`customers.clients.lead_id`), o trigger `clients_lead_situation` atualiza a situação desse lead para **Documentação completa**. O catálogo `customers.lead_situations` é procurado pelo nome, só entre os ativos; se não houver uma situação ativa com esse nome, nada muda. Vale para todas as portas de entrada: tela de Comercial, Sophia e escrita direta. A função é `SECURITY DEFINER`, para o backend não precisar de UPDATE em `customers.leads`. A autoria e o audit da alteração seguem os triggers do lead. Os leads já convertidos antes dessa regra foram atualizados uma única vez, na aplicação.

## Exclusão definitiva com tudo (08/12/2026)

Decisão do usuário: excluir um cliente apaga tudo o que é dele, sem guardar nada. O lead e o cliente da mesma pessoa são independentes: excluir um não apaga o outro.

| Ao excluir | Vai junto | Fica |
| --- | --- | --- |
| Cliente | Documentos da pasta com os arquivos no armazenamento, leituras e vínculos (inclusive com demandas e processos); processos (`matters.cases`, em cascata no andamento, tipos secundários e referências); movimentações e demandas registradas só no cliente | O lead (`clients.lead_id` não é apagado); movimentações e demandas também ligadas ao lead, que ficam só com o lead |
| Lead | Movimentações e demandas registradas só no lead | O cliente que veio dele (`clients.lead_id` vira nulo); o que também é do cliente |

- O contexto é tratado pelo trigger `remove_person_context` (BEFORE DELETE em `clients` e `leads`, `SECURITY DEFINER`).
- Os processos vão pela FK `matters.cases.client_id ON DELETE CASCADE`. `context.demand_documents.document_id` passou a `ON DELETE CASCADE`, porque é associação pura.
- `documents.documents.client_id` continua `RESTRICT`: os documentos saem antes, pelo backend, que também apaga os arquivos no armazenamento. Excluir o cliente direto no banco, com documentos na pasta, continua recusado, para nenhum arquivo ficar órfão.
- A exclusão do cliente passa pelo backend (`POST /v1/clients/:id/delete`), igual para a tela e para a Sophia: numa transação, `delete_client_document` em cada documento e depois `DELETE` do cliente. Só depois da confirmação da transação os arquivos são apagados do armazenamento. Antes de confirmar, a tela mostra o que será apagado (`GET /v1/clients/:id/removal`).
- Cada registro apagado gera evento em audit pelos triggers de origem.
