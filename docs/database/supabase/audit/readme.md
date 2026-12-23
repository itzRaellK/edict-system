# Schema `audit` — regras próprias

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Regras confirmadas pelo usuário; base inicial de eventos de secrets aplicada em 01/12/2026 no Supabase PostgreSQL 17.12. A auditoria geral de outros domínios, erros, integrações e gastos ainda será detalhada.

## Finalidade

Receber os registros produzidos pelos schemas, tabelas e componentes da aplicação para documentar:

- Movimentações dos usuários: criação, atualização, inativação, reativação e exclusão física.
- Erros do banco de dados.
- Erros da aplicação no backend e no frontend.
- Execuções de integrações, incluindo conclusão, falha ou ausência de conclusão.
- Dados de gastos associados às aplicações e funcionalidades.

## Gravação e preservação

`audit` é a exceção explicitamente definida pelo usuário ao padrão de CRUD das tabelas de negócio. Os eventos são acrescentados automaticamente pelas origens autorizadas; não são cadastros para criação manual.

Depois de gravado, um evento não pode ser atualizado, inativado ou excluído, nem por admin pela aplicação. Não aplicar soft delete ou hard delete ao audit. Não copiar para ele o bloco `status = active/inactive`, criação, atualização e inativação das tabelas de negócio. Data, autoria, origem e resultado terão representação própria de evento.

Uma conclusão posterior, correção ou novo resultado gera outro evento, preservando o anterior e mantendo a relação com a operação de origem. Não criar rotina automática de remoção por prazo sem nova decisão do usuário.

## Exclusões físicas na origem

Toda exclusão física concluída em uma tabela de negócio deve produzir um evento no audit. O evento identifica a origem, o registro excluído, quem executou e quando ocorreu, com descrição independente da existência futura do registro.

No banco central, a proposta é confirmar exclusão e evento na mesma transação; se a auditoria obrigatória falhar, a exclusão não deve ser confirmada. O mecanismo já atende às secrets de integrações; outros domínios continuam pendentes.

## Erros e gastos

Triggers de alterações confirmadas não cobrem sozinhos erros do banco, backend, frontend ou custos de uso. Os componentes responsáveis devem emitir esses eventos por um caminho de gravação autorizado, com contexto de origem. Eventos recebidos do frontend precisam ser validados pelo serviço; não permitir que o cliente invente a autoria de movimentações confirmadas do banco.

Falhas com rollback precisam de registro independente da transação revertida. Os detalhes de coleta, campos de erro, associação à aplicação/funcionalidade e medição dos gastos ainda serão definidos. Não criar tabelas, campos financeiros adicionais ou processos de coleta por suposição.

O requisito já registrado para o histórico é texto legível, sem FKs, JSON/JSONB/BLOB ou segredos. A base mínima de eventos de secrets foi implementada; evoluções para os demais usos serão revisadas antes de novos SQLs. Não usar o audit como fonte operacional para calcular salário atual ou estado de sincronização.

O [contrato de exclusão e auditoria](../../../plans/exclusao-e-log-de-movimentacoes.md) reúne o contexto e a proposta inicial de eventos.

## Base necessária ao cadastro de secrets — 01/12/2026

A conexão da página Configurações → Integrações exige registrar as alterações de secrets. O recorte inicial usa `audit.events` somente como destino automático dessas movimentações, com os campos já propostos no contrato: `id` (UUID), `occurred_at` (timestamptz), `event_type`, `actor_id`, `source_schema`, `source_table`, `record_id` e `notes` (texto). Não há FKs, JSON, valores de secrets, estado active/inactive ou campos de edição/inativação.

A criação/atualização/inativação/reativação/exclusão da secret acrescenta um evento na mesma transação. Clientes não recebem escrita direta ou funções de criação manual de eventos. UPDATE, DELETE e TRUNCATE são recusados por triggers; admin da aplicação também não pode alterar os eventos. Isso não implementa ainda coleta geral de erros, gastos, integrações interrompidas ou auditoria de todos os demais schemas.

## SQLs e estado conferido

Os sete arquivos numerados desta pasta criam schema/tabela, função de proteção, triggers, RLS e grants, sem dados. Para instalação nova, executar 01 → 07 antes dos SQLs operacionais de `integrations`, com `users` e Vault disponíveis, dentro de transação. Não são migrations ou scripts de reaplicação.

