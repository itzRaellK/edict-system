-- Edict | schema context | reference_data
-- Tipos de movimentacao iniciais (08/12/2026). Analise e reanalise serao funcionalidades proprias, nao tipos.

INSERT INTO context.interaction_kinds (name, sort_order) VALUES
 ('Atendimento presencial', 1),
 ('Visita externa', 2),
 ('Ligação', 3),
 ('Retorno', 4);
