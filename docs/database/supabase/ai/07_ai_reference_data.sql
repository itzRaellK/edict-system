-- Edict | schema ai | reference data
-- As funcionalidades vem do codigo (ai.sync_features, ao iniciar o worker).
-- Precos oficiais por milhao de tokens, em USD, conferidos em 22/12/2026 e cadastrados com autorizacao do usuario:
-- OpenAI pela pagina de precos (developers.openai.com/api/docs/pricing, contexto curto ate 272 mil tokens) e Anthropic pela
-- tabela de precos da API. Claude Haiku 5.5 vale ate 100 mil tokens de entrada; acima disso a Anthropic cobra 5 vezes
-- (US$ 0,50 / 2,50), faixa que ai.prices ainda nao distingue. Novos precos entram como novas linhas, com nova vigencia.
INSERT INTO ai.prices (provider, model, input_price, cached_input_price, output_price, currency, valid_from) VALUES
  ('openai', 'gpt-5.6-luna', 0.20, 0.02, 1.20, 'USD', '2026-12-01T00:00:00-03:00'),
  ('openai', 'gpt-5.6-sol', 5.00, 0.50, 30.00, 'USD', '2026-12-01T00:00:00-03:00'),
  ('openai', 'gpt-5.6-terra', 2.00, 0.20, 12.00, 'USD', '2026-12-01T00:00:00-03:00'),
  ('openai', 'text-embedding-3-small', 0.02, NULL, 0, 'USD', '2026-12-01T00:00:00-03:00'),
  ('anthropic', 'claude-haiku-5-5', 0.10, 0.01, 0.50, 'USD', '2026-12-01T00:00:00-03:00'),
  ('anthropic', 'claude-sonnet-5-5', 2.00, 0.10, 10.00, 'USD', '2026-12-01T00:00:00-03:00'),
  ('anthropic', 'claude-opus-5-5', 4.00, 0.20, 20.00, 'USD', '2026-12-01T00:00:00-03:00');
