# `public` · Schema padrão e referência legada

O SQL de `public` é uma extração histórica de 27/11/2026. A extração de tabelas não contém tabelas de domínio.

## Caminho na aplicação

- **Banco.** O espelho contém a função técnica `public.rls_auto_enable`. O readme de `users` também registra `public.count_records(text,jsonb)` como dependência legada de projeções antigas em um estado posterior ao snapshot.
- **Aplicação.** As telas e os serviços mapeados usam schemas de domínio. As ocorrências de documentação de `public` refletem períodos diferentes do projeto. O executor atual de contagens da Sophia está em [record statistics](../../../edict-backend/src/record-statistics.ts).

## Banco

[Tabelas e índices](../../database/supabase/public/01_public_tables.sql) · [Views](../../database/supabase/public/02_public_views.sql) · [Funções](../../database/supabase/public/03_public_functions.sql) · [Triggers](../../database/supabase/public/04_public_triggers.sql) · [RLS](../../database/supabase/public/05_public_rls.sql) · [Grants](../../database/supabase/public/06_public_grants.sql) · [Referências](../../database/supabase/public/07_public_reference_data.sql)

**Funções.** `rls_auto_enable`.

## Pontos de revisão

Marcar o estado atual da instância separadamente deste snapshot se houver uma conferência posterior. A divergência de época impede interpretar a extração como inventário remoto atual.
