-- Operacoes aplicadas e conferidas em 2026-12-01T13:20:10.241974Z (Supabase PostgreSQL 17.12).
-- Edict | schema audit | rls
-- Base imutavel para movimentacoes de secrets. Ordem e limites: readme.md.

ALTER TABLE audit.events ENABLE ROW LEVEL SECURITY;
-- Sem politicas de acesso direto; eventos sao produzidos pelos triggers autorizados.

-- Apenas eventos automaticos do executor, nunca CRUD manual de clientes.
-- 11/12/2026: ligar/desligar pods (runpod.pods). As falhas sairam da trilha de auditoria para o schema failures.
CREATE POLICY edict_backend_insert ON audit.events FOR INSERT TO edict_backend
  WITH CHECK (
    (source_schema='backend' AND source_table IN ('sophia_runs','document_uploads'))
    OR (source_schema='runpod' AND source_table='pods' AND event_type IN ('runpod.pod_start','runpod.pod_stop'))
  );

-- Consumo da análise do contexto no atendimento. O backend grava apenas metadados do modelo.
CREATE POLICY edict_backend_messaging_briefing ON audit.events FOR INSERT TO edict_backend
  WITH CHECK (source_schema='backend' AND source_table='messaging_briefings' AND event_type='messaging.briefing_generated');

ALTER TABLE audit.event_snapshots ENABLE ROW LEVEL SECURITY;
-- Sem politicas: gravadas pelo trigger unico, lidas pela view e apagadas so pela limpeza de 90 dias.
