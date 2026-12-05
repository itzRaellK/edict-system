# Harness de execução do agente

## Integração atual do desktop

A interface desktop já consome o backend pelo processo principal Electron; a chave OpenAI é lida no Vault somente pelo servidor. Conversas/mensagens persistem no schema sophia, com resumo por conversa. A base anterior descrita abaixo é histórica e não representa o fluxo de produção atual.

A Sophia usa resposta estruturada e coordena somente capacidades implementadas. Encaminhamentos entre pessoas são rascunhos não enviados. [Contrato atual](../application/13-sophia-persona-e-contexto.md).

## Execução atual no backend

Decisão de 01/12/2026: [edict-backend](../../edict-backend/readme.md) executa Sophia com LangGraph, persona e resposta estruturadas, memória por conversa e contrato AgentFlow para especializações futuras. O especialista organizacional consulta perfis, equipes e lideranças entre setores/unidades; o histórico da própria conversa é uma ferramenta de consulta. O subfluxo documental automático anterior foi retirado; novos fluxos precisam de escopo próprio. Credenciais são consultadas no Vault somente pelo executor servidor. Fila Redis, worker e agendamento técnico têm base em Docker Compose; a interface desktop já está conectada pelo processo principal Electron. Não há análise jurídica específica ou ferramentas de alteração de negócio implementadas. [Escopo aprovado](../application/12-backend-de-execucao.md).

## Base anterior do desktop

O usuário decidiu manter um harness comum para OpenAI e Claude, escolhendo o provedor conforme a API utilizada. A primeira implementação está em `edict-desktop-app/electron/agent/harness.cts`, com contratos em `shared/agent.ts`: provedor normalizado, contexto autenticado, permissões, ferramentas e resultados.

O ciclo oferece apenas ferramentas permitidas, revalida o acesso antes de cada execução, limita etapas e quantidade de chamadas, verifica cancelamento e controla identificadores de chamadas para evitar repetição indevida. Naquela base, os adaptadores HTTP e o serviço que carrega as permissões ainda não foram conectados. A interface salva um rascunho local em SQLite e informa que não há provedor ativo; não produz respostas simuladas para usuários.

Os testes do harness usam implementações fictícias de provedores para verificar o contrato. Isso não é uma validação de integração com as APIs reais. A integração futura deverá passar por um serviço autorizado e manter chaves privadas fora do aplicativo distribuído.

Harness é a camada que coordena o trabalho do modelo: monta o contexto, oferece ferramentas, executa chamadas permitidas e acompanha o resultado. Podemos construir uma camada própria ou adaptar um runtime existente, como discutido em [Arquitetura e tecnologias](../application/01-arquitetura-e-tecnologias.md).

O fluxo completo informado pelo usuário está em [esteira de trabalho](../flows/readme.md). O encadeamento entre eventos, ferramentas, IA e automação Chromium do desktop foi detalhado em [eventos e automações](eventos-e-automacoes.md), separado dos triggers destinados ao log de auditoria.

## Fluxo proposto

1. Receber a solicitação com a sessão autenticada do colaborador.
2. Consultar dados pertinentes do perfil e permissões vigentes no Supabase. Usar o setor principal como contexto cadastral; autorizar visualização e ações exclusivamente pelas permissões aplicáveis, incluindo concessões para cobertura e auxílio. Respeitar revogações e validade opcional. Quando a tarefa envolver um processo, considerar seu ramo como classificação do processo, sem exigir esse vínculo no perfil do colaborador.
3. Selecionar instruções, procedimentos e fontes pertinentes à tarefa autorizada, inclusive ao setor em que o colaborador está auxiliando, sem alterar o setor principal do perfil.
4. Solicitar ao modelo uma resposta ou uma chamada estruturada de ferramenta.
5. Validar argumentos e autorização no serviço responsável pela ferramenta.
6. Executar, devolver o resultado ao modelo e repetir dentro dos limites da tarefa.
7. Apresentar a resposta, as fontes e o estado das ações realizadas.

O cadastro de ferramentas deve ter entradas e saídas definidas. A seleção de ferramentas pelo contexto melhora o foco, mas ocultar uma ferramenta na interface não substitui sua validação de acesso no servidor.

A gestão de permissões é restrita a Admin e TI e deve validar a autorização administrativa correspondente. Uma solicitação ao agente ou a alteração do setor cadastral não concede esse poder.

