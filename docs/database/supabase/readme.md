# Supabase central

O exportador inicial observa somente o schema `public`, incluindo tabelas, índices, funções, triggers, políticas RLS e grants. Os schemas gerenciados `auth`, `storage` e `vault` ficam fora desse escopo. O arquivo não contém dados de usuários nem conteúdo do Vault.

O acesso de desenvolvimento usa a conexão PostgreSQL do ambiente e `pg_dump`, sem URI ou senha em argumentos. A aplicação desktop continua usando somente a chave pública e a sessão do colaborador. A conexão privilegiada não é incluída no aplicativo.

O padrão confirmado pelo usuário é uma pasta por schema e arquivos numerados por categoria. O escopo atual fica em:

```text
public/
├── 01_public_tables.sql
├── 02_public_views.sql
├── 03_public_functions.sql
├── 04_public_triggers.sql
├── 05_public_rls.sql
├── 06_public_grants.sql
└── 07_public_reference_data.sql
```

Funções e RPCs ficam em `functions`; tabelas, tipos, sequências, índices e constraints ficam em `tables`. Políticas e habilitação de RLS ficam em `rls`. O arquivo `reference_data` permanece sem registros porque o escopo confirmado contém somente estrutura. Os arquivos são snapshots completos de suas categorias, não migrations.

Os SQLs registram data, origem e escopo nos próprios cabeçalhos e são publicados a partir de uma extração real concluída. Se faltar acesso, a ausência do espelho deve permanecer explícita; não criar um SQL fictício para preencher esta pasta.

Consulte a [skill](../skill/next-database-mirrors/SKILL.md) antes de alterar o banco.
