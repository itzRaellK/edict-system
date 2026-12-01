-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Next | schema audit | rls
-- Base imutavel para movimentacoes de secrets. Ordem e limites: readme.md.

ALTER TABLE audit.events ENABLE ROW LEVEL SECURITY;
-- Sem politicas de acesso direto; eventos sao produzidos pelos triggers autorizados.
