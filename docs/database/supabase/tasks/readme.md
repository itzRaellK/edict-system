# Schema `tasks`: tarefas dos processos

Estado: **aplicado e conferido no Supabase em 21/12/2026**, com autorização do usuário. As decisões estão no [plano de tarefas](../../../plans/tarefas.md).

## Tabelas

Todas têm também as colunas universais do projeto.

| Tabela | Colunas próprias | Regra |
| --- | --- | --- |
| `task_types` | `name`, `sort_order`, `pleading_type_id`, `pleading_action` | Catálogo. `creation` escreve e `correction` corrige a peça do tipo indicado |
| `tasks` | `case_id`, `task_type_id`, `description` (anotação opcional), `pleading_id`, `responsible_user_id`, `starts_on`, `due_on`, `completed_at`, `completed_by` | Sempre de um processo. Processo e tipo não mudam depois. Prazo nunca antes do início |
| `task_followers` | `task_id`, `user_id` | Acompanhantes, uma vez por tarefa. Remover inativa o vínculo |

- O autor é o `created_by`; o cliente vem do processo.
- A data e quem concluiu são gravados pelo trigger `check_task`. Reabrir limpa os dois.
- Excluir o processo exclui as tarefas dele, com evento em audit.

## Tarefas de peça

Criar uma tarefa com `pleading_action` coloca a peça na fila, pela rota `POST /v1/pleadings/tasks/:id`, uma única vez:

- **Redigir:** cria a peça no processo. O responsável da tarefa assina, e a anotação vira a orientação do caso.
- **Corrigir:** usa a última peça daquele tipo em conferência no processo. O agente relê o DOCX atual e grava uma versão nova; a anterior continua guardada.

A tarefa guarda a peça em `pleading_id`. Se a peça não puder entrar na fila, a tarefa continua salva e a tela diz o motivo.

Os 19 tipos iniciais estão em `07_tasks_reference_data.sql` e ainda serão revisados pelo usuário. Não há tela para editá-los.

## Leitura e escrita

- `tasks_overview`: tarefa, cliente, processo, responsável, acompanhantes e autor, com `search` por nome, CPF/CNPJ e números do processo.
- Escrita direta nas tabelas, com RLS por usuário ativo e grants por coluna. O schema está em `pgrst.db_schemas`.
- Ordem de criação: arquivos 01 a 06, depois de `users`, `customers`, `matters`, `pleadings` e `audit`, e então o 07.

## Tela

Não há página Tarefas (decisão do usuário em 21/12/2026). A tarefa é criada pelo ícone na coluna Ações de **Clientes** e de **Processos**: em Processos, já no processo da linha; em Clientes, escolhendo um processo daquele cliente. A futura tela inicial, separada do chat, também vai criar e mostrar as tarefas. Até lá, não há onde ver, editar ou concluir as já criadas; o contrato de `shared/tasks.ts` já prevê essas operações.
