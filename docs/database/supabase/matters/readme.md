# Schema `matters`: áreas e tipos de processo

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Data: 05/12/2026. Estado: **aplicado e conferido no Supabase em 05/12/2026**, com autorização explícita do usuário. Os SQLs contêm as tabelas, as views `practice_areas_overview` e `matter_types_overview`, e as funções `save_catalog`, `set_catalog_status` e `delete_catalog`. A gestão exige `settings.manage`/admin, e o hard delete é exclusivo de admin, com audit. Os dados de referência trazem as três áreas e os 15 tipos de ação da lista sugerida, aprovada pelo usuário em 05/12/2026.

## Nome do schema

**`matters`** é o termo usado na advocacia em inglês para o caso que o escritório conduz. Ele cobre tanto o processo judicial quanto o requerimento administrativo, como um pedido no INSS, comum no previdenciário. As alternativas são mais estreitas:

- `lawsuits` se limita a ações judiciais;
- `cases` é genérico.

**O nome do schema ainda precisa ser confirmado pelo usuário.**

## Decisões confirmadas pelo usuário

1. O escritório trabalha em **três áreas iniciais**: Previdenciário, Trabalhista e Consumidor. São registros de tabela, então novas áreas podem ser criadas.
2. Cada área tem vários **tipos de ação**, e cada tipo pertence a uma área. Por exemplo, Previdenciário → auxílio por incapacidade temporária.
3. Os tipos usam o **nome oficial** usado em tribunais e escritórios, não os apelidos simplificados de hoje.
4. No cadastro do lead, o usuário escolhe a área e depois o tipo dentro dela.

## Tabelas propostas

O bloco universal de estado, autoria e inativação fica implícito nas duas tabelas.

### `matters.practice_areas`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `name` | `varchar(80)` | Obrigatório; único sem diferenciar maiúsculas |
| `sort_order` | `integer` | Posição na lista |

Dados de referência: Previdenciário (1), Trabalhista (2), Consumidor (3).

### `matters.matter_types`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `practice_area_id` | `uuid` | FK obrigatória para `matters.practice_areas` |
| `name` | `varchar(160)` | Nome oficial; único por área, sem diferenciar maiúsculas |
| `sort_order` | `integer` | Posição dentro da área |

O lead guarda só `matter_type_id`; a área é lida pelo tipo. Assim, os dois valores nunca se contradizem.

## Tipos de ação iniciais (aprovados em 05/12/2026)

Os nomes oficiais abaixo são uma sugestão. Só entram como dados de referência depois da aprovação do usuário.

**Previdenciário.** Vários benefícios mudaram de nome com a EC 103/2019.

| Nome oficial | Nome popular |
| --- | --- |
| Auxílio por incapacidade temporária | auxílio-doença |
| Aposentadoria por incapacidade permanente | aposentadoria por invalidez |
| Benefício de Prestação Continuada (BPC/LOAS) | — |
| Aposentadoria por idade, aposentadoria por tempo de contribuição, aposentadoria especial | — |
| Pensão por morte, salário-maternidade, auxílio-acidente, auxílio-reclusão | — |

**Trabalhista.** A ação costuma ser a reclamação trabalhista, e o que varia são os pedidos: verbas rescisórias, reconhecimento de vínculo empregatício, horas extras, adicional de insalubridade ou periculosidade. **É preciso definir** se "tipo" aqui é a ação ou o pedido principal.

**Consumidor:**
- ação declaratória de inexistência de débito;
- ação de indenização por danos morais e materiais;
- ação revisional de contrato bancário;
- ação de repetição de indébito.

## Pontos em aberto

1. Confirmar o nome `matters` para o schema.
2. Aprovar ou ajustar a lista inicial de tipos de ação em cada área.
3. Na área Trabalhista, definir se o tipo é a ação ou o pedido principal.
4. Definir quem cria e edita áreas e tipos. Sugestão: a permissão existente `settings.manage`, como os demais catálogos, numa aba de Configurações.

## Processos, estágios e atividades (implementação de teste, 06/12/2026)

> **Implementação de teste, não oficial. Aplicada no Supabase em 06/12/2026** (com autorização do usuário; `matters.cases` estava vazia, sem migração de registros) e conferida em transação desfeita: criação nas vias administrativa e judicial, avanço até o judicial, recusa de atividade antiga, tipo de outra área e avanço com processo encerrado. Decidida com o usuário em 06/12/2026 para começar a gestão de processos. Deve mudar quando atendimento, contexto e financeiro existirem. Pendente de decisão do usuário: se o fluxo de estágios e atividades fica **único para todos** (como agora), **por área** ou **por tipo de ação**.

### Ideias centrais

