# Proteção do próprio papel

Ponto 3 do [plano de permissões e papéis](permissoes-e-papeis.md).

## Regras aprovadas

- Em Usuários, quem tem acesso de edição pode trocar o próprio `role_id`. Uma vez feitas as primeiras atribuições de `settings.manage`, o banco exige que a transação preserve pelo menos um perfil ativo com login e a permissão efetiva. O próprio titular conta se o papel de destino mantiver esse acesso.
- Quem tem `settings.manage` pode editar as demais permissões do papel que ocupa quando a edição das atribuições for liberada. O banco protege o vínculo de `settings.manage` desse papel contra exclusão, inativação e troca de IDs.
- Uma pessoa autorizada pode revogar `settings.manage` de outro papel, sujeito à proteção do [último acesso a Configurações](acesso-a-configuracoes.md). A edição das atribuições pela tela Papéis entra na ativação das políticas de Configurações.

## Tarefas

- [x] Atualizar o plano geral e o contrato do schema `users`.
- [x] Permitir a troca do próprio papel com a proteção do último acesso e preservar a proteção da atribuição em `users.role_permissions`.
- [x] Habilitar Papel no próprio cadastro e exibir a recusa do último acesso no toaster.
- [x] Verificar a troca permitida, a perda do último acesso, a revogação direta protegida e a concorrência.
- [x] Ensaiar a mudança no Supabase com rollback, aplicar o SQL e conferir as funções e policies.

## Verificação

- Revisão aplicada no Supabase depois de um ensaio com rollback. A troca foi recusada quando deixava zero acessos e aceita quando outra pessoa mantinha a permissão efetiva. Os dois mecanismos de proteção de Configurações foram conferidos após o commit. O teste do Electron cobriu o campo Papel, a recusa e o salvamento.
- O teste `node edict-desktop-app/tests/database/check-permissions.mjs` usa duas sessões para verificar a revogação quando outra transação altera o papel do autor. A checagem lê com `FOR SHARE` a linha do autor e usa o papel confirmado pela outra transação. [Locks de linha no PostgreSQL](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS)
