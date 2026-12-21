# Tabelas e filtros reutilizáveis

> **Atualização de 05/12/2026 (decisão do usuário):** nesta fase de desenvolvimento não há permissões nem travas por papel. Foram removidos `users.permissions`, `users.role_permissions`, `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage`, `commercial_*.access`, `is_admin()`, `admin_access` e `settings_access`. Todo usuário ativo logado usa todas as páginas, vê inativos e exclui; a única checagem é `users.require_session()` / `users.session_access`. Menções a permissões ou admin neste documento são históricas. Regra vigente no AGENTS.md.

Decisão de 01/12/2026: Configurações tem abas de páginas independentes, carregadas sob demanda. Integrações é a primeira página disponível; não criar abas sem conteúdo solicitado.

A tabela busca até 100 registros por requisição, com rolagem infinita, estado de carregamento, vazio, falha e tentativa novamente. O cursor usa o UUID em ordem estável, sem buscar todos os registros para paginar no navegador. Aplicar filtros modificados reinicia os dados e invalida respostas anteriores. Seleções ficam em rascunho até Aplicar; Limpar remove as seleções e os filtros já aplicados, conforme a revisão abaixo. Criação, edição, status e exclusão reconciliam somente as linhas afetadas, sem esvaziar a lista ou repetir a consulta. Novos registros entram no início da sessão de leitura, sem alterar o cursor UUID das páginas existentes; próximas páginas são deduplicadas por ID. Um registro que deixa de corresponder aos filtros sai da lista. Respostas pendentes respeitam as alterações locais mais recentes.

O ícone de filtro fica no topo à direita da tabela, imediatamente à esquerda de adicionar, que é apenas um ícone “+”. Abre campos pesquisáveis com opções sobrepostas em portal, sem expandir o painel, até seis linhas e rolagem interna: clicar ou digitar consulta as opções no servidor, em lotes de 50; rolar carrega mais 50. Os componentes de tabela, painel de filtros e seletor pesquisável recebem colunas/carregadores e não conhecem o schema integrations.

A primeira opção de cada seletor é **Vazio**, que corresponde a NULL no banco. Campo sem filtro usa seu próprio nome como placeholder discreto e botão para limpar; Vazio e sem filtro são condições distintas. Mesmo em campos obrigatórios, Vazio permanece disponível e pode não retornar registros. Busca sem correspondências não remove essa primeira opção.

## Integrações

A view aplicada e conferida para esta leitura é `integrations.secrets_overview`: `id uuid`, `name text`, `status text`, `updated_at timestamptz`, `integration_id uuid` e `integration_name text`. Não contém valores secretos. A view é privada; RPCs exigem admin ativo e leem somente seus metadados. Filtros: integração (UUID, exibido pelo nome), nome e status, todos com igualdade após seleção e busca textual apenas nas opções.

A listagem deixa de ser irrestrita: `list_secrets(p_after,p_name_set,p_name,p_status_set,p_status,p_integration_set,p_integration)` limita 100 linhas por chamada. `secret_filter_options(p_field,p_search,p_offset)` limita 50 opções distintas por chamada. Os limites são fixos no banco e na ponte. A última página cheia permite uma chamada adicional vazia para descobrir o fim, sem buscar 101 ou 51 registros. A opção Vazio é sintética na interface e não consome os 50 resultados.

Consulta filtrada usa a view e nunca Vault descriptografado. Criação/edição/inativação/exclusão continuam nas RPCs existentes com auditoria transacional. Não cria tabelas novas ou novas permissões por registro.

Implementado e conferido no Supabase em 01/12/2026, às `2026-12-01T13:49:06.073467Z`. A página Integrações é um módulo independente importado por demanda; novas abas podem registrar suas próprias páginas sem acrescentar consultas à página inicial de Configurações.

Os limites universais ficam em `shared/pagination.ts`; carregadores reutilizáveis recebem o limite 100 ou 50 e recusam páginas maiores ou cursores que não avançam. As RPCs mantêm seus próprios limites fixos.

Revisão posterior de 01/12/2026: [componentes visuais e acesso](10-componentes-visuais-e-acesso.md). Selecionar não filtra automaticamente. Aplicar só confirma modificações; Limpar também remove imediatamente os filtros aplicados à tabela.


Revisão de 01/12/2026: `DataTable` define primeira coluna à esquerda e demais ao centro, tanto cabeçalhos quanto células. `TableRowActions` centraliza a composição das ações, enquanto `IconButton` mantém geometria e estados de hover: edição azul com ícone branco, pausa/exclusão vermelhas com ícone branco. `StatusChip` usa verde para active e cinza para inactive; essa sinalização semântica não muda o azul principal do Light.