- **Um processo só, do administrativo ao judicial.** A via (administrativa ou judicial) é do **estágio**, não do processo. Um processo previdenciário passa pelos estágios administrativos e, se o pedido for negado, segue para os judiciais sem criar outro processo. Quem começa direto na Justiça (comum no consumidor) inicia no primeiro estágio judicial.
- **Dois números no mesmo processo:** `protocol_number` (requerimento administrativo) e `lawsuit_number` (número CNJ da ação), ambos opcionais e preenchidos à medida que o processo avança.
- **Estágio e atividade:** o estágio é o bloco maior (Requerimento, Ajuizamento, Sentença…); a atividade é o que se faz dentro dele (Reunir documentação, Protocolar requerimento…). Ao concluir a atividade atual, o processo recebe a próxima; ao concluir a última do estágio, passa ao primeiro do estágio seguinte, sem pular. A conclusão é manual nesta versão; a conclusão automática por eventos (documentos recebidos, atendimento, aviso ao cliente) fica para depois.
- **Situação ≠ estágio ≠ status.** O estágio diz **onde** o processo está no fluxo; a situação diz **como** ele está (Em andamento, Êxito, Sem êxito, Inviável, Arquivado); `status` continua sendo só ativo/inativo. Uma situação que encerra (`closes_case`) congela o avanço até o processo ser reaberto com uma situação que não encerra.
- **Decisão administrativa:** deferido, o usuário encerra com Êxito; indeferido, conclui a atividade e o processo segue para o primeiro estágio judicial.
- **Fluxo único nesta versão:** todos os processos seguem a mesma lista de estágios e atividades.

O bloco universal de estado, autoria e inativação fica implícito em todas as tabelas abaixo.

### `matters.case_situations`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `name` | `varchar(80)` | Obrigatório; único sem diferenciar maiúsculas |
| `sort_order` | `integer` | Posição; a primeira situação ativa que não encerra é a inicial |
| `closes_case` | `boolean` | Encerra o processo (Êxito, Sem êxito, Inviável, Arquivado) |

### `matters.case_stages`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `name` | `varchar(80)` | Obrigatório; único sem diferenciar maiúsculas |
| `track` | `text` | `administrative` ou `judicial` |
| `sort_order` | `integer` | Ordem do fluxo; únicos entre os estágios |

### `matters.case_activities`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `stage_id` | `uuid` | FK obrigatória para `matters.case_stages` |
| `name` | `varchar(120)` | Obrigatório; único por estágio |
| `sort_order` | `integer` | Ordem dentro do estágio; única por estágio |

Todo estágio usado no fluxo tem ao menos uma atividade.

### `matters.cases` (processo)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `client_id` | `uuid` | FK obrigatória para `customers.clients` |
| `practice_area_id` | `uuid` | FK obrigatória para `matters.practice_areas` (Previdenciário, Consumidor, Trabalhista…) |
| `matter_type_id` | `uuid` | FK obrigatória: tipo de ação **principal**, da mesma área |
| `responsible_user_id` | `uuid` | FK obrigatória para `users.users`: responsável pelo processo |
| `protocol_number` | `varchar(40)` | Opcional: protocolo do requerimento administrativo |
| `lawsuit_number` | `varchar(20)` | Opcional: número CNJ só com dígitos (20), com máscara na tela |
| `stage_id` | `uuid` | FK obrigatória: estágio atual |
| `activity_id` | `uuid` | FK obrigatória: atividade atual, do estágio atual |
| `situation_id` | `uuid` | FK obrigatória para `matters.case_situations` |

Na criação, a pessoa escolhe se o processo começa na via administrativa ou na judicial: o app envia o primeiro estágio daquela via (`stage_id`, lido em `case_flow`). O trigger recusa outro estágio e preenche a primeira atividade e a situação inicial; `client_id`, `stage_id` e `activity_id` não são alterados por UPDATE direto (o avanço é de `advance_case`).

### `matters.case_matter_types` (tipos de ação secundários)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `case_id` | `uuid` | FK obrigatória para `matters.cases` |
| `matter_type_id` | `uuid` | FK obrigatória para `matters.matter_types`; diferente do principal |

Único por par processo e tipo. Remover um secundário inativa o vínculo; incluí-lo de novo reativa. Os secundários são da mesma área do processo e diferentes do principal, até 20 ativos (trigger). Trocar a área do processo inativa os secundários da área antiga; trocar o principal inativa o secundário igual a ele.

### `matters.case_progress` (histórico do fluxo)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `case_id` | `uuid` | FK obrigatória para `matters.cases` |
| `kind` | `text` | `started`, `activity_completed` ou `situation_changed` |
| `stage_id` | `uuid` | FK obrigatória: estágio em que o registro aconteceu |
| `activity_id` | `uuid` | FK: atividade iniciada ou concluída |
| `situation_id` | `uuid` | FK: nova situação, em `situation_changed` |

Quem e quando ficam em `created_by`/`created_at`. O histórico é do negócio (linha do tempo do processo); `audit.events` continua registrando as movimentações das tabelas.

### Escrita direta (sem RPC de CRUD)

Criar, editar, inativar/reativar e excluir são `INSERT`/`UPDATE`/`DELETE` direto nas tabelas, sem função intermediária. Valem para qualquer usuário ativo logado.

