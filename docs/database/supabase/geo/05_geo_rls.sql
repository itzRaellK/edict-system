-- Edict | schema geo | rls
-- Criacao da base oficial de UFs e cidades, conforme revisao de 30/11/2026.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:39:59.356318Z.
-- Escopo: geo e a FK de users.users.city_id; sem dados pessoais.
-- Dependencias: users e seus triggers reutilizaveis. Ordem: readme.md.

ALTER TABLE geo.states ENABLE ROW LEVEL SECURITY;
ALTER TABLE geo.cities ENABLE ROW LEVEL SECURITY;

CREATE POLICY read_active_states ON geo.states
FOR SELECT TO authenticated
USING (status = 'active');

CREATE POLICY read_active_cities ON geo.cities
FOR SELECT TO authenticated
USING (
  status = 'active'
  AND EXISTS (
    SELECT 1 FROM geo.states
    WHERE states.id = cities.state_id AND states.status = 'active'
  )
);

-- Sem politicas de escrita para clientes. Nao ha ACL individual por registro.
