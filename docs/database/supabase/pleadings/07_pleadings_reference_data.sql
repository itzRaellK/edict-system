-- Edict | schema pleadings | reference data
-- Assinaturas de exemplo: dois socios na primeira linha e o responsavel abaixo. Troque pelos nomes e OABs do escritorio ao recriar.
-- Todos os tipos comecam com as mesmas assinaturas; o DOCX base e enviado por tipo.
WITH initial AS (INSERT INTO pleadings.pleading_types (name) VALUES ('Petição inicial'), ('Impugnação'), ('Embargos'), ('Recurso') RETURNING id)
INSERT INTO pleadings.signatures (pleading_type_id, line, position, name, oab)
SELECT initial.id, s.line, s.position, s.name, s.oab FROM initial CROSS JOIN (VALUES
  (1::smallint, 1::smallint, 'Advogado Sócio Um', 'UF000001'),
  (1::smallint, 2::smallint, 'Advogado Sócio Dois', 'UF000002'),
  (2::smallint, 1::smallint, NULL, NULL)
) AS s(line, position, name, oab);
