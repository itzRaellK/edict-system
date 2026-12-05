-- Edict | sqlite | schema main | triggers
-- Espelho estrutural observado; não é uma migration.
-- Observado em: 2026-11-27T19:41:07.558Z
-- Escopo: Objetos da aplicação em sqlite_schema; sem registros e sem objetos internos SQLite.

-- trigger: agent_drafts_delete
CREATE TRIGGER agent_drafts_delete AFTER DELETE ON agent_drafts BEGIN
  INSERT INTO movement_log (occurred_at, actor, operation, notes)
  VALUES (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), edict_actor(), 'DELETE', 'Rascunho ' || OLD.id || ': ' || OLD.content);
END;

-- trigger: agent_drafts_insert
CREATE TRIGGER agent_drafts_insert AFTER INSERT ON agent_drafts BEGIN
  INSERT INTO movement_log (occurred_at, actor, operation, notes)
  VALUES (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), edict_actor(), 'INSERT', 'Rascunho ' || NEW.id || ': ' || NEW.content);
END;

-- trigger: agent_drafts_update
CREATE TRIGGER agent_drafts_update AFTER UPDATE ON agent_drafts BEGIN
  INSERT INTO movement_log (occurred_at, actor, operation, notes)
  VALUES (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), edict_actor(), 'UPDATE', 'Rascunho ' || NEW.id || ': de ' || OLD.content || ' para ' || NEW.content);
END;