`useInfiniteData` expõe upsert/remove locais e sobrepõe essas alterações às páginas em andamento. Filtros novos e mudanças de página continuam sendo consultas reais, com limites 100/50. O painel inclui Integração, Nome e Status; opções distintas por UUID impedem repetição de uma integração com várias secrets. Vazio nesse filtro significa associação NULL. As RPCs atualizadas foram aplicadas no Supabase em 2026-12-01T16:22:56.787054Z; os últimos dois argumentos possuem defaults para aceitar clientes anteriores.

As linhas preservam a identidade no DOM; novas entradas aparecem com opacidade e deslocamento discreto, enquanto as anteriores se deslocam suavemente. Mensagens de sucesso/erro ficam fora do fluxo e não empurram a tabela. `usePresence` mantém modais e popovers durante a saída (180 ms), bloqueia sua interação e restaura o foco. `Modal` retém conteúdo e dimensões até a saída terminar; apenas opacidade anima o diálogo para manter o tamanho fixo. As linhas usam 260 ms e respeitam movimento reduzido, assim como os overlays.

Validação desta revisão: build e 26 testes de núcleo passaram; oito cenários direcionados de interface confirmaram paginação 100/50, três temas/telas compactas, Backblaze, identidade das linhas, ausência de reload no CRUD, filtros ativos, criação concorrente, deduplicação, entrada/saída e foco dos overlays, movimento reduzido e filtro de integração/NULL. SQLs correspondem às funções aplicadas; permissões administrativas, duas tabelas, uma view, dez funções e RLS preservados. Prévias reais com dados fictícios: `.cache/screenshots/table-local-chips-light.png` e `filters-integration-minimal.png`.

## Revisao de seletores - 02/12/2026

O padrao atual substitui lotes anteriores de 50 por 20 opcoes por chamada, no componente e nas RPCs de usuarios/integracoes. Seis linhas completas ficam visiveis em popover nativo com scroll interno e paginacao infinita de 20. Vazio permanece a primeira opcao. Input interno de combobox nao herda borda/foco do formulario, evitando contorno duplicado; o foco envolve o controle inteiro. Configuracoes abre Usuarios como primeira aba; Integracoes permanece acessivel na sua rota.


## Estrutura estavel e rolagem das linhas - 02/12/2026

`DataTable` e o componente global: a barra de filtro/adicionar fica fora da area rolavel; o cabecalho usa sticky dentro da mesma tabela nativa das celulas. Somente a area das linhas rola verticalmente. A largura minima preserva as colunas em telas estreitas, com rolagem horizontal interna e alinhamento entre cabecalho e celulas; a pagina nao cresce para os lados.

A pagina consumidora deve oferecer altura delimitada e um container flex com `min-height: 0`; `SettingsPage` centraliza esse contrato para todas as suas abas. A tabela ocupa o espaco restante, sem subtrair alturas estimadas da janela. Toolbar e cabecalho continuam disponiveis ao consultar os proximos lotes de 100.

`TableStructure` compartilha colgroup, larguras e linhas de skeleton. Cada pagina declara suas colunas em `settings/table-layouts.ts`, reutilizadas no fallback de importacao e na tabela real. Colunas comuns dependem do peso declarado, da densidade e do espaco disponivel. Trilhas flexiveis sao resolvidas em pixels antes da pintura, mantendo a mesma geometria no skeleton e nos dados; somente colunas marcadas fitContent podem crescer para preservar o valor inteiro. E-mail, status, data e acoes reservam espaco proprio; o gutter da barra de rolagem existe desde o skeleton. E-mail permanece em coluna propria e em uma linha, sem reticencias ou corte. A coluna reserva uma largura desde o skeleton e pode crescer para acomodar enderecos extensos; o excedente usa o scroll horizontal interno, sem sobrepor outras celulas.


## Catalogos e skeletons - 02/12/2026

Ordem atual das abas: Usuarios, Setores, Unidades, Cargos, Tipos de contratos, Papeis, Integracoes. CatalogPage compartilha componentes globais e recebe um dos cinco catalogos permitidos; consultas e estado sao independentes por rota e carregados somente ao abrir a aba. Os formularios de catalogo usam Modal short; Papeis usa form para acomodar atribuicoes. Nome/descricao/permissoes sao os unicos campos de Papeis; codigo e tecnico, automatico e nao editavel.

