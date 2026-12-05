-- Edict | schema matters | rls
-- Sem politicas permissivas: leituras pelas views protegidas e escritas pelas funcoes.
ALTER TABLE matters.practice_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.matter_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.cases ENABLE ROW LEVEL SECURITY;
