# Sistema de tarefas

Conversas de 20 e 21/12/2026. **Primeira versão feita em 21/12/2026:** [schema `tasks`](../database/supabase/tasks/readme.md) e criação pelas ações de Clientes e Processos. Não há página Tarefas; a lista ficará na futura tela inicial, separada do chat.

## Decisões do usuário em 21/12/2026

- A referência é o ADVBOX: **toda tarefa fica em um processo**. O cliente vem do processo. Não há tarefa ligada só ao cliente, à demanda, ao lead ou a nada.
- **O processo pode ser criado a qualquer momento, desde que a pessoa já seja cliente.** Lead não tem processo; depois da conversão em cliente, pode ter. O banco já aplica essa regra em `matters.cases`.
- A tarefa não tem campo de resultado.
- A tarefa não muda nada no processo nesta primeira versão. As fases e etapas já existem (`matters.case_phases` e `case_steps`).

Estas decisões substituem o desenho de 20/12/2026, em que a tarefa podia ficar na demanda ou no cliente e o processo só nascia depois da análise aprovada.

## A tarefa

| Campo | Regra |
| --- | --- |
| **Processo** | Obrigatório, um só. Busca por nome, CPF ou número do processo/protocolo; cada opção mostra nome, CPF, número e tipo de ação, como em Nova peça |
| **Tarefa** | Tipo escolhido no catálogo, como Solicitar documentos ou Redigir petição inicial |
| **Anotação** | Opcional, escrita por quem cria |
| **Responsável** | Uma única pessoa, que faz e conclui |
| **Acompanhantes** | Nenhum ou vários. Só acompanham |
| **Início** | Obrigatório, definido pela pessoa, pode mudar |
| **Prazo** | Obrigatório, definido pela pessoa, pode mudar. Com o início, forma o período para realizar a tarefa |
| **Autor** | Automático, a conta que criou a tarefa |
| **Concluída em** | Automático |

Autor e responsável são separados porque hoje quem cria a tarefa também se coloca como responsável, e não dá para saber quem deve fazer.

## Tabelas

Schema próprio `tasks`. As duas tabelas têm também as colunas universais do projeto.

### `tasks.tasks`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | Chave |
| `case_id` | `uuid` | Processo, obrigatório |
| `task_type_id` | `uuid` | Tipo, obrigatório |
| `description` | texto | Anotação, opcional |
| `pleading_id` | `uuid` | Peça que a tarefa colocou na fila |
| `responsible_user_id` | `uuid` | Responsável, obrigatório |
| `starts_on` | data | Início, obrigatório |
| `due_on` | data | Prazo, obrigatório, nunca antes do início |
| `completed_at` | data e hora | Vazia enquanto a tarefa está aberta |
| `completed_by` | `uuid` | Quem concluiu, preenchido com `completed_at` |

O autor é o `created_by` universal. O cliente é consultado pelo processo, sem cópia.

### `tasks.task_followers`

| Coluna | Tipo | Regra |
| --- | --- | --- |
| `id` | `uuid` | Chave |
| `task_id` | `uuid` | Tarefa |
| `user_id` | `uuid` | Acompanhante, uma vez por tarefa |

## Tipos de tarefa

Decisão do usuário em 21/12/2026: há uma tarefa para cada tipo de peça (petição, impugnação, embargos, recurso), para redigir e para corrigir, e criá-la coloca a peça na fila. A lista inicial foi montada pelo entendimento do trabalho e será revisada por ele.

## Para depois

- Algumas tarefas atualizarão a etapa do processo e outras não, como o usuário pediu em 20/12/2026. As fases e etapas já existem; falta definir quais tarefas mudam a etapa.

## Exclusão do processo

Decisão do usuário em 21/12/2026: as tarefas são excluídas junto com o processo, como o histórico dele. Em `case_id`, `ON DELETE CASCADE`, com evento em audit.