Permissoes existentes aparecem pelo nome, pesquisaveis em lotes de 20 com seis linhas visiveis. Lista de atribuicoes tambem pagina em 20; salvar envia somente adicoes/remocoes, preservando tudo que nao foi carregado. Remocao inativa o vinculo; reatribuicao reativa. Admin mostra Todas as permissoes e permanece protegido no banco. As abas usam a sessao Supabase pelo main, sem deslocar cadastros para a VPS.

TableSkeletonRows usa 20 linhas no carregamento inicial, na paginacao e no fallback lazy, para todas as tabelas atuais/futuras. Registros ja carregados permanecem montados. Nao altera os lotes reais de 100 registros ou 20 opcoes, a altura de seis linhas dos seletores, os skeletons de formulario nem a geometria das colunas.


Revisao dos cadastros: todos os cinco formularios usam somente Nome e Descricao, com Permissoes no papel. As tabelas usam Descricao no lugar de Codigo e os filtros sao Nome/Status. Criacao e edicao de Papeis usam exatamente o mesmo formulario, tamanho e bloco de permissoes; o Administrador exibe as permissoes efetivas, com controles protegidos. settings.manage libera Configuracoes para papeis autorizados; hard delete continua exclusivo de admin. Code foi removido fisicamente dos quatro catalogos apos autorizacao explicita, mantendo o identificador tecnico apenas em roles.


## Leituras por views em todas as abas de Configurações — 02/12/2026

Usuários usa users.user_overview; Setores, Unidades, Cargos, Tipos de contratos e Papéis usam users.sectors_overview, users.units_overview, users.job_positions_overview, users.contract_types_overview e users.roles_overview. Integrações mantém integrations.secrets_overview. As views são projeções privadas; a aplicação chama RPCs com autorização, filtros e paginação no banco. Não acessar tabelas/views diretamente pelos clientes.

Nos cinco catálogos, list_catalog, catalog_options e catalog_row compartilham as views; retorno de gravações é reconciliado na tabela sem recarregar a lista. user_options lê as mesmas views nas opções de vínculo do formulário de usuários. Contratos continuam em 100 registros por página de tabela e 20 por página de opções, com Vazio/NULL, filtros em rascunho e Aplicar/Limpar preservados. Não houve mudança nos componentes ou no transporte Electron/Supabase.


## Consultas diretas das views e perfil único — 02/12/2026

Correção do transporte: Configurações usa GETs de views do Supabase para tabelas, filtros, opções, permissões e detalhe do usuário. Não usa RPC intermediária de leitura nem busca o perfil a cada aba/paginação/registro. O perfil carregado no login controla a navegação; a própria consulta aplica a autorização do banco através de settings_access, sem chamada extra. Integrações também deixou de executar refreshAccount antes de toda operação.

view-query/read-view centralizam filtros, busca literal com escape, ordem, cursor e limites 100/20; IPC e schemas/colunas de cada operação continuam validados. Views de opções fazem DISTINCT no banco para evitar duplicatas e lacunas na paginação. As oito antigas RPCs de leitura foram removidas no Supabase e dos SQLs canônicos. Funções de escrita continuam cuidando de transações, auditoria, FKs e Vault; atualizam somente as linhas afetadas na interface. Consulte os contratos atuais nos readmes dos schemas users/integrations.

## Padrão dos filtros · 21/12/2026

Decisão do usuário, válida para todos os filtros:

1. **O primeiro campo é a busca digitada:** nome, CPF/CNPJ e número do processo ou protocolo, conforme o que a tela tiver.
2. **Depois vêm as opções**, na ordem das colunas.
3. **Mês e Ano são os dois últimos**, já no mês e ano vigentes.

| Telas | Mês e Ano | Data usada |
| --- | --- | --- |
| Leads, Clientes, Processos e Peças | Sim | Cadastro (`created_at`) |
| Tarefas | Sim | Prazo; sem período escolhido, as atrasadas continuam na lista |
| Auditoria: gráfico e movimentações | Sim | Data do evento |
| Auditoria: falhas | Sim | Última ocorrência |
| Configurações e Memórias | Não | – |

- Uma busca digitada olha todos os meses, até a pessoa escolher um período. No gráfico e nas movimentações da Auditoria, o período sempre vale.
- Os processos abertos dentro de um cliente aparecem todos, até a pessoa escolher um período.
- `periodDefinitions` e `readPeriod` (`src/components/data/period-filter.ts`) montam os dois campos e o período; `shared/period.ts` calcula início e fim no horário de Brasília. Não criar mês e ano próprios por tela.
- `leads_overview`, `clients_overview`, `cases_overview` e `pleadings_overview` expõem `created_at`.
