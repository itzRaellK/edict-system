-- Edict | schema ai | rls
-- Sem acesso direto a nenhuma tabela: funcionalidades e precos sao escritos so por ai.sync_features e ai.sync_prices
-- (copia do codigo pelo worker), o uso so por ai.record_usage; a leitura e pelas views e pelos totais.
ALTER TABLE ai.features ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai.prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai.usage ENABLE ROW LEVEL SECURITY;
