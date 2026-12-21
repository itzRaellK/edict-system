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

## Processos, fases e etapas (21/12/2026)

> Aplicado no Supabase em 21/12/2026, no lugar do desenho de teste de 06/12 (estágios, atividades e situações). Os 129 processos fictícios foram mantidos, cada um na etapa correspondente. Decisão do usuário; os nomes Fase e Etapa podem mudar no futuro.

### Ideias centrais

- **Fase** é a parte maior (Administrativo, Judicial, Encerramento) e **Etapa** é onde o processo está dentro dela. Não existem mais estágio, atividade, via nem situação do processo.
- O processo aponta só para a etapa (`step_id`); a fase vem dela.
- Ele pode ir para **qualquer etapa** ativa, inclusive voltar. Uma fase com `closes_case` encerra o processo. Um processo novo não pode começar nela.
- `status` continua sendo só ativo/inativo. Processo inativo não muda de etapa.
- **Sem título:** o processo é identificado pelo número (CNJ ou protocolo) e, sem número, pelo tipo de ação principal.

| Fase | Etapas |
| --- | --- |
| Administrativo | Preparação, Requerimento, Decisão |
| Judicial | Preparação, Ajuizamento, Instrução, Sentença, Recurso |
| Encerramento | Pagamento, Sem êxito, Inviável, Arquivado |

### `matters.case_phases` e `matters.case_steps`

| Tabela | Colunas próprias | Regra |
| --- | --- | --- |
| `case_phases` | `name`, `sort_order`, `closes_case` | Nome e ordem únicos |
| `case_steps` | `phase_id`, `name`, `sort_order` | Nome e ordem únicos dentro da fase |

Ainda não há tela para editar fases e etapas.

### `matters.cases` (processo)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `client_id` | `uuid` | Cliente ativo na criação; não muda depois |
| `practice_area_id`, `matter_type_id` | `uuid` | O tipo principal pertence à área |
| `responsible_user_id` | `uuid` | Usuário ativo |
| `protocol_number` | `varchar(40)` | Opcional |
| `lawsuit_number` | `varchar(20)` | Opcional, CNJ com 20 dígitos |
| `step_id` | `uuid` | Etapa atual, obrigatória |
| `notes` | `varchar(3000)` | Anotações, opcional |

### `matters.case_matter_types` (tipos de ação secundários)

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | PK |
| `case_id` | `uuid` | FK obrigatória para `matters.cases` |
| `matter_type_id` | `uuid` | FK obrigatória para `matters.matter_types`; diferente do principal |

Único por par processo e tipo. Remover um secundário inativa o vínculo; incluí-lo de novo reativa. Os secundários são da mesma área do processo e diferentes do principal, até 20 ativos (trigger). Trocar a área do processo inativa os secundários da área antiga; trocar o principal inativa o secundário igual a ele.

### `matters.case_progress` (histórico das etapas)

Uma linha por entrada do processo em uma etapa (`case_id`, `step_id`), com data e autor universais; a primeira é a criação. O trigger `track_case` grava. Nenhuma tela mostra o histórico hoje.

### Escrita direta (sem RPC de CRUD)

Criar, editar, inativar/reativar e excluir são `INSERT`/`UPDATE`/`DELETE` direto nas tabelas, sem função intermediária. Valem para qualquer usuário ativo logado.

- **Acesso:** RLS em `cases` e `case_matter_types` com `users.current_actor_id() IS NOT NULL` (usuário logado e ativo) para SELECT, INSERT, UPDATE e DELETE. O SELECT direto vale só para as colunas necessárias às escritas (`id` e chaves do vínculo); a leitura das telas continua nas views.
- **Colunas graváveis (grants por coluna):** `cases` INSERT `client_id`, `practice_area_id`, `matter_type_id`, `responsible_user_id`, `protocol_number`, `lawsuit_number`, `step_id`; UPDATE `practice_area_id`, `matter_type_id`, `responsible_user_id`, `protocol_number`, `lawsuit_number`, `step_id`, `status`. `case_matter_types` INSERT `case_id`, `matter_type_id`; UPDATE `status`. Os campos universais são do trigger `set_record_metadata`.
- **Validação no banco:** CHECKs e FKs das tabelas (CNJ com 20 dígitos, tipo principal da área por FK composta) e triggers `matters.check_case` / `matters.check_case_matter_type`: cliente, área, tipos e responsável ativos ao escolher; etapa inicial fora de fase que encerra; etapa ativa e processo ativo para mudar de etapa.
- **Hard delete:** `DELETE` direto em `cases`; histórico, secundários e referências a documentos saem em cascata, cada linha com evento em audit pelos triggers. Arquivos na pasta do processo impedem a exclusão (FK `documents.documents.case_id` RESTRICT, erro `23503`).
- **Áreas e tipos de ação** (`practice_areas`, `matter_types`): mesma regra de escrita direta; não há tela de gestão ainda.
- **Views** com `users.session_access`: `cases_overview` (lista, com `search` por números, cliente, CPF/CNPJ e tipo principal), `client_cases` (pastas de processo do cliente, com `label`), `case_options` (seletores e filtros), com `phase`, `step` e `phase_step`, e `case_progress_overview`.

### Registros do sistema pela Sophia

O processo usa o contrato de proposta, confirmação e resultado por item. A criação recebe cliente ativo, responsável, área, tipo principal e fase inicial, e o processo começa na primeira etapa dela. Protocolo, CNJ e tipos secundários são opcionais. Na edição, a etapa muda como os outros campos; se houver etapas com o mesmo nome, a Sophia pede a fase. Para identificar um processo, use CNJ, protocolo ou a referência da consulta.

O backend lê `cases_overview`, `case_record_details` e `case_record_options`. A confirmação usa RLS e grants por coluna para `edict_backend`, e o processo e os vínculos secundários são gravados na mesma transação.

### Desktop

- **Página Processos** (`#/processos`): tabela única, sem abas. Colunas (21/12/2026): Cliente, Processo (só o número), Tipo de ação, Responsável, Fase, Etapa e Ações (Editar, Inativar/Ativar, Excluir). Busca única por número, cliente, CPF/CNPJ ou tipo de ação; filtros por área, tipo principal, responsável, fase, etapa, status, mês e ano.
- **Cadastro:** três blocos: **Cliente e processo** (cliente, protocolo, número CNJ e responsável), **Área e tipo de ação** e **Andamento** (fase, etapa e anotações). A fase e a etapa mudam no próprio Editar; o modal Andamento foi removido em 21/12/2026.
- **Clientes → Processos:** ícone na coluna Ações de Clientes abre os processos daquele cliente, com a mesma tabela e o cadastro sem o campo cliente.
- **Pasta do cliente:** cada processo é a sua pasta (`clients/{cliente}/lawsuits/{processo}/` no Backblaze). "Novo processo" na pasta abre o mesmo modal, com o cliente já escolhido.
