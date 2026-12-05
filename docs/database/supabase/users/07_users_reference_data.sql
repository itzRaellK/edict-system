-- Edict | schema users | reference_data
-- Permissao de gerenciamento aprovada; sem dados pessoais.
INSERT INTO users.permissions(code,resource,action,name,description)
VALUES ('settings.manage','settings','manage','Gerenciar configurações','Acessar e gerenciar os cadastros de Configurações.');

-- Capacidades existentes da Sophia e treinamento de conhecimento compartilhado.
INSERT INTO users.permissions(code,resource,action,name,description) VALUES
 ('sophia.run','sophia','run','Conversar com a Sophia','Acessar a Sophia e suas ferramentas autorizadas.'),
 ('sophia.train','sophia','train','Treinar a Sophia','Publicar e gerenciar memórias do escritório e revisar sugestões compartilhadas.');

-- Comercial (05/12/2026): acesso por pagina permite ver e cadastrar leads; gerenciar permite editar e inativar.
INSERT INTO users.permissions(code,resource,action,name,description) VALUES
 ('commercial_external.access','commercial_external','access','Acessar Comercial externo','Ver e cadastrar leads do Comercial externo.'),
 ('commercial_online.access','commercial_online','access','Acessar Comercial online','Ver e cadastrar leads do Comercial online.'),
 ('leads.manage','leads','manage','Gerenciar leads','Editar, alterar o status e inativar leads das páginas do Comercial acessíveis, e gerenciar guias e status de leads.');
