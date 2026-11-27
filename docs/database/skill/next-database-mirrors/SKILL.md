---
name: next-database-mirrors
description: Alterar ou inspecionar os bancos do projeto Next e manter espelhos estruturais de SQLite e Supabase em docs/database, sem guardar arquivos de migration nem dados dos usuários.
---

# Bancos do Next e espelhos estruturais

Use no projeto Next, identificado pelas pastas `next-desktop-app` e `docs/database`. Leia a documentação e os espelhos existentes antes de propor DDL. Esta skill não autoriza alterações além da tarefa pedida pelo usuário.

## Regra do projeto

- SQLite local e Supabase central têm responsabilidades distintas. “Espelhos” são dumps atualizados da estrutura de cada banco, não replicação dos registros entre eles.
- Organize os espelhos por banco e schema: `docs/database/sqlite/main/` e `docs/database/supabase/public/` no escopo inicial. Dentro de cada pasta de schema, siga exatamente `01_<schema>_tables.sql`, `02_<schema>_views.sql`, `03_<schema>_functions.sql`, `04_<schema>_triggers.sql`, `05_<schema>_rls.sql`, `06_<schema>_grants.sql` e `07_<schema>_reference_data.sql`. Índices, constraints, sequências e tipos ficam junto às definições de tabelas. Não volte a um dump monolítico nem use arquivos incrementais.
- Registre procedência, data e escopo nos comentários de cabeçalho dos próprios SQLs; mantenha a pasta do schema com os sete arquivos, sem manifestos JSON. Nunca exporte registros de usuários, autenticação, conversas, documentos ou segredos. O arquivo `reference_data` permanece sem registros enquanto o escopo for somente estrutura; incluir dados cadastrais de referência exige definição explícita e não autoriza copiar dados pessoais.
- Não mantenha migrations, diretórios de migrations, diffs incrementais de DDL, rollback SQL ou histórico de scripts aplicados no repositório. A referência permanente é o estado atual observado no banco.
- Execute SQL de alteração em memória ou, se a ferramenta exigir arquivo, em arquivo temporário fora da árvore do projeto. Remova esse arquivo em `finally`, inclusive em caso de erro. Nunca apague arquivos que não foram criados para essa operação.
- O dump completo de estrutura é um snapshot, não uma migration; não o substitua por um script incremental nem o reaplique em um banco existente para atualizar sua estrutura.

## Executar uma alteração autorizada

1. Confirme pelo acesso real qual banco, ambiente e schema serão afetados. Reaproveite a autorização da tarefa. A escolha de uma tabela ou de um ambiente diferente não é implícita.
2. Observe o estado atual. Delimite a alteração; preserve os registros existentes e prepare recuperação proporcional ao efeito da mudança. Backups com dados, quando necessários, ficam fora de `docs/database` e do versionamento.
3. Aplique o SQL por transação quando a operação permitir. Não crie infraestrutura de migrations nem use ferramentas que deixem arquivos incrementais ou um histórico remoto de migrations para contornar essa regra.
4. Confira o resultado no banco, incluindo chaves, índices, triggers, funções, políticas RLS e grants pertinentes. As permissões do usuário devem ser verificadas no serviço; um agente ou um setor cadastral não as amplia.
5. Exporte novamente a estrutura real do banco alterado. Em `next-desktop-app`, use `npm run db:snapshot -- sqlite <arquivo-existente>` ou `npm run db:snapshot -- supabase`. Os comandos são somente de leitura do banco. Confira seu escopo: o exportador Supabase inicial cobre `public`, não os schemas gerenciados `auth`, `storage` e `vault`.
6. Verifique o dump e atualize a documentação correspondente. Se precisar ampliar o escopo de schemas, registre o novo escopo e cubra todos os objetos autorizados; não apresente um dump parcial como espelho integral do projeto.

## Falhas e limites

- Se a aplicação falhar e a transação for revertida, não publique o SQL pretendido como se fosse o estado real. Se a ferramenta tiver cometido efeitos parciais, observe o banco antes de decidir o próximo passo.
- Após timeout ou resposta ambígua, não repita DDL sem conferir o que foi aplicado.
- Se o banco foi alterado mas a exportação falhou, informe separadamente “banco alterado” e “espelho desatualizado”. Preserve o último dump válido e conclua a atualização antes de declarar a tarefa pronta.
- Não invente um snapshot quando faltar acesso. Registre a limitação e o escopo efetivamente observado.
- Os dumps não são backup de dados, prova de sincronização em tempo real nem política de atualização de todas as instalações desktop. A atualização de bancos SQLite já distribuídos exige desenho próprio, respeitando a proibição de guardar migrations.
- Credenciais permanecem no ambiente/armazenamento autorizado. Não copie URI com senha, chaves privadas, tokens ou dados do Vault para comandos exibidos, dumps ou logs.
