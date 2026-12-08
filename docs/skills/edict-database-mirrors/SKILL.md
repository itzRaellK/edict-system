---
name: edict-database-mirrors
description: Planejar ou inspecionar os bancos do Edict e manter SQLs de criação legíveis por schema em docs/database, sem migrations permanentes nem dados pessoais.
---

# Bancos do Edict e SQLs por schema

Use no projeto identificado por `edict-desktop-app` e `docs/database`. Leia a documentação do domínio antes de propor DDL. Esta skill não autoriza alterações além da tarefa pedida.

## Contrato atual

Em 30/11/2026, o usuário corrigiu a interpretação anterior: os SQLs permanentes devem ser scripts objetivos de criação da estrutura, organizados por categoria, e não saídas brutas de dump. SQLite e Supabase têm responsabilidades distintas; não são réplicas de registros.

- Organize por banco e schema: `docs/database/sqlite/main/` e `docs/database/supabase/<schema>/`.
- Regra universal confirmada para tabelas de negócio, em qualquer banco e schema, inclusive associações e históricos: `status` (`active`/`inactive`), `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at`, `inactivated_by`. Inativação preenche sua data/autoria e atualiza a última alteração; reativação limpa a inativação, preservando os eventos no audit. O usuário definiu `audit` como exceção: eventos automáticos imutáveis, sem CRUD manual, soft delete ou hard delete, inclusive para admin. Não copiar o bloco de edição/inativação para audit ou inventar outras exceções. Cada hard delete confirmado na origem deve gerar evento no audit. Consulte [exclusão e auditoria](../../plans/exclusao-e-log-de-movimentacoes.md) e [as regras de audit](../../database/supabase/audit/readme.md).
- Para schemas com SQL validado, mantenha as sete categorias: `01_<schema>_tables.sql`, `02_<schema>_views.sql`, `03_<schema>_functions.sql`, `04_<schema>_triggers.sql`, `05_<schema>_rls.sql`, `06_<schema>_grants.sql` e `07_<schema>_reference_data.sql`.
- Índices, constraints, sequências e tipos acompanham tabelas; funções/RPCs ficam em functions. Categoria sem objetos contém apenas comentário objetivo.
- Durante descoberta, pode existir somente o Markdown descritivo do schema. Não gerar SQL ou sete arquivos vazios antes da revisão solicitada.
- Declare no documento se a estrutura é proposta, aprovada ou conferida no banco. Nunca apresente intenção como estado observado.
- Ao gerar os scripts, use DDL legível e nomes qualificados, sem ruído de `pg_dump`, configurações de sessão copiadas, proprietários ou privilégios amplos herdados do ambiente.
- Documente pré-requisitos e ordem real das dependências entre categorias e schemas. A numeração por categoria não garante, por si, instalação completa em sequência numérica.
- Scripts de criação têm como alvo base vazia com os pré-requisitos declarados. Não são migrations, atualizador de banco existente ou promessa de idempotência; não usar DROP/cascatas para torná-los reaplicáveis.
- Não versionar migrations, diffs incrementais, rollback SQL, históricos de aplicação, dados de usuários, contas Auth, documentos ou segredos. Reference data recebe somente cadastros explicitamente aprovados.
- Dumps antigos podem permanecer como retrato identificado do legado até revisão autorizada. Exportação técnica pode ajudar a comparar o banco, mas não define o formato final dos SQLs.

## Planejar sem executar

Registre requisitos, colunas, vínculos e dúvidas no Markdown do schema. Separe decisões confirmadas de recomendações. Para `users`, leia [a proposta](../../database/supabase/users/readme.md); para exclusão e audit, leia [o padrão](../../plans/exclusao-e-log-de-movimentacoes.md). Não acessar banco real nem alterar aplicação quando o escopo for apenas documental.

## Alterar um banco quando autorizado

1. Identifique pelo acesso real banco, ambiente e schemas autorizados. Preserve os registros fora do escopo da alteração. Em recriações do zero, respeite o descarte autorizado e não crie ou retenha cópias dos registros anteriores sem pedido explícito do usuário; ele recusou essa preservação na reconstrução de `users`.
2. Observe o estado atual e compare com o desenho validado. Schemas gerenciados `auth`, `storage` e `vault` não entram implicitamente no escopo.
3. Use a conexão administrativa do `.env.local` da raiz para DDL; a de `edict-backend/.env.local` é o papel restrito `edict_backend` e recebe `permission denied`/`must be owner` em DDL. Aplique somente a mudança autorizada, em transação quando possível. SQL transitório pode ser executado em memória ou arquivo temporário fora da árvore, removido em `finally`. Não criar migrations permanentes.
4. Confira objetos, índices, constraints, triggers, funções/RPCs, RLS e grants. Autorização é validada no serviço/banco; setor, liderança e instrução ao modelo não concedem acesso.
5. Atualize os SQLs legíveis de criação e a documentação para refletir a estrutura conferida, sem substituir esse material por dump bruto.
6. Após erro, timeout ou resposta ambígua, observe o que foi aplicado antes de repetir. Informe separadamente eventual banco alterado e documentação ainda desatualizada.

## Limites do fluxo existente

O comando `npm run db:snapshot` é um exportador legado. A versão Supabase cobre somente `public` e escreve nas pastas atuais; não executá-lo por rotina sobre SQLs revisados, pois pode sobrescrevê-los com formato de dump. Sua adaptação é trabalho separado.

O build desktop usa os SQLs de SQLite `main` para inicializar bancos novos. Não reescrever esse legado sem verificar seus consumidores. Atualização de instalações existentes exige desenho próprio e não é resolvida pela reaplicação dos scripts.

Credenciais ficam no ambiente autorizado; não copiar URI com senha, tokens, chaves privadas ou conteúdo do Vault para comandos exibidos, SQLs ou logs.
