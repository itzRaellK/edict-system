-- Edict | schema users | reference_data
-- Permissao de gerenciamento aprovada; sem dados pessoais.
INSERT INTO users.permissions(code,resource,action,name,description)
VALUES ('settings.manage','settings','manage','Gerenciar configurações','Acessar e gerenciar os cadastros de Configurações.');

-- Capacidades existentes da Sophia e treinamento de conhecimento compartilhado.
INSERT INTO users.permissions(code,resource,action,name,description) VALUES
 ('sophia.run','sophia','run','Conversar com a Sophia','Acessar a Sophia e suas ferramentas autorizadas.'),
 ('sophia.train','sophia','train','Treinar a Sophia','Publicar e gerenciar memórias do escritório e revisar sugestões compartilhadas.');