- **Acesso:** RLS em `cases` e `case_matter_types` com `users.current_actor_id() IS NOT NULL` (usuário logado e ativo) para SELECT, INSERT, UPDATE e DELETE. O SELECT direto vale só para as colunas necessárias às escritas (`id` e chaves do vínculo); a leitura das telas continua nas views.
- **Colunas graváveis (grants por coluna):** `cases` INSERT `client_id`, `practice_area_id`, `matter_type_id`, `responsible_user_id`, `protocol_number`, `lawsuit_number`, `stage_id`; UPDATE `practice_area_id`, `matter_type_id`, `responsible_user_id`, `protocol_number`, `lawsuit_number`, `situation_id`, `status`. `case_matter_types` INSERT `case_id`, `matter_type_id`; UPDATE `status`. Os campos universais são do trigger `set_record_metadata`.
- **Validação no banco:** CHECKs e FKs das tabelas (CNJ com 20 dígitos, tipo principal da área por FK composta) e triggers `matters.check_case` / `matters.check_case_matter_type`: cliente, área, tipos e responsável ativos ao escolher; estágio inicial; situação ativa e processo ativo para mudar a situação.
- **Histórico:** trigger registra `started` na criação e `situation_changed` ao mudar a situação. `advance_case` continua função (fluxo com trava de atividade).
- **Hard delete:** `DELETE` direto em `cases`; histórico, secundários e referências a documentos saem em cascata, cada linha com evento em audit pelos triggers. Arquivos na pasta do processo impedem a exclusão (FK `documents.documents.case_id` RESTRICT, erro `23503`).
- **Áreas e tipos de ação** (`practice_areas`, `matter_types`): mesma regra de escrita direta; não há tela de gestão ainda.
- **Views** com `users.session_access`: `cases_overview` (lista, com `search` por números, cliente, CPF/CNPJ e tipo principal), `client_cases` (pastas de processo do cliente, com `label`), `case_options` (seletores e filtros), `case_flow` (estágios com atividades), `case_situations_overview` e `case_progress_overview`.

### Registros do sistema pela Sophia

O processo usa o contrato de proposta, confirmação e resultado por item. A criação recebe cliente ativo, responsável, área, tipo principal e via inicial. Protocolo, CNJ e tipos secundários são opcionais. O primeiro estágio ativo é consultado para a via escolhida e o banco define atividade e situação iniciais. A edição usa os mesmos campos graváveis do formulário, incluindo situação e tipos secundários. Para identificar um processo existente, use número CNJ, protocolo administrativo ou a referência da consulta. Um número ambíguo exige esclarecimento. Exclusão, inativação e reativação seguem as regras da tabela. O avanço de etapa continua sendo o fluxo próprio `advance_case`.

O backend lê `cases_overview` para o estado atual e duas projeções protegidas pela sessão, `case_record_details` e `case_record_options`, para preparar a proposta. `case_record_details` reúne os números, rótulos e valores editáveis do processo. `case_record_options` reúne os catálogos ativos e o primeiro estágio ativo por via. A confirmação usa RLS e grants por coluna para `edict_backend`; a alteração do processo e dos vínculos secundários é feita na mesma transação.

As views, políticas e grants foram aplicados em 15/12/2026. Uma transação revertida com `edict_backend` confirmou a criação nas duas vias, a consulta de estágio e atividade, a edição de tipos secundários, a inativação, a reativação e a exclusão. Sem sessão, as views devolveram zero registros.

### Fluxo único inicial (teste)

| Via | Estágio | Atividades |
| --- | --- | --- |
| Administrativa | Preparação | Reunir documentação; Conferir documentação |
| Administrativa | Requerimento administrativo | Protocolar requerimento; Acompanhar exigências |
| Administrativa | Decisão administrativa | Aguardar decisão; Avisar cliente da decisão |
| Judicial | Preparação judicial | Reunir documentação complementar; Elaborar petição inicial |
| Judicial | Ajuizamento | Distribuir ação |
| Judicial | Instrução | Acompanhar perícias e audiências |
| Judicial | Sentença | Aguardar sentença; Avisar cliente da sentença |
| Judicial | Recurso | Avaliar recurso; Acompanhar recurso |

Situações iniciais: Em andamento; Êxito, Sem êxito, Inviável e Arquivado (encerram).

### Desktop

- **Sem título (06/12/2026):** o processo não tem nome; é identificado pelo número do processo (CNJ) ou do protocolo e, sem número, pelo tipo de ação principal.
- **Página Processos** (`#/processos`): tabela única, sem abas. Colunas: Número (processo e protocolo, um por linha), Tipo de ação, Responsável, Estágio, Situação, Atualizado em e Ações (Andamento, Editar, Inativar/Ativar, Excluir). Busca única por número, cliente, CPF/CNPJ ou tipo de ação; filtros por área, tipo principal, responsável, estágio, situação e status.
- **Cadastro:** via inicial (só na criação) → número conforme a via (administrativa: protocolo; judicial: processo CNJ; na edição, os dois) → cliente → responsável → área → tipo principal → secundários.
- **Clientes → Processos:** ícone na coluna Ações de Clientes abre os processos daquele cliente, com a mesma tabela e o cadastro sem o campo cliente.
- **Pasta do cliente:** cada processo é a sua pasta (`clients/{cliente}/lawsuits/{processo}/` no Backblaze). "Novo processo" na pasta abre o mesmo modal, com o cliente já escolhido.
