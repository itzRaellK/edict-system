-- Edict | schema pleadings | reference data
-- Assinaturas como nos modelos do escritorio: os dois socios na primeira linha e o responsavel abaixo.
WITH initial AS (INSERT INTO pleadings.pleading_types (name) VALUES ('Petição inicial') RETURNING id)
INSERT INTO pleadings.signatures (pleading_type_id, line, position, name, oab)
SELECT initial.id, s.line, s.position, s.name, s.oab FROM initial CROSS JOIN (VALUES
  (1::smallint, 1::smallint, 'Rafael Moraes Pereira', 'MG142862'),
  (1::smallint, 2::smallint, 'Philipe Silva Reis Pereira', 'MG167582'),
  (2::smallint, 1::smallint, NULL, NULL)
) AS s(line, position, name, oab);
