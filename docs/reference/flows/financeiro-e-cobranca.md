# Atendimento financeiro e acompanhamento de cobranças

O usuário informou que o financeiro também realiza atendimento presencial, integrando a fila de atendimento. No final do trabalho jurídico, acompanha o recebimento pelo cliente, os honorários devidos ao escritório, pagamentos parcelados por boleto e inadimplência, com avisos pelo WhatsApp. Asaas já havia sido citado no fluxo de recebimentos.

## Atendimento na fila presencial

O atendimento financeiro usa a fila descrita em [atendimento e qualidade](atendimento-e-qualidade.md), com informações e operações limitadas às permissões do colaborador. A forma de encaminhar, transferir ou realizar mais de um atendimento na mesma visita ainda será definida.

Registrar a dúvida, a orientação prestada, o que foi combinado e eventuais tarefas. Questões financeiras podem surgir durante o andamento do trabalho, sem depender exclusivamente de um desfecho jurídico.

## Resultado e recebimento

O usuário descreveu que, quando há resultado favorável e o cliente recebe, ocorre o pagamento dos honorários. A proposta é distinguir resultado reconhecido, valor ou recebimento previsto, recebimento efetivamente verificado e honorários pagos ao escritório.

O sistema deve relacionar as informações ao cliente, à demanda ou processo e ao contrato aplicável. Resultado favorável não deve gerar baixa automática de recebimento. Condições, base de cálculo, vencimentos e parcelamento ainda serão detalhados, sem percentuais ou valores definidos.

## Cobranças e parcelas

Como possibilidade, apresentar obrigações, parcelas, vencimentos, situação e evidências de confirmação recebidas do provedor ou conferidas pelo responsável. Evitar misturar o valor recebido pelo cliente com a quantia devida ou paga ao escritório.

A [documentação de webhooks do Asaas](https://docs.asaas.com/docs/webhooks-e-eventos) descreve notificações de mudanças em cobranças e pagamentos e o tratamento de duplicidades e reprocessamentos. Essa é uma possibilidade técnica para manter o acompanhamento atualizado, sem presumir eventos ou configurações já ativos na conta do escritório.

Pagamentos, cancelamentos, correções ou renegociações precisam refletir na situação apresentada e nas ações seguintes. Eventos repetidos ou fora de ordem não devem criar outra cobrança nem outra baixa para a mesma operação. A integração e as regras de conciliação ainda serão especificadas.

## Inadimplência e avisos

O usuário informou mensagens de aviso pelo WhatsApp para inadimplentes. A proposta é definir destinatário, conteúdo, gatilho, frequência e registro da tentativa e do resultado. O provedor de mensagens ainda não foi selecionado.

Antes de cada aviso, verificar a situação vigente da parcela e o contato associado. Pagamento confirmado, cancelamento ou negociação precisa atualizar ou suspender as ações que deixaram de fazer sentido. Registrar estados recebidos do provedor sem confundir envio, entrega e leitura.

O texto das mensagens, a política de cobrança e quais ações exigem revisão ainda serão discutidos. Nada foi enviado ou agendado nesta fase; estes são requisitos para desenho posterior.

## Continuidade do contexto

O contexto compartilhado pode informar, a quem tiver permissão, se existe acompanhamento financeiro e qual tarefa é necessária. Detalhes de valores e condições permanecem restritos pelos acessos aplicáveis. O histórico operacional e o log textual de movimentações têm finalidades distintas.
