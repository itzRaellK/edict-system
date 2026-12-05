# Integrações e secrets

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Estado conferido no Supabase PostgreSQL 17.12 em `2026-12-01T16:22:56.787054Z`. Cadastro em conjunto aplicado em `2026-12-01T15:37:33.464959Z`. Pré-requisitos: Vault gerenciado, auxiliares do schema users e audit.events.

## Tabelas

`integrations.integrations` identifica cada conjunto de credenciais. Não é catálogo de tipos de API. O UUID é a referência estável; nomes podem se repetir, permitindo cadastros distintos do mesmo serviço.

| Coluna | Tipo | Finalidade |
| --- | --- | --- |
| id | uuid | PK gerada no banco |
| name | varchar(120) | Nome exibido da integração |
| status | text | active/inactive |
| created_at / created_by | timestamptz / uuid | Criação e autor |
| updated_at / updated_by | timestamptz / uuid | Última alteração e autor |
| inactivated_at / inactivated_by | timestamptz / uuid, opcionais | Inativação vigente |

`integrations.secrets` mantém os valores exclusivamente no Vault:

| Coluna | Tipo | Finalidade |
| --- | --- | --- |
| id | uuid | PK e FK RESTRICT para vault.secrets.id, sem UUID independente |
| integration_id | uuid, opcional | FK RESTRICT para integrations.integrations |
| name | varchar(120) | Identificação da credencial, como key_id |
| status | text | active/inactive |
| created_at / created_by | timestamptz / uuid | Criação e autor |
| updated_at / updated_by | timestamptz / uuid | Última alteração e autor |
| inactivated_at / inactivated_by | timestamptz / uuid, opcionais | Inativação vigente |

Autores referenciam users.users com SET NULL. Ambas as tabelas usam users.set_record_metadata(), preservando criação e registrando alteração/inativação/reativação. Cada tabela tem nove e dez colunas, respectivamente.

A associação é opcional apenas para preservar os cadastros anteriores, sem inventar agrupamentos ou copiar valores. O novo modal cria sempre um conjunto identificado. Nomes de secrets ativas são únicos dentro de cada integração; inativas não bloqueiam reutilização. Secrets sem integração continuam sem unicidade por nome. Não há valores, JSON ou texto de referências nas tabelas.

## Operações

| RPC | Ação |
| --- | --- |
| list_secrets(p_after,p_name_set,p_name,p_status_set,p_status,p_integration_set,p_integration) | Até 100 metadados por chamada, cursor UUID e filtros |
| secret_filter_options(p_field,p_search,p_offset) | Até 50 opções distintas por chamada |
| create_secret_batch(p_name,p_secrets) | Criar integração e uma a cem secrets atomicamente |
| create_secret(p_name,p_value) | Operação individual anterior, preservada por compatibilidade |
| update_secret(p_id,p_name,p_value) | Renomear e opcionalmente substituir valor de uma secret |
| set_secret_status(p_id,p_status) | Inativar/reativar uma secret |
| delete_secret(p_id) | Excluir a secret e seu valor; remover o conjunto quando ficar vazio |

As sete RPCs exigem perfil e papel admin ativos no banco. Não há ACL por registro ou concessão baseada no setor. Helpers não são executáveis pelos clientes.

A RPC em conjunto valida nome da integração, array de 1–100 itens, nomes/valores de texto e nomes repetidos após trim. Nomes têm até 120 caracteres; valores de 1–65.536 são preservados sem trim. O JSONB é somente o formato de transporte do argumento, não uma coluna de armazenamento. Criação de integração, Vault, metadados e audit ocorre na mesma transação, sem chamadas separadas por item a partir da interface.

As respostas trazem apenas metadados. O batch retorna o ID/nome da integração e summaries das secrets, sem valores. A view privada secrets_overview tem seis colunas: id, name, status, updated_at, integration_id e integration_name. A ponte converte a associação em objeto id/name e descarta campos inesperados. Cadastro anterior sem vínculo permanece sem associação. Não existe RPC para recuperar valores salvos.

## Interface

Rota #/configuracoes/integracoes. Um modal global recebe o nome da integração uma vez e blocos Nome + Valor, um input por linha. Na revisão do modal fixo, um único formulário prepara rascunhos numa lista compacta de nomes; adicionar, editar e remover são ações locais. O campo novo vazio é ignorado ao salvar a lista. Salvar usa a RPC em conjunto; falha mantém o formulário para correção/nova tentativa. Cancelar/Escape descarta os valores transitórios.

A tabela mostra Integração, Nome, Status, Atualizada em e Ações. Edição continua individual e começa sem o valor salvo; vazio preserva a credencial. Paginação permanece 100/50. Filtros têm rascunho: Aplicar confirma modificações; Limpar também remove condições já aplicadas. Valores não são persistidos em localStorage ou SQLite.

## Auditoria e acesso

Cada tabela tem três triggers: metadados, proteção de hard delete e log automático. A função de log existente atende as duas tabelas e registra ação, autor, schema/tabela e ID, sem nomes ou valores de credenciais. Excluir a última secret acrescenta eventos de exclusão da secret e do conjunto vazio. Falha de auditoria reverte toda a operação, incluindo exclusão de valores no Vault.

Audit é imutável e não recebe campos de CRUD ou JSON. Sua cobertura atual continua limitada às movimentações implementadas de integrações/secrets; erros gerais, custos e outros domínios permanecem separados.

As duas tabelas têm RLS, sem políticas ou grants diretos para clientes. A view também é privada. authenticated tem uso do schema e execução somente das sete RPCs. anon e service_role não recebem grants operacionais. Privilégios/estrutura do Vault foram preservados. Schemas expostos na Data API continuam public,graphql_public,users,integrations; Vault e audit não são expostos.

