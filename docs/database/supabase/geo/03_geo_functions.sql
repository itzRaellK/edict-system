-- Edict | schema geo | functions
-- Criacao da base oficial de UFs e cidades, conforme revisao de 30/11/2026.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:39:59.356318Z.
-- Escopo: geo e a FK de users.users.city_id; sem dados pessoais.
-- Dependencias: users e seus triggers reutilizaveis. Ordem: readme.md.

-- Nenhuma funcao adicional necessaria nesta etapa.
-- Os triggers reutilizam users.set_record_metadata(). Nao ha exclusao fisica: nenhuma funcao de exclusao nem DELETE direto.
-- A consulta de CEP e a sincronizacao periodica nao estao implementadas por estes SQLs.
