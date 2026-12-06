-- Edict | schema matters | rls
-- Sem politicas permissivas: leituras pelas views protegidas e escritas pelas funcoes.
ALTER TABLE matters.practice_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.matter_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.case_situations ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.case_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.case_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.case_matter_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters.case_progress ENABLE ROW LEVEL SECURITY;
