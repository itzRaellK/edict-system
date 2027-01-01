# Permissões da sessão e último acesso a Configurações

Primeiro recorte do [plano de permissões e papéis](permissoes-e-papeis.md). Hoje as páginas usam a sessão ativa. Este recorte entrega a resolução de permissões e a proteção do último vínculo efetivo. A atribuição inicial de permissões aos papéis e a troca das regras de acesso das páginas seguem o plano geral.

## Contrato

- O perfil entra pela sessão ativa do Supabase Auth. O usuário aponta para um papel por UUID. O par `role_id, permission_id` identifica a atribuição. Papel, permissão e atribuição precisam estar ativos. Nomes e rótulos servem à exibição.
- `users.has_permission(code)` testa um único código com `EXISTS` sobre o papel da sessão e as chaves indexadas. `users.my_permissions()` lista os códigos efetivos e alimenta `get_my_profile()` em uma chamada. A interface pode usar a lista para montar a navegação. Operações protegidas consultam a permissão no banco no momento da gravação ou leitura.
- O catálogo inicial contém `settings.manage` e é publicado pelo worker. O código identifica a capacidade que a operação exige. O vínculo gravado usa as FKs. Neste recorte as atribuições são preparadas pela conexão administrativa. A edição em Papéis entra junto com a autorização de Configurações.
- A primeira atribuição de `settings.manage` precisa deixar, ao confirmar a transação, ao menos um perfil ativo com `auth_user_id` vinculado e com acesso efetivo. A partir daí, a mesma condição vale em toda transação que possa mudar esse resultado. O controle interno serializa as gravações concorrentes inclusive quando afetam usuários e papéis diferentes. A validação no commit permite transferir o acesso em uma única transação. [Isolamento de transações no PostgreSQL](https://www.postgresql.org/docs/current/transaction-iso.html)
- `last_settings_access` é o código técnico da recusa. Em Configurações, a ponte o traduz e a tela mostra “Essa é a última pessoa com acesso a Configurações.” no toaster padrão.

## Tarefas

- [x] Documentar tabelas, consultas, proteção e fase de ativação no readme de `users`.
- [x] Criar catálogo, atribuições, consultas da sessão, proteção transacional e auditoria nos espelhos.
- [x] Sincronizar `settings.manage` na inicialização do worker e transportar as permissões pelo perfil do Electron.
- [x] Mostrar a recusa específica nas operações de Usuários e Papéis.
- [x] Verificar instalação limpa, concessão, revogação, transferência, perfil sem login, sessões distintas, auditoria e duas gravações concorrentes.
- [x] Aplicar o SQL aditivo no Supabase e conferir o contrato, o acesso anterior e os containers em execução.

## Verificação

- O SQL foi ensaiado com rollback e aplicado em transação no Supabase PostgreSQL 17.12. Os quatro triggers de proteção estão instalados. As policies anteriores e o acesso dos logins ativos foram conferidos.
- O worker publicou `settings.manage` pela conexão `edict_backend`. As atribuições começam vazias, com a proteção pronta para a primeira atribuição válida. A API e os demais containers seguiram em execução.
- O verificador `node edict-desktop-app/tests/database/check-permissions.mjs` usa duas conexões reais para testar a disputa em `READ COMMITTED` e `REPEATABLE READ`. Os testes do Electron conferem a lista no perfil e a mensagem exibida ao recusar a inativação.
