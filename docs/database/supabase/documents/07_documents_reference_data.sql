-- Sem dados de referência neste schema, além do catálogo de tipos abaixo.

-- ===== Catalogo de tipos de documento (aplicado em 23/12/2026; tipos aprovados pelo usuario em 28/12/2026) =====
-- Pastas: Pessoais (personal), Escritorio (office) e Processo (process: o codigo identifica o processo ou pergunta em qual guardar).
-- Nenhum tipo retem por falta do verso. Sinonimos ajudam o agrupamento a reconhecer variacoes do nome; frases de titulo, a triagem.
-- Depende de 01 a 06 deste schema e da sessao de quem cadastra (users.set_record_metadata e audit.log_change).
WITH types(name, description, category) AS (VALUES
  ('RG', 'Registro Geral, a carteira de identidade estadual.', 'personal'),
  ('CIN', 'Carteira de Identidade Nacional, a nova carteira de identidade.', 'personal'),
  ('CPF', 'Comprovante de inscrição no Cadastro de Pessoas Físicas.', 'personal'),
  ('CNH', 'Carteira Nacional de Habilitação.', 'personal'),
  ('Certidão de nascimento', NULL, 'personal'),
  ('Certidão de casamento', NULL, 'personal'),
  ('Comprovante de residência', 'Conta ou correspondência que comprova o endereço.', 'personal'),
  ('Contrato de honorários', NULL, 'office'),
  ('Procuração', NULL, 'office'),
  ('Notificação do indeferimento', 'Comunicação do INSS que indefere o pedido.', 'process'),
  ('Laudo médico', NULL, 'process'),
  ('Extrato bancário', NULL, 'process'),
  ('Contracheque', NULL, 'process')
), saved AS (
  INSERT INTO documents.document_types (name, description) SELECT name, description FROM types RETURNING id, name
)
INSERT INTO documents.document_type_settings (type_id, category)
SELECT saved.id, types.category FROM saved JOIN types USING (name);

INSERT INTO documents.document_type_aliases (type_id, alias)
SELECT t.id, a.alias FROM documents.document_types t JOIN (VALUES
  ('RG', 'Carteira de identidade'),
  ('RG', 'Cédula de identidade'),
  ('RG', 'Registro Geral'),
  ('CIN', 'Carteira de Identidade Nacional'),
  ('CIN', 'Nova carteira de identidade'),
  ('CPF', 'Cadastro de Pessoas Físicas'),
  ('CPF', 'Comprovante de inscrição no CPF'),
  ('CNH', 'Carteira Nacional de Habilitação'),
  ('CNH', 'Carteira de motorista'),
  ('Comprovante de residência', 'Comprovante de endereço'),
  ('Comprovante de residência', 'Conta de energia'),
  ('Comprovante de residência', 'Conta de luz'),
  ('Comprovante de residência', 'Conta de água'),
  ('Contrato de honorários', 'Contrato de honorários advocatícios'),
  ('Procuração', 'Procuração ad judicia'),
  ('Notificação do indeferimento', 'Indeferimento'),
  ('Notificação do indeferimento', 'Carta de indeferimento'),
  ('Laudo médico', 'Laudo'),
  ('Extrato bancário', 'Extrato'),
  ('Contracheque', 'Holerite'),
  ('Contracheque', 'Demonstrativo de pagamento')
) AS a(name, alias) USING (name);

INSERT INTO documents.document_type_markers (type_id, phrase, place)
SELECT t.id, m.phrase, 'title' FROM documents.document_types t JOIN (VALUES
  ('Contrato de honorários', 'Contrato de honorários'),
  ('Procuração', 'Procuração')
) AS m(name, phrase) USING (name);
