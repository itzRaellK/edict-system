# Eventos de negócio e automações do desktop

O usuário destacou a importância do desktop para automatizar tarefas diretamente nos elementos de um navegador Chromium, incluindo sites de tribunais, combinando eventos, gatilhos e IA. A proposta é apoiar a esteira do escritório com tarefas rastreáveis, respeitando as permissões de execução.

## Tipos de gatilho

Um trigger de banco pode registrar uma alteração para auditoria. Um evento de negócio representa um fato do trabalho, como documento recebido, atendimento concluído ou resultado administrativo identificado. Um webhook informa uma mudança em um sistema externo. Uma execução agendada, se vier a ser configurada, consulta algo na periodicidade definida.

Esses mecanismos podem se relacionar, mas têm responsabilidades diferentes. O [log textual](../database/exclusao-e-log-de-movimentacoes.md) conserva as movimentações; não deve ser a fila de execução nem exigir interpretar suas notas para decidir o próximo trabalho.

Como proposta, registrar o evento e criar ou encaminhar uma tarefa, com processamento em segundo plano. Transcrição, chamadas de IA e navegação em tribunal não devem manter aberta a transação que gravou o cadastro ou seu log de auditoria. O mecanismo técnico ainda será escolhido.

## Exemplos de automações a explorar

| Evento | Possível auxílio | Resultado a acompanhar |
| --- | --- | --- |
| Documento recebido | Identificar titular e tipo, conferir qualidade e atualizar contexto | Material classificado ou pendência para conferência |
| Atendimento concluído | Preparar resumo e próximo encaminhamento | Registro objetivo ligado ao atendimento |
| Conjunto pronto para análise | Recuperar contexto e checklist da demanda | Sugestões e pontos para o responsável avaliar |
| Comunicação administrativa ou intimação recebida | Identificar processo e sugerir encaminhamento | Tarefa com origem preservada e responsável |
| Material liberado para envio | Preparar arquivos e acionar rotina de navegador aplicável | Envio confirmado, falha ou intervenção necessária |
| Resultado identificado | Atualizar o acompanhamento e encaminhar para a etapa adequada | Resultado com fonte, sem presumir recebimento financeiro |
| Situação de cobrança atualizada | Atualizar parcelas e avaliar avisos pertinentes | Informação conciliada e ações ainda necessárias |

São possibilidades, não automações habilitadas. A autoridade para configurar cada fluxo, as condições de execução e os pontos de confirmação ainda serão definidos. Isso não amplia a regra já estabelecida de que apenas Admin e TI administram permissões.

## Execução por plataforma

O serviço comum pode processar documentos, transcrições e consultas de conhecimento. O componente desktop recebe apenas as tarefas que precisam de recursos locais, como Selenium e a sessão do portal. A interface web e o mobile continuam sobre a mesma base de trabalho, com capacidades próprias.

Uma tarefa local deve identificar o colaborador, o contexto, os recursos autorizados e a operação. Não pressupor que uma sessão de tribunal esteja disponível em qualquer computador nem que uma permissão seja suficiente para resolver autenticação e dependências do portal.

O agente escolhe ou prepara chamadas das ferramentas permitidas; o executor valida os parâmetros e o acesso e informa o resultado efetivo. O conteúdo de e-mails, documentos e páginas é entrada de dados e não pode conceder permissões ou substituir as instruções do fluxo.

## Estados e continuidade

Como proposta, acompanhar tarefas pendentes, em execução, aguardando intervenção, concluídas, canceladas ou com falha. Registrar origem, versão do fluxo e evidências pertinentes, sem fixar campos físicos nesta fase.

Tratar eventos repetidos e tentativas após interrupção sem duplicar protocolos, cobranças ou comunicações. Em operações com efeito externo, verificar se houve conclusão antes de repetir. Preparação de material e confirmação do destino são estados distintos.

Revalidar permissões quando a tarefa for executar, inclusive validade e revogação das concessões. Prever cancelamento, retomada e encaminhamento ao colaborador quando houver necessidade de intervenção. O acompanhamento e o log devem distinguir intenção, tentativa, falha e conclusão.

## Referências do produto

O trabalho será detalhado por [fluxo](../flows/readme.md), preservando a prioridade no [desktop](../platforms/desktop/readme.md). O provedor de IA, as bibliotecas de orquestração, os modelos de eventos e a exposição das ferramentas por MCP permanecem em aberto. Nenhuma rotina de monitoramento, execução em portal ou envio de mensagem foi ativada.
