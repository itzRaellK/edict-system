-- Edict | sqlite | schema main | tables
-- Espelho estrutural observado; não é uma migration.
-- Observado em: 2026-11-27T19:41:07.558Z
-- Escopo: Objetos da aplicação em sqlite_schema; sem registros e sem objetos internos SQLite.

-- table: agent_drafts
CREATE TABLE agent_drafts (
  id TEXT PRIMARY KEY CHECK (id = 'current'),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- table: movement_log
CREATE TABLE movement_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL,
  actor TEXT NOT NULL,
  operation TEXT NOT NULL,
  notes TEXT NOT NULL
);