## SQLs e validação

São scripts de criação objetivos para base nova, não migrations ou dumps: [tabelas](01_integrations_tables.sql), [views](02_integrations_views.sql), [funções](03_integrations_functions.sql), [triggers](04_integrations_triggers.sql), [RLS](05_integrations_rls.sql), [grants](06_integrations_grants.sql), [referência](07_integrations_reference_data.sql). Instalação: users → sete SQLs de audit → sete SQLs de integrations, em ordem numérica dentro de uma transação.

Conferência após aplicação: duas tabelas, uma view de seis colunas, dez funções e seis triggers, RLS e execução administrativa sem acesso direto. Não foram inseridas credenciais na instalação. O ensaio com Vault real foi revertido e confirmou vínculo de duas secrets, dados de autoria, três eventos de criação, valores fictícios preservados apenas no Vault, validações, acesso negado e rollback de todo o conjunto ao falhar a inserção do segundo item. Exclusão das duas secrets removeu também o conjunto vazio, preservando auditoria.

## Exemplo Backblaze

Nome da integração Backblaze; secrets key_id e application_key. O nome do bucket next-system fica na constante BACKBLAZE_BUCKET_NAME em electron/integrations/backblaze-config.cts. É configuração sem sigilo, separada das credenciais, sem campo editável e sem envio por IPC. O cadastro não conecta ainda um executor de arquivos ou valida credenciais no Backblaze.

[Fluxo aprovado e exemplo visual](../../../application/11-secrets-em-conjunto.md).

Revisão aplicada e conferida em `2026-12-01T16:22:56.787054Z`: filtro Integração usa UUID do conjunto e pesquisa pelo nome; Vazio corresponde a integration_id NULL. As duas condições novas da listagem têm defaults para preservar chamadas anteriores. Sem novas tabelas, views ou leitura de valores.

Ensaio posterior revertido confirmou filtro por UUID, combinação com nome, associação NULL, opções distintas e offset, validação e compatibilidade com a chamada antiga de cinco argumentos. Nenhuma credencial cadastrada foi alterada.

## Executor backend — 01/12/2026

O novo [backend de execução](../../../../edict-backend/readme.md) consulta o Vault por conexão PostgreSQL privada, com TLS e CA verificada. A secret OpenAI é escolhida pelo nome OPENAI_KEY, definido em src/settings.ts, com correspondência ativa e sem ambiguidade; conjunto inativo também bloqueia o uso. O backend resolve o UUID internamente, sem exigir OPENAI_SECRET_ID ou qualquer valor OpenAI nos arquivos de ambiente. Não há RPC ou endpoint de retorno do valor aos clientes. A gestão administrativa existente permanece sem leitura de valores.

O ensaio do executor confirmou acesso à configuração OpenAI existente sem imprimir seu valor nem chamar a API paga. Nenhum objeto, grant ou registro deste schema foi alterado. A conexão do executor precisa dos privilégios de leitura correspondentes; service_role não ganha acesso automaticamente. Na VPS, usar uma credencial de banco dedicada com os acessos mínimos documentados no backend.


## Executor do backend (papel edict_backend)

Em 01/12/2026, apos autorizacao explicita, o papel tecnico edict_backend recebeu somente os acessos necessarios a execucao. As categorias 05/06 refletem as politicas e grants conferidos no banco. Nao foram alterados dados pessoais, papeis dos colaboradores, grants de clientes ou estruturas das tabelas.

Pre-requisito de instalacao nova: provisionar edict_backend antes das categorias de RLS/grants. O papel e global ao banco; senha/LOGIN sao provisionamento privado e nao entram nos SQLs. Nao reaplicar os scripts de criacao sobre a base existente. Escopo, colunas e validacoes em [ambiente do backend](../../../application/14-ambiente-backend-local.md).

## Revisao de seletores - 02/12/2026

O padrao atual substitui lotes anteriores de 50 por 20 opcoes por chamada, no componente e nas RPCs de usuarios/integracoes. Seis linhas completas ficam visiveis em popover nativo com scroll interno e paginacao infinita de 20. Vazio permanece a primeira opcao. Input interno de combobox nao herda borda/foco do formulario, evitando contorno duplicado; o foco envolve o controle inteiro. Configuracoes abre Usuarios como primeira aba; Integracoes permanece acessivel na sua rota.


Revisao de 02/12/2026: settings.manage autoriza leitura de metadados, cadastro, atualizacao e inativacao/reativacao. Excluir fisicamente permanece exclusivo de admin, decidido em `delete_secret` (desde 05/12/2026 não há trigger de guarda; a regra mora só na função). Mutacoes revalidam autorizacao depois do lock users.management. A ponte aplica o mesmo controle com sessao atual; nao ha leitura de valores do Vault pela interface nem grants adicionais para clientes ou edict_backend.


## Leitura direta em Configurações — 02/12/2026

Estado: aplicado. secrets_overview é consultada diretamente pelo Supabase, com SELECT de authenticated e autorização funcional explícita por users.settings_access (security_barrier; sem acesso às tabelas/Vault). secret_filter_options passa a ser uma view de opções distintas por field/value/label; valores secretos nunca são selecionados. As funções de leitura list_secrets e secret_filter_options foram removidas; funções de escrita/Vault/auditoria continuam. Perfil é reutilizado do login, sem refresh anterior a cada chamada. Consultas da ponte limitam tabela em 100 e opções em 20, filtrando/paginando no servidor. Dependência de instalação: users.02 antes de integrations.02.
