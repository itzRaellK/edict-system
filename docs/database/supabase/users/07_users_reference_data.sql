-- Next | schema users | reference_data
-- Permissao de gerenciamento aprovada; sem dados pessoais.
INSERT INTO users.permissions(code,resource,action,name,description)
VALUES ('settings.manage','settings','manage','Gerenciar configurações','Acessar e gerenciar os cadastros de Configurações.');