Base aplicada em `2026-12-01T13:18:45.460633Z` e conferida em nova conexão em `2026-12-01T13:20:10.241974Z`: oito colunas, RLS, dois triggers (UPDATE/DELETE e TRUNCATE recusados), nenhum grant direto para anon/authenticated/service_role e nenhum evento inserido pela instalação. `integrations.log_secret_change()` é a origem automática inicial. Não existe RPC de criação manual de evento. O ensaio com dados fictícios confirmou imutabilidade e rollback das movimentações de secrets quando audit falha.

Em 01/12/2026, o cadastro em conjunto passou a registrar também a criação/exclusão da origem `integrations.integrations`, além de cada secret. Os eventos seguem automáticos e sem valores. Não houve mudança estrutural em audit; o novo lote e seus eventos são transacionais.


## Executor do backend (papel edict_backend)

Em 01/12/2026, apos autorizacao explicita, o papel tecnico edict_backend recebeu somente os acessos necessarios a execucao. As categorias 05/06 refletem as politicas e grants conferidos no banco. Nao foram alterados dados pessoais, papeis dos colaboradores, grants de clientes ou estruturas das tabelas.

Pre-requisito de instalacao nova: provisionar edict_backend antes das categorias de RLS/grants. O papel e global ao banco; senha/LOGIN sao provisionamento privado e nao entram nos SQLs. Nao reaplicar os scripts de criacao sobre a base existente. Escopo, colunas e validacoes em [ambiente do backend](../../../application/14-ambiente-backend-local.md).

## Cadastro de usuarios - 02/12/2026

users.users registra created/updated/inactivated/reactivated/deleted na mesma transacao de sua movimentacao, por trigger proprio. Evento nao inclui valores pessoais, financeiros ou credenciais. Exclusao bloqueada por vinculos ou protecao do ultimo admin desfaz tambem o evento. Nao amplia grants de leitura/escrita de eventos para clientes. A cobertura nao inclui automaticamente as demais tabelas de users.


## Catalogos de users - 02/12/2026

users.log_catalog_change registra automaticamente movimentacoes de sectors, units, job_positions, contract_types, roles e role_permissions. Os seis triggers sao AFTER, na mesma transacao da origem: ON CONFLICT sem alteracao nao produz falso evento de criacao do vinculo. record_id usa UUID do catalogo ou role_id:permission_id da associacao, sem valores pessoais ou credenciais. Erro, FK bloqueante ou protecao do admin reverte movimentacao e evento. Permissoes removidas inativam a associacao. Nao altera campos, imutabilidade, RLS ou grants de audit.events.

## Painel de Auditoria - 10/12/2026

Aplicado e conferido com autorização do usuário. Leitura para qualquer usuário ativo logado (`users.session_access`), sem nenhuma escrita: os eventos continuam imutáveis.

- **Índices:** `events_occurred_idx` (data e id, do mais recente) para período e paginação; `events_source_idx` para listar as origens sem ler a tabela inteira.
- **`audit.event_action(tipo)`:** agrupa os tipos gravados pelas origens em movimentações legíveis: `created`, `updated`, `deleted`, `inactivated`, `reactivated`, `started`, `completed`, `failed` e `other`.
- **Transições de status na Sophia e em Documentos:** os triggers de `log_movement()` gravam `inactivated` e `reactivated` quando o estado muda. O histórico de eventos `*.update` permanece imutável.
- **`audit.events_overview`:** a tabela do painel, paginada no servidor (100 por página, ordem por data e id, do mais recente). Traz a movimentação, a origem (`schema.tabela`), o autor (`users.users`) e o nome do registro quando é cliente, lead ou usuário. A coluna `search` junta tipo, origem, notas, autor, nome do registro e id, para a busca livre.
- **`audit.event_filter_options`:** opções dos filtros (20 por página): movimentações, origens existentes e pessoas.
- **`audit.event_counts(de, até, 'day'|'month', movimentações, origens, autor, busca)`:** contagem do gráfico por dia ou por mês em horário de Brasília, no máximo 13 meses por chamada. Sem busca livre, lê só a tabela pelo índice de data; com busca, usa a view.
- **API de dados:** `audit` e `runpod` foram acrescentados a `pgrst.db_schemas` do papel `authenticator`.

