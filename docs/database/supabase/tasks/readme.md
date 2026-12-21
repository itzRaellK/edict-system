# Schema `tasks`: tarefas dos processos

Estado: **aplicado e conferido no Supabase em 21/12/2026**, com autorização do usuário. As decisões estão no [plano de tarefas](../../../plans/tarefas.md).

## Tabelas

As duas têm também as colunas universais do projeto.

| Tabela | Colunas próprias | Regra |
| --- | --- | --- |
| `tasks` | `case_id`, `description`, `responsible_user_id`, `starts_on`, `due_on`, `completed_at`, `completed_by` | Sempre de um processo, que não muda depois. Prazo nunca antes do início |
| `task_followers` | `task_id`, `user_id` | Acompanhantes, uma vez por tarefa. Remover inativa o vínculo |

- O autor é o `created_by`; o cliente vem do processo.
- A data e quem concluiu são gravados pelo trigger `check_task`. Reabrir limpa os dois.
- Excluir o processo exclui as tarefas dele, com evento em audit.

## Leitura e escrita

- `tasks_overview`: tarefa, cliente, processo, responsável, acompanhantes e autor, com `search` por nome, CPF/CNPJ e números do processo.
- Escrita direta nas tabelas, com RLS por usuário ativo e grants por coluna. O schema está em `pgrst.db_schemas`.
- Ordem de criação: arquivos 01 a 06, depois de `users`, `customers`, `matters` e `audit`.

## Tela

Página **Tarefas** (`#/tarefas`), pelo prazo mais próximo. Por padrão mostra as abertas até o fim do mês vigente, inclusive as atrasadas de meses anteriores. Mês e Ano filtram pelo prazo.
