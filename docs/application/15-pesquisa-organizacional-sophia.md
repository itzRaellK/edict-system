# Pesquisa organizacional da Sophia

Definição aprovada em 02/12/2026; implementação aplicada no Supabase e publicada na VPS após aprovação explícita do usuário. Referência estudada: Nextadv, `docs/database/schemas/ai_assistant` e `internal_knowledge`, além dos contratos de organização no código. Não altera aquele projeto.

## Responsabilidades

A Sophia conversa e coordena. O Agente de Conhecimento Organizacional (`organizational_knowledge`) interpreta objetivos, seleciona ferramentas, combina resultados e devolve fatos com fontes. RPC é ferramenta, não agente. Inicialmente só há fatos do schema users: não anunciar tarefas, dígitos, cobertura de cidades ou integrações ainda inexistentes.

O Nextadv separa consulta estruturada de busca semântica: um gateway aceita contratos/operacoes fechados e encaminha aos handlers de tarefas, dígitos e cobertura. Índice, projeções e embeddings são outra infraestrutura. Aqui não haverá cópia de cadastros, embeddings, tokenização ou gateway SQL genérico. As tabelas de origem continuam canônicas.

## Perguntas e escopos

- Eu/meu/minha: identidade da sessão autenticada, nunca a pessoa mencionada anteriormente.
- Colega/pessoa nomeada: resolver cadastro ativo, sem limitar à lotação do solicitante. Homônimos exigem esclarecimento; unidade/setor explícitos podem desambiguar.
- Meu setor/equipe: setor e unidade do usuário. Minha unidade: todos os seus setores.
- Setor citado sem unidade: consulta entre unidades. Unidade citada sem setor: todos os setores. Local explícito nunca é descartado.
- Liderança de outra pessoa: setor/unidade daquela pessoa. Líder é do setor nessa unidade; gestor é da unidade, independentemente do setor.
- Ela/ele/nessa unidade: entidades verificadas de respostas desta conversa, reconsultadas antes do uso. Referência ausente ou múltipla exige esclarecimento.
- Integrantes/lideranças podem ser listados ou contados. Unidades e setores ativos também podem ser pesquisados. Setores de uma unidade significam setores com colaboradores ativos nela; não existe associação cadastral entre esses catálogos.

## Contratos

Núcleo profissional comum: userId interno, name, jobPosition, sector, unit, isSectorLeader, isUnitManager. Perfil acrescenta listas de líderes/gestores e seus totais. Referências internas não são fatos para apresentação.

Não entram no conteúdo fornecido ao modelo: papel/role, permissões, Auth ID, CPF, e-mails, telefone, endereço, contrato, salário, contas ou Pix. Autorização continua internamente no executor/banco, sem modificar papéis ou permissões. Mudanças no formulário não ampliam automaticamente o contexto.

A ferramenta aceita operação tipada e referências por nome, usuário autenticado ou referência confirmada. Não recebe SQL, tabela, coluna nem UUID livre escolhido pelo modelo. O servidor resolve nomes e valida referências; o banco valida novamente os filtros fechados. Filtros de nome são literais, ignoram maiúsculas e acentos portugueses; correspondência exata prevalece sobre parcial, mas nunca escolhe entre homônimos.

Resultados distinguem dados disponíveis, esclarecimento, ausência de escopo e indisponibilidade. Listagem vazia bem-sucedida não é falha de acesso. Paginação no servidor por UUID, até 20 por consulta, total independente da página, indicador de completude e continuação. Contagens não são o tamanho da página. O limite é específico do contexto do modelo, sem alterar os limites 100/20 da interface.

Fontes identificam pessoas/unidades/setores reais. A memória usa apenas referências de respostas canônicas da mesma conversa, sem reaproveitar resultados antigos como dados atuais ou como autorização. Cada execução mantém seu próprio registro de referências. Consultas repetidas idênticas no mesmo turno podem reutilizar o resultado; não há cache global.

## Banco e execução

Uma projeção privada em users reúne somente os campos profissionais ativos. Helpers privados montam o perfil e suas lideranças; funções exclusivas de edict_backend expõem contexto próprio e consulta organizacional fechada, sempre com identidade validada. Clientes authenticated/anon/service_role não recebem EXECUTE nem SELECT nessa projeção.

Contexto próprio é preparado junto da execução, sem chamada extra ao modelo para perguntas básicas. Demais consultas são sob demanda pelo subagente LangGraph, com orçamento limitado de rodadas, fontes e uso contabilizados. Nenhuma ferramenta de escrita é adicionada. Cadastro, exclusão e gestão de permissões permanecem nas rotinas existentes.

Novos domínios podem acrescentar ferramentas ao especialista apropriado. Composição usa pessoas/locais confirmados; não requer criar uma tabela universal de conhecimento.

## Validação e publicação

39 testes locais do backend aprovados; um cenário de Redis externo marcado skip. No Supabase, 70 verificações de diretório e 56 de compatibilidade de conversas/auditoria, em transações revertidas. Quatro perguntas reais ao modelo, com 13 chamadas totais de coordenação/especialista, utilizaram exclusivamente fixtures sintéticas; um leitor com lista de IDs/nomes permitidos bloqueou dados reais antes de cada consulta. Validados perfil próprio, colega em outra unidade, pergunta seguinte sobre sua liderança e esclarecimento de homônimos. Não ficou registro sintético ou evento diagnóstico persistido.

Release de implantação do contrato: `20261202-organization-48c287c4ea43`, publicada após aprovação explícita do usuário. A projeção/funções/grants de users foram aplicadas em uma transação, coordenadas com a troca de API/worker. Verificados banco, fila, contrato profissional sem role/permissões e recusa de acesso sem sessão. Inventário dos 19 containers de outros projetos, Redis, redes, volumes e imagens alheias permaneceu idêntico antes/depois. A configuração privada foi preservada. users mantém onze tabelas e 31 triggers, com treze views e 26 funções. Não aplicar isoladamente get_organizational_context à versão antiga: os contratos são incompatíveis.

Conferência posterior à publicação: 60 verificações do diretório aprovadas no banco efetivamente aplicado, com rollback integral das fixtures/eventos. Os quatro corpos de função correspondem aos SQLs canônicos; grants dos quatro papéis clientes/executor e as sete colunas da projeção profissional foram conferidos.

A revisão posterior de saudação foi publicada em 20261202-nav-chat-93a942ccfb76, preservando esse contrato e sem nova alteração de banco.