## Trigger único e fotos dos registros - 11/12/2026

Aplicado e conferido com autorização do usuário.

- **`audit.log_change()`:** trigger único de auditoria para qualquer tabela de qualquer schema, inclusive as futuras. Grava o evento (`created`, `updated`, `inactivated`, `reactivated`, `deleted`, com o autor da sessão, guardado na transação para cascatas sem sessão) e a foto do registro. Serve como BEFORE ou AFTER. Substituiu `customers.log_change`, `context.log_change`, `matters.log_change`, `runpod.log_change`, `users.log_catalog_change` e `users.log_user_change` (28 triggers). Continuam com função própria: `sophia` e `documents` (volume e conteúdo privado da Sophia, sem foto) e `integrations` (secrets, exige sessão). **Tabela nova usa `audit.log_change()`; não criar outra função de log por schema.**
- **`audit.event_snapshots`:** a foto do registro em texto puro (um campo por linha, `campo: valor`, sem os vazios; numa alteração, a primeira linha lista os campos alterados), ligada ao `event_id`. Por estar ligada ao evento e não à origem, continua depois que o registro é excluído. Não é alterada (trigger `reject_snapshot_update`).
- **Prazo de 90 dias, em escada:** `audit.purge_snapshots()` apaga só as fotos vencidas, na limpeza diária do worker, e registra quantas apagou. O evento nunca é apagado; depois de 90 dias só a foto some.
- **Leitura:** `audit.event_snapshots_overview`, uma linha por `event_id`, lida pelo modal do painel de Auditoria. Decisão do usuário: as fotos guardam os dados do registro como estão (sem marcadores), porque são apagadas em 90 dias e o sistema é fechado.

## Falhas da API e pods (11/12/2026)

- Toda requisição da API que falha grava `backend.request.failed` (`backend.requests`, ação "Falha"), pelo error handler único: método, rota em padrão (sem ids nem query), status, código e, quando houver, o que o serviço externo respondeu. A causa de erros inesperados vai sem endereços nem números longos. Sem pessoa na sessão, o autor gravado é `edict`, e a tela mostra "Edict" para todo evento sem pessoa (decisão do usuário em 11/12/2026).
- Ligar e desligar pods gravam `runpod.pod_start`/`runpod.pod_stop` (`runpod.pods`); a abertura automática usa o autor `edict`.
- A classificação de leitura dos pods distingue `pod_start` (Pod ligado) e `pod_stop` (Pod desligado). A tabela, o detalhe e a Sophia também reconhecem esses tipos quando o banco ainda os devolve como `other`. Os filtros específicos ficam disponíveis após a atualização da classificação no banco.
- **Atualização de 11/12/2026:** as falhas saíram da trilha de auditoria para o schema `failures` (ver `../failures/readme.md`). A política `edict_backend_insert` voltou a aceitar do backend só `sophia_runs`, `document_uploads` e o ligar/desligar de pods. Os `*.failed` gravados antes continuam aqui, imutáveis, e a aba Movimentações os deixa de fora. O trigger único `audit.log_change()` grava autor `edict` quando não há pessoa.
- A análise da Sophia em Conversas grava `messaging.briefing_generated` na origem `backend.messaging_briefings`. A política de inserção é exclusiva desse evento e da conexão técnica. O evento registra o autor, a referência da requisição, o modelo e os tokens, sem o conteúdo da conversa, dos registros ou da análise.
- Falhas dentro de um pedido da Sophia (11/12/2026), em `backend.sophia_runs`, sem texto da conversa: `sophia.failed` traz o código do erro nas notas; `sophia.tool.failed` registra a ferramenta ou o subagente que falhou (só a falha mais profunda, com o caminho de nomes, o código e a resposta do serviço externo), gravado junto com o rastro do pedido e mesmo se o rastro falhar; `sophia.record.failed` registra o item recusado ao confirmar um cadastro, com o motivo (números longos removidos). Valem igual para voz e chat escrito e não somem quando a conversa de voz é apagada.

## Diagnóstico: valor anterior e novo, e retenção por tabela (23/12/2026, **nada alterado**)

