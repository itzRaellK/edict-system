# Permissões e papéis (plano, 30/12/2026)

Proposta em revisão. Nada deste documento está implementado; o estado vigente continua sendo o da seção [Hoje](#hoje). As decisões em aberto estão na seção [Decisões](#decisões).

## Hoje

Decisão do usuário em 05/12/2026, para a fase de desenvolvimento:

- Não há permissão nem trava por papel. Todo usuário ativo logado vê e usa todas as páginas, inclusive registros inativos, filtro Status, edição, inativação e hard delete.
- A única checagem é a sessão: `users.session_access` e `users.current_actor_id()`. As policies de todos os schemas conferem só `current_actor_id() IS NOT NULL`.
- `users.roles` tem só nome e descrição. `admin` é apenas um nome.
- Continua a separação por dono do que é pessoal: chats, pastas e memórias pessoais da Sophia.
- Foram removidos `users.permissions`, `users.role_permissions`, `users.is_admin()`, `users.settings_access`, `admin_access` e as permissões `settings.manage`, `sophia.run`, `sophia.train`, `leads.manage` e `commercial_*.access`, além da proteção do papel admin e do último admin.

No código:

| Camada | Onde o papel aparece |
| :--- | :--- |
| Banco | Em nenhuma policy. `get_my_profile()` devolve o papel (id, nome e código). |
| Backend | Em nenhuma checagem. `users.resolve_sophia_actor` resolve a pessoa da sessão. |
| Desktop | Só como texto em Meu perfil e como filtro em Configurações → Usuários. A sidebar mostra todas as páginas. O harness legado (`electron/agent`) ainda tem um conjunto de permissões no contexto, sem uso. |

## O desenho anterior (30/11 a 04/12/2026)

Fica como referência do que já foi pensado:

- Catálogo `users.permissions` (código, recurso e operação) ligado aos papéis por `users.role_permissions`. Sem permissão individual por registro.
- `admin` recebia todas as permissões por regra, inclusive as novas, e era o único com hard delete. O último admin ativo era protegido.
- Ver inativos e reativar exigiam permissão própria.
- O gestor de unidade administraria a própria equipe; o RH cuidaria dos dados pessoais. Líder, gestor e cargo descrevem responsabilidades e não concedem permissão.
- Papéis da aplicação são diferentes dos papéis do Postgres (`anon`, `authenticated`, `service_role`); admin da aplicação não ganha credencial privilegiada do banco.

O `docs/database/supabase/users/readme.md` ainda descreve esse desenho em várias seções, abaixo do aviso de 05/12. Ele deve ser corrigido junto com a decisão deste plano.

## Proposta

Segue o padrão já combinado para a volta das permissões: **uma permissão de acesso por página e uma de gerenciamento**.

### Catálogo

- Gerado pelo código, como as fichas dos agentes: uma lista única no repositório, copiada para o banco pelo worker ao iniciar. Ninguém cria permissão pela tela, porque uma permissão só existe se o código souber conferir.
- Para cada página, `<página>.access` e `<página>.manage`:

| Página | Código |
| :--- | :--- |
| Clientes | `clients` |
| Comercial | `leads` |
| Processos (e tarefas) | `cases` |
| Peças | `pleadings` |
| Conversas | `messaging` |
| Memórias (escritório, treinamentos e instruções) | `knowledge` |
| Auditoria | `audit` |
| Integrações | `integrations` |
| Configurações → Usuários | `users` |
| Configurações → catálogos | `catalogs` |
| Configurações → Secrets | `secrets` |

- Início, Sophia, Meu perfil e as memórias pessoais não têm permissão: são de todo usuário ativo, com a separação por dono que já existe.

### Papéis

- `users.role_permissions` volta, com as colunas universais. Configurações → Papéis volta a ter o bloco de permissões, com `SelectionChip`.
- `admin` tem todas as permissões por regra, identificado pelo código reservado, não pelo nome. Protege-se o último admin ativo.

### Onde a regra vale

1. **Banco (a garantia).** Uma função `users.has_permission(code)` lê o papel da sessão. As policies trocam `current_actor_id() IS NOT NULL` por `has_permission('<página>.access')` na leitura e no que for de acesso, e por `has_permission('<página>.manage')` no que for gerenciamento. As views de leitura fazem a mesma conferência.
2. **Backend.** O Agente de Registros já grava simulando a sessão da pessoa (`request.jwt.claim.sub` e `current_actor_id()`), então herda as policies sem mudança. As leituras por funções `SECURITY DEFINER` (contexto do cliente, busca em documentos, contagens, pesquisa organizacional e auditoria) não herdam e precisam conferir a permissão por dentro. Sem isso, a Sophia mostraria a alguém sem acesso o que a página esconde.
3. **Desktop (conveniência).** `get_my_profile()` passa a devolver as permissões; a sidebar, as rotas e as ações de cada tabela escondem o que a pessoa não pode usar. A tela não é a garantia.
4. **Auditoria.** Mudanças em papéis e em `role_permissions` geram evento pelo trigger comum.

### Ordem sugerida

1. Fechar as [decisões](#decisões) e corrigir o readme de `users`.
2. Documentar as tabelas e colunas em Markdown antes do SQL, como manda a skill de bancos.
3. Catálogo no código, tabelas, `has_permission` e `get_my_profile`. Um papel com todas as permissões é dado a todos os usuários atuais, para nada mudar no dia da troca.
4. Policies e views, schema a schema, com testes de acesso negado.
5. Conferência nas funções do backend usadas pela Sophia, com casos nos evals.
6. Desktop: sidebar, rotas, ações e o bloco de permissões em Papéis.
7. Atualizar o AGENTS.md, o README (que hoje diz não haver permissões por papel) e o histórico.

## Decisões

1. **O que `access` permite:** só ler, ou ler, criar e editar?
2. **O que entra em `manage`:** inativar, reativar, ver inativos e hard delete, ou só o hard delete?
3. **Escopo por unidade** (o gestor vê só a própria unidade, por exemplo): entra agora ou depois?
4. **Dados de RH** (salário, conta bancária, Pix): permissão própria, separada de `users`?
5. **A Sophia sem permissão:** recusa dizendo que a pessoa não tem acesso, ou age como se o dado não existisse?
6. **Granularidade:** Comercial externo e online, e as abas de Configurações, ficam juntos ou separados?
