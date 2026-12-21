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

-- Fases e etapas (decisao do usuario em 21/12/2026).
WITH phases(name, sort_order, closes_case, steps) AS (VALUES
  ('Administrativo', 1, false, ARRAY['Preparação','Requerimento','Decisão']),
  ('Judicial', 2, false, ARRAY['Preparação','Ajuizamento','Instrução','Sentença','Recurso']),
  ('Encerramento', 3, true, ARRAY['Pagamento','Sem êxito','Inviável','Arquivado'])
), inserted AS (
  INSERT INTO matters.case_phases (name, sort_order, closes_case) SELECT name, sort_order, closes_case FROM phases RETURNING id, name
)
INSERT INTO matters.case_steps (phase_id, name, sort_order)
SELECT i.id, e.name, e.position FROM inserted i JOIN phases p ON p.name=i.name
CROSS JOIN LATERAL unnest(p.steps) WITH ORDINALITY AS e(name, position);