Pedido do usuário: registrar o antes e o depois dos campos alterados, configurar a retenção por tabela (permanente no catálogo de tipos de documento e 90 dias nas demais) e avaliar armazenamento, desempenho, exposição de dados sensíveis e atomicidade antes de mudar o sistema todo. Só leitura no banco.

**Como é hoje [código, `03_audit_functions.sql`]:**
- `audit.log_change()` é um trigger `AFTER ... FOR EACH ROW` em **67 tabelas**. Ele grava o evento (`audit.events`) e a foto (`audit.event_snapshots`).
- A foto (`audit.snapshot_text`) é o registro novo inteiro em texto, um campo por linha, sem os vazios. Numa alteração, a primeira linha lista **só o nome** dos campos que mudaram. O valor anterior não é guardado.
- A limpeza diária (`audit.purge_snapshots`) apaga toda foto com mais de 90 dias, de qualquer tabela.

**Volume medido [banco, 23/12/2026]:**

| Medida | Valor |
|---|---|
| Eventos | 12.562 (3,9 MB) |
| Fotos | 4.728 (3,4 MB), a mais antiga de 11/12 |
| Tamanho médio de uma foto | 536 caracteres (máximo de 10.788) |
| Ritmo | de 28 a 4.136 eventos por dia; nos últimos três dias, entre 2.166 e 4.136 (desenvolvimento) |
| Fotos dos últimos 30 dias por tipo | 4.171 criados, 366 excluídos, **143 alterados (3%)**, 47 inativados, 1 reativado |
| Tabelas com mais alterações | `users.users` (29), `pleadings.pending_items` (28), `agents.agents` (20), `customers.leads` (18) |

Há eventos sem foto: os schemas com trigger próprio (`documents.log_movement`, `sophia`, `integrations`) não usam a foto.

**Avaliação:**
- **Armazenamento:** o antes só existe nas alterações (3% das fotos) e só dos campos que mudaram, em geral um ou dois. Estimativa: de 50 a 200 caracteres a mais por foto de alteração, **menos de 1% do volume das fotos** [estimativa a partir das médias medidas]. A retenção permanente vale só para o catálogo, que muda pouco.
- **Desempenho:** o trigger já compara o registro novo com o anterior campo a campo para listar os alterados. Escrever o antes reaproveita essa mesma comparação; não há consulta nova nem escrita nova (a foto já é uma linha). O custo é desprezível perto da ida e volta ao banco (228 ms, auditoria dos agentes, seção 13).
- **Exposição de dados sensíveis:** é o ponto de atenção.
  - A foto de hoje já guarda o registro novo inteiro, com CPF, telefone e endereço, por 90 dias.
  - O antes acrescenta o **valor antigo** dos campos alterados (o telefone anterior, por exemplo) pelos mesmos 90 dias.
  - A retenção permanente **não pode** valer para tabela com dado pessoal, só para configuração.
  - **Proposta:** a regra de retenção fica numa função do SQL versionado, `audit.snapshot_keep(schema, tabela)`, com a lista fechada das tabelas permanentes. Assim, uma tela nunca tornaria permanente uma tabela de clientes. Mudar a lista é DDL, aprovado.
- **Atomicidade:** já existe e continua.
  - O trigger roda na mesma transação da alteração: se a alteração for desfeita, o evento e a foto também são; se a gravação do audit falhar, a alteração falha.
  - A conferência do catálogo (`edict-backend/scripts/check-document-catalog.mjs`) viu 8 eventos criados na própria transação e desfeitos com ela.

**Proposta (não aplicada):**
1. `audit.snapshot_text` acrescenta, numa alteração, uma linha por campo alterado: `campo: antes → depois`. O valor do registro inteiro continua abaixo, como hoje. Fora de alteração, nada muda.
2. `audit.snapshot_keep(schema, tabela)` devolve quanto a foto dura. São `90 days` por padrão e sem prazo para as quatro tabelas do catálogo de tipos de documento. `audit.purge_snapshots` passa a consultá-la e não apaga as permanentes.
3. Nenhuma outra tabela muda de prazo. Os eventos (`audit.events`) continuam imutáveis e sem prazo, como hoje.
4. **Conferência antes de aplicar:** uma transação desfeita que altera um registro de teste de três tabelas (uma do catálogo, uma com dado pessoal fictício e uma técnica) confere a foto, a limpeza e a atomicidade.

