# Tabelas e filtros reutilizáveis

Decisão de 01/12/2026: Configurações tem abas de páginas independentes, carregadas sob demanda. Integrações é a primeira página disponível; não criar abas sem conteúdo solicitado.

A tabela busca até 100 registros por requisição, com rolagem infinita, estado de carregamento, vazio, falha e tentativa novamente. O cursor usa o UUID em ordem estável, sem buscar todos os registros para paginar no navegador. Aplicar filtros modificados reinicia os dados e invalida respostas anteriores. Seleções ficam em rascunho até Aplicar; Limpar remove as seleções e os filtros já aplicados, conforme a revisão abaixo. Alterações de registros reiniciam a consulta para respeitar filtros e ordenação.

O ícone de filtro fica no topo à direita da tabela, imediatamente à esquerda de adicionar, que é apenas um ícone “+”. Abre campos pesquisáveis com opções sobrepostas em portal, sem expandir o painel, até seis linhas e rolagem interna: clicar ou digitar consulta as opções no servidor, em lotes de 50; rolar carrega mais 50. Os componentes de tabela, painel de filtros e seletor pesquisável recebem colunas/carregadores e não conhecem o schema integrations.

A primeira opção de cada seletor é **Vazio**, que corresponde a NULL no banco. Campo sem filtro usa o placeholder Todos e botão para limpar; Vazio e sem filtro são condições distintas. Mesmo em campos obrigatórios, Vazio permanece disponível e pode não retornar registros. Busca sem correspondências não remove essa primeira opção.

## Integrações

A view aplicada e conferida para esta leitura é `integrations.secrets_overview`: `id uuid`, `name text`, `status text`, `updated_at timestamptz`. Não contém valores secretos. A view é privada; RPCs exigem admin ativo e leem somente seus metadados. Filtros iniciais: nome e status, ambos com igualdade após seleção e busca textual apenas nas opções.

A listagem deixa de ser irrestrita: `list_secrets(p_after,p_name_set,p_name,p_status_set,p_status)` limita 100 linhas por chamada. `secret_filter_options(p_field,p_search,p_offset)` limita 50 opções distintas por chamada. Os limites são fixos no banco e na ponte. A última página cheia permite uma chamada adicional vazia para descobrir o fim, sem buscar 101 ou 51 registros. A opção Vazio é sintética na interface e não consome os 50 resultados.

Consulta filtrada usa a view e nunca Vault descriptografado. Criação/edição/inativação/exclusão continuam nas RPCs existentes com auditoria transacional. Não cria tabelas novas ou novas permissões por registro.

Implementado e conferido no Supabase em 01/12/2026, às `2026-12-01T13:49:06.073467Z`. A página Integrações é um módulo independente importado por demanda; novas abas podem registrar suas próprias páginas sem acrescentar consultas à página inicial de Configurações.

Os limites universais ficam em `shared/pagination.ts`; carregadores reutilizáveis recebem o limite 100 ou 50 e recusam páginas maiores ou cursores que não avançam. As RPCs mantêm seus próprios limites fixos.

Revisão posterior de 01/12/2026: [componentes visuais e acesso](10-componentes-visuais-e-acesso.md). Selecionar não filtra automaticamente. Aplicar só confirma modificações; Limpar também remove imediatamente os filtros aplicados à tabela.
