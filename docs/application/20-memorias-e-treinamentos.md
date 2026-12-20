# Memórias e treinamentos da Sophia

Decisão do usuário em 20/12/2026: a Sophia trabalha com memória pessoal, memória do escritório e treinamentos. As skills foram removidas, com a tabela, as funções, as rotas e a aba, porque eram só texto e se confundiam com treinamento.

| Tipo | O que guarda | Exemplo |
| --- | --- | --- |
| Memória pessoal | O que a Sophia lembra sobre a pessoa. Vale só para ela. | “Prefiro respostas curtas” |
| Memória do escritório | Diretrizes que valem para a equipe. | Uma regra interna de horário |
| Treinamento | Como fazer ou usar alguma coisa, inclusive o próprio Edict. Pode incluir etapas, exemplos, condições e dúvidas identificadas na fonte. | Como registrar um novo atendimento |

Os agentes e suas instruções ficam no código. O usuário ainda vai definir uma tabela de prompts e documentos para enriquecer agentes existentes. O agente avaliará quando usá-la e continuará funcionando sem ela.

A Sophia consulta treinamentos ativos pelo título ou pelo assunto, usando termos do título e do conteúdo. A busca considera trocas de letras vizinhas e prioriza correspondências no título. O catálogo retorna prévias. A Sophia lê o conteúdo em partes quando a resposta depende do procedimento e pede esclarecimento se houver mais de uma orientação plausível.

## Confirmação pelo chat

A Sophia identifica a intenção pelo contexto e pelo resultado que a pessoa quer. Se houver dúvida, nomeia as ações em linguagem de escritório, por exemplo, “Você quer criar uma memória do escritório ou um treinamento?”.

Ao receber um pedido de ensino ou memória, a Sophia apresenta o tipo, o conteúdo e o alcance propostos. Uma resposta como “pode” confirma a proposta anterior quando a intenção está clara no contexto. Se o conteúdo ou alcance mudar, a Sophia apresenta a versão atualizada para confirmação. A confirmação salva o que foi mostrado e disponibiliza o registro no alcance indicado.

Cada pessoa gerencia só as próprias memórias pessoais. As memórias do escritório e os treinamentos são abertos a qualquer usuário ativo. Na página de Memórias, as abas Pessoais, Escritório e Treinamentos compartilham tabela, filtros, criação, edição e exclusão. Ao confirmar a exclusão, o modal fecha, a linha fica em “Excluindo…” e a interface permanece disponível. Uma falha oferece nova tentativa na linha. O banco controla autoria, exclusão lógica e auditoria.

## Fontes e acervo

Anexos comuns são transitórios. O original fica no volume privado durante o processamento. A conversa conserva a extração integral e a conclusão até sua exclusão. Imagens PNG, JPEG e WebP podem ser lidas por visão. Quando o anexo serve de fonte a um treinamento confirmado, o registro guarda a extração integral e a referência ao documento usado, sem arquivamento automático.

O acervo no Backblaze depende de um pedido explícito enquanto o original está disponível. Quando a última referência ativa de chats e treinamentos a um arquivo de acervo usado como fonte for excluída, o worker remove o original e o texto extraído. O registro técnico e sua auditoria permitem controlar a operação e repetir a limpeza em caso de falha. Um arquivo do acervo independente continua disponível para o dono.

Treinamentos preservam seus registros e fontes confirmadas quando o chat de origem é excluído. A revisão de um registro pelo chat mantém a versão vigente até a confirmação.
