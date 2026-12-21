-- Edict | schema tasks | reference_data
-- Tipos iniciais (21/12/2026), a revisar pelo escritorio. Requer os tipos de peca de pleadings.
INSERT INTO tasks.task_types (name, sort_order, pleading_type_id, pleading_action)
SELECT t.name, t.sort_order, p.id, t.action FROM (VALUES
  ('Analisar caso', 1, NULL, NULL),
  ('Solicitar documentos', 2, NULL, NULL),
  ('Conferir documentos', 3, NULL, NULL),
  ('Protocolar no INSS', 4, NULL, NULL),
  ('Acompanhar resultado do INSS', 5, NULL, NULL),
  ('Reanalisar caso', 6, NULL, NULL),
  ('Redigir petição inicial', 7, 'Petição inicial', 'creation'),
  ('Corrigir petição inicial', 8, 'Petição inicial', 'correction'),
  ('Distribuir ação', 9, NULL, NULL),
  ('Redigir impugnação', 10, 'Impugnação', 'creation'),
  ('Corrigir impugnação', 11, 'Impugnação', 'correction'),
  ('Acompanhar perícia', 12, NULL, NULL),
  ('Acompanhar audiência', 13, NULL, NULL),
  ('Acompanhar sentença', 14, NULL, NULL),
  ('Redigir embargos', 15, 'Embargos', 'creation'),
  ('Corrigir embargos', 16, 'Embargos', 'correction'),
  ('Redigir recurso', 17, 'Recurso', 'creation'),
  ('Corrigir recurso', 18, 'Recurso', 'correction'),
  ('Outra tarefa', 19, NULL, NULL)
) AS t(name, sort_order, pleading, action)
LEFT JOIN pleadings.pleading_types p ON p.name=t.pleading;
