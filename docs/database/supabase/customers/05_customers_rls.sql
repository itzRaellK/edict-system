-- Edict | schema customers | rls
-- Sem politicas permissivas: leituras pelas views protegidas e escritas pelas funcoes.
ALTER TABLE customers.lead_situations ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers.guides ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers.origins ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers.clients ENABLE ROW LEVEL SECURITY;
