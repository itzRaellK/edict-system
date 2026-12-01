# Tabelas e filtros reutilizáveis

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
