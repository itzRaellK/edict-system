-- Edict | schema pleadings | views
CREATE VIEW pleadings.pleading_types_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT t.id,t.name,t.status,t.updated_at,
       EXISTS(SELECT 1 FROM pleadings.pleading_bases b WHERE b.pleading_type_id=t.id AND b.status='active') AS has_base
FROM pleadings.pleading_types t WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW pleadings.signatures_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT s.id,s.pleading_type_id,s.line,s.position,s.user_id,coalesce(u.name,s.name) AS name,
       CASE WHEN u.id IS NULL THEN s.oab ELSE u.oab END AS oab,s.user_id IS NULL AND s.name IS NULL AS is_responsible,s.status,s.updated_at
FROM pleadings.signatures s LEFT JOIN users.users u ON u.id=s.user_id WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW pleadings.prompts_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT p.id,p.pleading_type_id,t.name AS pleading_type,p.practice_area_id,a.name AS practice_area,p.matter_type_id,m.name AS matter_type,
       p.agent,p.skill_id,k.name,k.status='active' AND k.published_at IS NOT NULL AS available,p.status,p.updated_at
FROM pleadings.prompts p JOIN pleadings.pleading_types t ON t.id=p.pleading_type_id JOIN sophia.skills k ON k.id=p.skill_id
LEFT JOIN matters.practice_areas a ON a.id=p.practice_area_id LEFT JOIN matters.matter_types m ON m.id=p.matter_type_id
WHERE (SELECT allowed FROM users.session_access);

-- Situacao calculada: nenhuma coluna guarda o que as geracoes e os rascunhos ja dizem.
CREATE VIEW pleadings.pleadings_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT p.id,p.case_id,c.client_id,cl.name AS client_name,c.matter_type_id,m.name AS matter_type,c.protocol_number,c.lawsuit_number,
       p.pleading_type_id,t.name AS pleading_type,p.theme_id,k.name AS theme,p.responsible_user_id,u.name AS responsible,p.instructions,
       CASE WHEN p.concluded_at IS NOT NULL THEN 'concluded' WHEN g.state IN ('queued','running') THEN 'generating'
            WHEN d.id IS NOT NULL THEN 'reviewing' WHEN g.state='failed' THEN 'failed' ELSE 'new' END AS situation,
       g.error_code,d.id AS draft_id,d.number AS draft_number,p.concluded_at,p.document_id,
       (SELECT count(*)::int FROM pleadings.pending_items i WHERE i.pleading_id=p.id AND i.status='active' AND i.resolved_at IS NULL) AS pending_count,
       p.status,p.updated_at
FROM pleadings.pleadings p JOIN matters.cases c ON c.id=p.case_id JOIN customers.clients cl ON cl.id=c.client_id
JOIN matters.matter_types m ON m.id=c.matter_type_id JOIN pleadings.pleading_types t ON t.id=p.pleading_type_id
LEFT JOIN pleadings.prompts r ON r.id=p.theme_id LEFT JOIN sophia.skills k ON k.id=r.skill_id LEFT JOIN users.users u ON u.id=p.responsible_user_id
LEFT JOIN LATERAL (SELECT state,error_code FROM pleadings.generations WHERE pleading_id=p.id ORDER BY created_at DESC,id DESC LIMIT 1) g ON true
LEFT JOIN LATERAL (SELECT id,number FROM pleadings.drafts WHERE pleading_id=p.id AND status='active' ORDER BY number DESC LIMIT 1) d ON true
WHERE (SELECT allowed FROM users.session_access);

CREATE VIEW pleadings.pending_items_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT i.id,i.pleading_id,i.origin,i.description,i.resolved_at,u.name AS resolved_by,i.created_at
FROM pleadings.pending_items i LEFT JOIN users.users u ON u.id=i.resolved_by
WHERE i.status='active' AND (SELECT allowed FROM users.session_access);

-- Nomes que assinam cada peca, na ordem. O responsavel nao se repete quando ja assina em outro lugar.
CREATE VIEW pleadings.pleading_signatures WITH (security_invoker=false,security_barrier=true) AS
WITH places AS (
  SELECT p.id AS pleading_id,s.line,s.position,s.user_id IS NULL AND s.name IS NULL AS is_responsible,
         CASE WHEN s.name IS NULL THEN u.name ELSE s.name END AS name,CASE WHEN s.name IS NULL THEN u.oab ELSE s.oab END AS oab
  FROM pleadings.pleadings p JOIN pleadings.signatures s ON s.pleading_type_id=p.pleading_type_id AND s.status='active'
  LEFT JOIN users.users u ON u.id=CASE WHEN s.name IS NULL THEN coalesce(s.user_id,p.responsible_user_id) END
)
SELECT a.pleading_id,a.line,a.position,a.name,a.oab,a.is_responsible FROM places a
WHERE (SELECT allowed FROM users.session_access) AND NOT (a.is_responsible AND EXISTS(
  SELECT 1 FROM places b WHERE b.pleading_id=a.pleading_id AND NOT b.is_responsible AND (b.oab=a.oab OR lower(btrim(b.name))=lower(btrim(a.name)))));
