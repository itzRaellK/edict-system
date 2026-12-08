# Pedidos em paralelo e conversa contínua da Sophia

Decisão do usuário em 07/12/2026: a Sophia continua conversando enquanto trabalha. Um pedido longo, como tratar documentos, segue em andamento. A pessoa faz outras perguntas, pede outras tarefas, consulta o andamento, cancela ou pede algo que depende do primeiro, sem parar o que está em curso. O primeiro uso é a voz; o backend vale para o chat escrito também.

Estado: implementado em 07/12/2026 (banco, backend e voz). O chat escrito continua com a interface sequencial (um envio por vez na tela) até uma revisão própria.

## Modelo

- **Pedido** é o turno: uma mensagem da pessoa e a resposta da Sophia (`sophia.messages`, par por `request_id`). Não existe uma tabela de tarefas separada: cada pedido é a própria tarefa, e a resposta é a conclusão dela.
- **Vários pedidos em andamento por conversa:** até três ao mesmo tempo. Pedido em andamento é a mensagem da pessoa ainda sem resposta. O quarto é recusado com `conversation_busy` até um terminar.
- **Concessão (lease) por pedido:** `sophia.messages.run_until`, na mensagem da pessoa, marca o início da execução e o prazo. Antes do início fica nulo; um pedido vencido é encerrado como falha no próximo registro. Substitui `conversations.active_request_id`/`active_request_until`, removidas.
- **Ordem do histórico:** a resposta fica no turno do próprio pedido. Um pedido longo pode receber a resposta depois de turnos mais novos já respondidos. O contexto de cada execução é o histórico até o seu turno, preparado quando ela começa.

## O que a Sophia sabe e pode fazer

- **Em andamento:** cada execução recebe a lista dos outros pedidos da conversa ainda sem resposta (texto e id). Assim responde "como está o tratamento?" e evita repetir um trabalho que já está em curso.
- **Cancelar** (`request_cancel`): encerra um pedido em andamento da mesma conversa a pedido da pessoa. A resposta do pedido passa a ser "Pedido cancelado." A execução percebe na próxima verificação de autorização e para sem gravar resultado.
- **Esperar outro** (`request_wait`): quando o novo pedido depende do resultado de um em andamento ("depois guarda o contrato na pasta dele"), a execução aguarda a resposta do outro, sem bloquear a conversa, e segue com esse resultado.
- **Sem presumir:** pedidos independentes rodam em paralelo; dependência é decidida pelo contexto, como as demais decisões, sem lista de gatilhos.

## Voz

- **Primeiro plano curto:** depois de um pedido, a Sophia diz a frase de espera e acompanha a execução. Se a resposta não chega em poucos segundos, ela avisa que continua trabalhando e volta a ouvir. O pedido segue em segundo plano, e a pessoa pode falar outra coisa.
- **Arquivos:** depois de "Recebi os arquivos…", o tratamento segue em segundo plano e a escuta volta na hora.
- **Respostas que chegam depois:** entram numa fila de fala. Ela só fala quando não está falando e a pessoa não está falando (sem transcrição parcial recente). As falas não se sobrepõem.
- **Microfone:** aberto enquanto ela trabalha, fechado só enquanto ela fala (eco). Interromper a fala continua proposta.
- **Encerrar com pedidos em andamento:** a conversa temporária só é excluída quando eles terminam. O resultado aparece num aviso do toaster.

## Limites

- No máximo três pedidos em andamento por conversa e a concorrência global do worker.
- Uma execução que espera outra (`request_wait`) respeita o próprio prazo.
- Não há fila persistente de dependências: esperar acontece dentro da execução.
- Excluir a conversa continua recusado enquanto há pedido em andamento.