**Decisões do usuário pendentes:**
- aprovar a mudança no trigger comum, que vale para as 67 tabelas;
- se o antes de campos com dado pessoal deve aparecer como está ou mascarado. Hoje a foto não mascara nada, por decisão de 10/12/2026.

### Aplicado em 23/12/2026 (decisão do usuário: banco de testes, mudança versionada e reversível)

**Decisões:**
- valor anterior só dos campos alterados;
- dados pessoais mascarados no antes e no depois;
- credenciais e segredos fora da foto;
- foto permanente para o catálogo de tipos de documento e 90 dias para as demais.

**O que mudou** (`03_audit_functions.sql`; `audit.log_change()` e os triggers das 67 tabelas não mudaram):
- **`audit.snapshot_value(campo, valor)`** (nova), em ordem:
  1. campo de credencial (`password`, `senha`, `secret`, `token`, `api_key`, `private_key`, `credential`, `authtoken`) → fora da foto;
  2. coluna de dado pessoal (`cpf`, `document`, `identity_number`, endereço, `neighborhood`, `postal_code`, `birth_date`, `phone`, e-mails, conta, agência, chave PIX `key_value`, `oab`) → mascarada, com só os dois últimos caracteres;
  3. id, chave e hash → como estão (o padrão de telefone casaria com pedaços de um uuid);
  4. data, ou texto sem dígito nem `@` → como está;
  5. o resto → CPF, CNPJ, e-mail, telefone e CEP escritos no texto viram `[CPF]`, `[CNPJ]`, `[E-MAIL]`, `[TELEFONE]` e `[CEP]`.
  
  **Nomes de pessoas ficam como estão**, porque identificam o registro na tela de Auditoria. Isso pede a sua confirmação. A função não tem `SET search_path` e qualifica as chamadas (`pg_catalog.`), para o PostgreSQL embuti-la na consulta da foto: com o `SET`, a foto ficava 10 vezes mais lenta.
- **`audit.snapshot_text`:** numa alteração, a linha "Campos alterados" e uma linha `campo: antes -> depois` só para cada campo alterado. A credencial alterada aparece só pelo nome. O resto do registro vem com o valor atual, tudo pela `snapshot_value`.
- **`audit.snapshot_keep(schema, tabela)`** (nova): `NULL` (sem prazo) para as quatro tabelas do catálogo e `90 days` para as outras. É uma lista fechada no SQL.
- **`audit.purge_snapshots`:** apaga pelo prazo da tabela de origem.

**Conferência** (`edict-backend/scripts/check-audit-snapshots.mjs`, transação sempre desfeita): 14 de 14.
- mascaramento nas colunas e no texto;
- credencial fora da foto, também na alteração;
- ids, chaves e valores intactos;
- antes e depois só dos campos alterados;
- regressão dos cinco tipos de evento pelo trigger real;
- atomicidade: desfazer a alteração desfaz o evento e a foto;
- retenção: a foto antiga do catálogo fica e a de outra tabela sai;
- as fotos antigas continuam legíveis no mesmo formato;
- desempenho.

**Desempenho:** 5.000 fotos de alteração com texto pessoal levavam de 546 a 575 ms antes e de 1.763 a 1.795 ms agora, contando a ida e volta ao banco (cerca de 230 ms). Isso dá **cerca de 0,25 ms a mais por gravação auditada**, perto de 1/900 de uma ida e volta ao banco. Campos sem dígito nem `@` não passam pelas expressões.

**Limites:**
- as 4.728 fotos anteriores **continuam sem máscara**, porque as fotos são imutáveis, e somem pela limpeza de 90 dias, até 11/03/2027;
- o mascaramento é por nome de coluna e por padrão de texto: um dado pessoal num campo de nome inesperado, e fora dos padrões, passa. Coluna nova com dado pessoal entra na lista do `snapshot_value`.

**Para voltar atrás:** reaplicar `audit.snapshot_text` e `audit.purge_snapshots` como estão em `03_audit_functions.sql` no commit `6297965` e remover `audit.snapshot_value` e `audit.snapshot_keep`. Os triggers não mudam.
