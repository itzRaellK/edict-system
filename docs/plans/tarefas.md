# Sistema de tarefas

Registro da conversa de 20/12/2026. É um desenho em discussão: nada foi criado no banco, no backend ou nas telas.

As tarefas serão definidas antes das etapas dos processos. O Edict não copia o sistema usado hoje no escritório: lá, o processo é criado cedo demais só para poder receber tarefas.

## Demanda, processo e tarefa

| Item | O que é |
| --- | --- |
| **Demanda** | O assunto que o cliente trouxe. É nela que acontece a análise |
| **Processo** | Nasce quando a análise é aprovada, já ligado à demanda |
| **Tarefa** | Algo que uma pessoa precisa fazer |

A tarefa pode estar ligada a uma demanda, a um processo, a um cliente ou a nada, no caso de uma tarefa interna.

Se a análise não for aprovada, a demanda fica guardada com o motivo e não vira processo. Ela pode ser reaberta, por exemplo, com um documento novo. O usuário aprovou essa separação como primeira tentativa, a avaliar no uso.

## Pessoas

**Decisões do usuário:**

| Papel | Regra |
| --- | --- |
| **Autor** | A conta que criou a tarefa. Automático, sem edição; aparece na linha do tempo |
| **Responsável** | Uma única pessoa, que faz e conclui |
| **Acompanhantes** | Nenhum ou vários. Só acompanham |

A separação existe porque hoje quem cria a tarefa também se coloca como responsável, e não dá para saber quem deve fazer.

Mais de um responsável foi avaliado e retirado desta primeira versão.

**Propostas:**

- A mesma pessoa não pode ser responsável e acompanhante da mesma tarefa.
- O autor encontra o que criou no filtro "Criadas por mim", sem precisar se incluir na tarefa.
- Partes diferentes para pessoas diferentes são tarefas separadas.
- O responsável pode ser trocado, e a troca fica no histórico.

## Datas

| Data | Quem define | Para que serve |
| --- | --- | --- |
| **Início** | A pessoa, pode mudar | Quando a tarefa entra na lista de trabalho. Antes disso, já aparece no calendário |
| **Prazo** | A pessoa, pode mudar | Até quando precisa ser feita |
| **Concluída em** | Automática | Quando foi concluída de fato |
| Criada em e atualizada em | Automáticas | Registro interno |

O usuário chamou o prazo de "data de conclusão". A proposta é usar **prazo**, para não confundir com o dia em que a tarefa foi concluída.

## Textos

- **Anotação:** o que precisa ser feito, escrita por quem cria.
- **Resultado:** o que foi feito, preenchido pelo responsável ao concluir.

## Tarefas que movem o processo

O usuário quer que algumas tarefas atualizem a etapa do processo e que outras não mexam nela.

Proposta: a etapa muda pelo **resultado** da tarefa, não pela criação. Cada tipo define o que a pessoa informa ao concluir e o que acontece depois.

| Tipo | Ao concluir, informa | O que acontece |
| --- | --- | --- |
| Analisar caso | Viável ou não | Viável: cria o processo na via administrativa e abre "Protocolar no INSS" |
| Protocolar no INSS | Número e data do protocolo | Abre "Acompanhar resultado" |
| Acompanhar resultado | Decisão e data | Concedido: segue para o financeiro. Negado: abre "Reanalisar caso" |
| Reanalisar caso | Segue ou não | Segue: passa para a via judicial e abre "Elaborar petição" |
| Elaborar petição | Peça aprovada | Abre "Distribuir ação" |
| Distribuir ação | Responsável, jurisdição, comarca e data | O processo passa a constar como distribuído |
| Tarefa livre | O que foi feito | Não mexe no processo |

Estes são os tipos sugeridos para começar pelo previdenciário, ainda sem confirmação do usuário. Audiência, sentença, sustentação oral e acórdão entram depois. Consumidor e trabalhista usam a mesma estrutura, com os próprios tipos.

- Protocolo, decisão e datas ficam em tabelas próprias, para as contagens. A tarefa é o lugar em que a pessoa preenche.
- "Acompanhar resultado" já nasce ligada ao protocolo certo, sem precisar procurar o registro.
- A etapa também pode ser corrigida à mão, com registro de quem mudou.

## Ligação com o restante

- **Linha do tempo:** reúne a demanda, as tarefas e o processo, com autor, responsável e acompanhantes.
- **Peças:** a página recebe as peças das tarefas "Elaborar petição".
- **Agentes:** no futuro, o agente prepara o parecer da análise ou da reanálise dentro da tarefa. O parecer é revisado, e a pessoa conclui.

## Decisões pendentes

1. Tipos de tarefa do previdenciário entre a chegada do cliente e a distribuição.
2. Se a página Etapas e o schema `steps` continuam necessários. Consulte [etapas dos processos](etapas-dos-processos.md).
3. Como registrar a demanda quando o tipo de ação ainda não é conhecido. Hoje ele é obrigatório em `context.demands`.
4. Como a revisão da análise e da reanálise entra nas tarefas, com um responsável por tarefa.
5. Tabelas e colunas, a escrever e revisar antes do SQL.
