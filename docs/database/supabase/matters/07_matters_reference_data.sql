-- Edict | schema matters | reference_data
-- Areas e tipos de acao aprovados pelo usuario em 05/12/2026.

INSERT INTO matters.practice_areas (name, sort_order) VALUES
 ('Previdenciário', 1),
 ('Trabalhista', 2),
 ('Consumidor', 3);

-- Tipos de acao com nomes oficiais, lista sugerida e aprovada pelo usuario em 05/12/2026.
INSERT INTO matters.matter_types (practice_area_id, name, sort_order)
SELECT a.id, t.name, t.sort_order
FROM (VALUES
 ('Previdenciário', 'Auxílio por incapacidade temporária', 1),
 ('Previdenciário', 'Aposentadoria por incapacidade permanente', 2),
 ('Previdenciário', 'Benefício de Prestação Continuada (BPC/LOAS)', 3),
 ('Previdenciário', 'Aposentadoria por idade', 4),
 ('Previdenciário', 'Aposentadoria por tempo de contribuição', 5),
 ('Previdenciário', 'Aposentadoria especial', 6),
 ('Previdenciário', 'Pensão por morte', 7),
 ('Previdenciário', 'Salário-maternidade', 8),
 ('Previdenciário', 'Auxílio-acidente', 9),
 ('Previdenciário', 'Auxílio-reclusão', 10),
 ('Trabalhista', 'Reclamação trabalhista', 1),
 ('Consumidor', 'Ação declaratória de inexistência de débito', 1),
 ('Consumidor', 'Ação de indenização por danos morais e materiais', 2),
 ('Consumidor', 'Ação revisional de contrato bancário', 3),
 ('Consumidor', 'Ação de repetição de indébito', 4)
) AS t(area, name, sort_order)
JOIN matters.practice_areas a ON a.name = t.area;

-- Fluxo unico de teste (06/12/2026).
INSERT INTO matters.case_situations (name, sort_order, closes_case) VALUES
  ('Em andamento', 1, false), ('Êxito', 2, true), ('Sem êxito', 3, true), ('Inviável', 4, true), ('Arquivado', 5, true);

WITH stages(name, track, sort_order, activities) AS (VALUES
  ('Preparação', 'administrative', 1, ARRAY['Reunir documentação','Conferir documentação']),
  ('Requerimento administrativo', 'administrative', 2, ARRAY['Protocolar requerimento','Acompanhar exigências']),
  ('Decisão administrativa', 'administrative', 3, ARRAY['Aguardar decisão','Avisar cliente da decisão']),
  ('Preparação judicial', 'judicial', 4, ARRAY['Reunir documentação complementar','Elaborar petição inicial']),
  ('Ajuizamento', 'judicial', 5, ARRAY['Distribuir ação']),
  ('Instrução', 'judicial', 6, ARRAY['Acompanhar perícias e audiências']),
  ('Sentença', 'judicial', 7, ARRAY['Aguardar sentença','Avisar cliente da sentença']),
  ('Recurso', 'judicial', 8, ARRAY['Avaliar recurso','Acompanhar recurso'])
), inserted AS (
  INSERT INTO matters.case_stages (name, track, sort_order) SELECT name, track, sort_order FROM stages RETURNING id, name
)
INSERT INTO matters.case_activities (stage_id, name, sort_order)
SELECT i.id, a.name, a.position FROM inserted i JOIN stages s ON s.name=i.name
CROSS JOIN LATERAL unnest(s.activities) WITH ORDINALITY AS a(name, position);