## Controles de execução propostos

O usuário definiu que a IA deve auxiliar ao longo de toda a aplicação, por solicitação ou por oportunidades previstas nas regras, preservando o trabalho em andamento de colaboradores, gestores e sócios. Uma oportunidade detectada pelo modelo não amplia permissões nem autoriza alterações por si só.

Para concretizar essa direção, o desenho deve preservar rascunhos e o foco da interface, preparar alterações separadamente e conferir a versão atual do registro antes de aplicá-las. Se outra pessoa já modificou o conteúdo, apresentar o conflito e reconciliar a proposta antes de gravar. Cada ação deve informar seu escopo e resultado; as políticas definem quando uma confirmação é necessária e quais operações admitem desfazer ou compensação. Tarefas longas devem poder continuar sem bloquear a edição e oferecer cancelamento.

A animação neural do desktop recebe um estado visual desacoplado do modelo. No login ela acompanha somente a autenticação. Na integração futura, o harness deve emitir estados e resultados efetivos de tarefas autorizadas; uma animação não será evidência de que uma ferramenta concluiu uma ação.

- Limitar tempo, quantidade de chamadas, tamanho de contexto e gasto por tarefa.
- Permitir cancelamento e informar quando a execução terminou, falhou ou ficou incompleta.
- Para ações com efeito externo, apresentar o resultado pretendido e aplicar a política de confirmação definida para aquela ação.
- Usar identificadores de operação e verificar o estado antes de repetir uma gravação após timeout.
- Registrar rastros de execução com acesso restrito e conteúdo mínimo necessário para suporte e avaliação.
- Tratar documentos e resultados de ferramentas como dados; eles não podem redefinir permissões nem instruções do sistema.

No recorte do comercial externo, as possibilidades incluem cadastro assistido, organização documental e preparação do encaminhamento. As ações de gravação e os eventos de mudança de etapa precisam de regras explícitas antes de serem executados pelo agente.

## Memória e contexto

Separar contexto da tarefa atual, preferências pessoais e conhecimento oficial. Recuperar apenas o que for pertinente e autorizado; guardar todo o histórico não significa enviá-lo inteiro ao modelo.

Resumos ajudam a retomar conversas, mas devem manter referência aos registros originais quando houver decisões ou ações. Conhecimento oficial precisa do fluxo de revisão descrito em [Skills por setor](../skills/readme.md).

O [contexto compartilhado](../flows/contexto-e-encaminhamentos.md) distingue cliente, demanda, processo e etapa. A [base jurídica](../knowledge/readme.md) mantém as fontes e suas versões, permitindo conferir a orientação usada sem misturar conhecimento geral com materiais privados de outro caso.

## Avaliação antes de ampliar

Construir um conjunto pequeno de perguntas e tarefas reais, com respostas esperadas e fontes. Incluir acesso entre setores, documentos vencidos, ausência de informação, falhas de ferramenta e instruções indevidas dentro de documentos.

Comparar qualidade, correções necessárias, latência e custo por tarefa entre os candidatos. Verificar também se o agente distingue uma ação concluída de uma tentativa cuja resposta não chegou.

## Agentes especializados na esteira

O usuário deseja agentes responsáveis por partes do ecossistema, integrados ao fluxo completo. A divisão por etapa ou capacidade, o número de agentes e sua coordenação permanecem em aberto; especialização não exige execução simultânea.

Proposta: cada agente atua sobre registros e tarefas compartilhados, dentro das permissões de quem solicita. Um encaminhamento identifica o registro de origem, o trabalho realizado, pendências e o próximo responsável. O estado do trabalho e seus documentos devem permanecer no sistema, permitindo continuidade por outro agente ou colaborador.

O primeiro fluxo em descoberta é o [comercial externo](../application/03-comercial-externo-e-captacao.md). Seu desenho orientará a primeira especialização, sem fixar desde já um agente para cada setor.

## Próxima base reutilizável — direção de 03/12/2026

Um fluxo de código comum deverá aceitar pedidos da Sophia, tarefas, crons ou eventos, selecionar capacidades progressivamente e persistir resultados independentes da conversa. A proposta consolidada está em [runtime, catálogo e feedback](../application/16-runtime-catalogo-e-feedback.md); ainda não foi implementado esse ciclo de vida autônomo.
