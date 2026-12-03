-- Next | schema users | reference_data
-- Permissao de gerenciamento aprovada; sem dados pessoais.
INSERT INTO users.permissions(code,resource,action,name,description)
VALUES ('settings.manage','settings','manage','Gerenciar configurações','Acessar e gerenciar os cadastros de Configurações.');

-- Capacidades existentes da Nav e treinamento de conhecimento compartilhado.
INSERT INTO users.permissions(code,resource,action,name,description) VALUES
 ('nav.run','nav','run','Conversar com a Nav','Acessar a Nav e suas ferramentas autorizadas.'),
 ('nav.train','nav','train','Treinar a Nav','Publicar e gerenciar memórias do escritório e revisar sugestões compartilhadas.');
