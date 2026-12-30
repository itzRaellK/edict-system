-- Edict | schema judiciary | reference_data
-- Tribunais usados pela carga de 21/12/2026. As subsecoes, cidades, especialidades e temas vieram dos cadastros do escritorio e das fontes oficiais (readme.md).
INSERT INTO judiciary.courts (abbreviation, name) VALUES
  ('STF', 'Supremo Tribunal Federal'),
  ('STJ', 'Superior Tribunal de Justiça'),
  ('TNU', 'Turma Nacional de Uniformização dos Juizados Especiais Federais'),
  ('TRF1', 'Tribunal Regional Federal da 1ª Região'),
  ('TRF2', 'Tribunal Regional Federal da 2ª Região'),
  ('TRF6', 'Tribunal Regional Federal da 6ª Região');
