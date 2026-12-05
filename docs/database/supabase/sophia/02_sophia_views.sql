-- Leituras privadas do backend, com filtro do dono no serviço autenticado.
CREATE VIEW sophia.folders_overview WITH(security_invoker=true) AS
  SELECT id,owner_id,name,updated_at FROM sophia.folders WHERE status='active';
CREATE VIEW sophia.memories_overview WITH(security_invoker=true) AS
  SELECT id,owner_id,content,source_conversation_id,confirmed_at,updated_at,scope FROM sophia.memories WHERE status='active';

CREATE VIEW sophia.trainings_overview WITH(security_invoker=true) AS
 SELECT t.id,t.owner_id,t.title,t.understanding,t.questions,t.updated_at,
 (SELECT count(*) FROM sophia.skills s WHERE s.training_id=t.id AND s.status='active') AS skill_count,
 (SELECT count(*) FROM sophia.skills s WHERE s.training_id=t.id AND s.status='active' AND s.published_at IS NOT NULL) AS published_count,
 t.published_at IS NOT NULL AS published
 FROM sophia.trainings t WHERE t.status='active';

CREATE VIEW sophia.skills_overview WITH(security_invoker=true) AS
 SELECT s.id,s.name,NULL::varchar(120) AS training_title,s.published_at IS NOT NULL AS published,s.updated_at
 FROM sophia.skills s WHERE s.status='active' AND s.training_id IS NULL;
