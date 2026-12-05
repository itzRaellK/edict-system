# SQLite local

O espelho contém somente a estrutura observada no banco de desenvolvimento, organizada no schema `main`:

```text
main/
├── 01_main_tables.sql
├── 02_main_views.sql
├── 03_main_functions.sql
├── 04_main_triggers.sql
├── 05_main_rls.sql
├── 06_main_grants.sql
└── 07_main_reference_data.sql
```

Os cabeçalhos dos SQLs informam data, origem e escopo da extração. Índices e constraints acompanham as tabelas. SQLite não tem o mecanismo RLS/grants do PostgreSQL; arquivos sem objetos exportáveis indicam isso por comentários. `edict_actor` é uma função registrada pela aplicação na conexão, não um objeto persistido de `sqlite_schema`. `reference_data` não contém registros nesta etapa. Arquivos `.sqlite`, WAL, SHM, backups e conteúdo de contas não ficam nesta pasta.

O desktop utiliza um arquivo por conta autenticada, dentro do diretório de dados do aplicativo. O caminho é derivado de um hash do identificador da conta, e o processo principal determina a conta a partir da sessão; a interface não escolhe o arquivo nem o usuário. Operações SQLite são executadas em worker para preservar a resposta da janela.

O primeiro recorte é um rascunho de trabalho do agente. Ele permanece local e não é enviado a modelos ou ao Supabase. O modelo central de conversas, sincronização de conteúdo e retenção será definido separadamente.

`agent_drafts` guarda o rascunho atual; triggers de inclusão, alteração e exclusão registram uma linha em `movement_log`, com autoria e conteúdo em texto, sem FK ou JSON. A tabela de log não audita a si mesma. A gravação é manual, evitando um registro por tecla. O isolamento por conta acontece na aplicação; o arquivo SQLite não tem criptografia própria nesta etapa.

O espelho atual serve de estrutura inicial para bancos novos. Ele não deve ser reaplicado sobre bancos existentes como atualização. A compatibilidade de versões distribuídas ainda precisa de desenho próprio, sem arquivos permanentes de migration.

Consulte a [skill](../../skills/edict-database-mirrors/SKILL.md) antes de alterar a estrutura.
