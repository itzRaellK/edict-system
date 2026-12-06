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
| `name` | `varchar(160)` | Título do processo; único por cliente |
| `practice_area_id` | `uuid` | FK obrigatória para `matters.practice_areas` (Previdenciário, Consumidor, Trabalhista…) |
| `matter_type_id` | `uuid` | FK obrigatória: tipo de ação **principal**, da mesma área |
| `responsible_user_id` | `uuid` | FK obrigatória para `users.users`: responsável pelo processo |
| `protocol_number` | `varchar(40)` | Opcional: protocolo do requerimento administrativo |
| `lawsuit_number` | `varchar(20)` | Opcional: número CNJ só com dígitos (20), com máscara na tela |
| `stage_id` | `uuid` | FK obrigatória: estágio atual |
| `activity_id` | `uuid` | FK obrigatória: atividade atual, do estágio atual |
| `situation_id` | `uuid` | FK obrigatória para `matters.case_situations` |

Na criação, a pessoa escolhe se o processo começa na via administrativa ou na judicial (`start_track`, só no envio, não gravado): o processo recebe o primeiro estágio daquela via, sua primeira atividade e a situação inicial.

### `matters.case_matter_types` (tipos de ação secundários)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `case_id` | `uuid` | FK obrigatória para `matters.cases` |
| `matter_type_id` | `uuid` | FK obrigatória para `matters.matter_types`; diferente do principal |

Único por par processo e tipo. Remover um secundário inativa o vínculo; incluí-lo de novo reativa.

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

### Funções e views

- `save_case(p_id, p_data)`: cria e edita; campos `client_id`, `name`, `practice_area_id`, `matter_type_id`, `secondary_matter_type_ids` (lista completa, aplicada como delta), `responsible_user_id`, `protocol_number`, `lawsuit_number` e, só na criação, `start_track`.
- `advance_case(p_id, p_activity_id)`: conclui a atividade atual (a informada precisa ser a atual, evitando avanço duplo) e atribui a próxima.
- `set_case_situation(p_id, p_situation_id)`: muda a situação; encerrar congela o avanço.
- `set_case_status(p_id, p_status)`: ativo/inativo, como antes.
- Views com `users.session_access`: `cases_overview` (lista), `client_cases` (pasta do cliente), `case_flow` (estágios com atividades), `case_situations_overview` e `case_progress_overview`.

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
