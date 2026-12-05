-- Edict | schema geo | triggers
-- Criacao da base oficial de UFs e cidades, conforme revisao de 30/11/2026.
-- Aplicado e conferido no Supabase PostgreSQL 17.12 em 2026-11-30T15:39:59.356318Z.
-- Escopo: geo e a FK de users.users.city_id; sem dados pessoais.
-- Dependencias: users e seus triggers reutilizaveis. Ordem: readme.md.

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON geo.states
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON geo.states
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();

CREATE TRIGGER set_record_metadata
BEFORE INSERT OR UPDATE ON geo.cities
FOR EACH ROW EXECUTE FUNCTION users.set_record_metadata();

CREATE TRIGGER guard_hard_delete
BEFORE DELETE ON geo.cities
FOR EACH ROW EXECUTE FUNCTION users.guard_hard_delete();
