-- Edict | schema messaging | configuração inicial das abas do piloto
INSERT INTO messaging.inbox_views (name,list_kind,sort_order)
VALUES ('Atendimento','tickets',1),('Financeiro','tickets',2),('RH','tickets',3),('Comercial','commercial',4);

INSERT INTO messaging.queues (name)
VALUES ('Atendimento'),('Financeiro'),('RH'),('Comercial externo'),('Comercial online');

INSERT INTO messaging.ticket_stages (queue_id,name,sort_order,category,is_initial)
SELECT id,'Aberto',1,'open',true FROM messaging.queues;

INSERT INTO messaging.inbox_view_queues (view_id,queue_id)
SELECT v.id,q.id FROM messaging.inbox_views v JOIN messaging.queues q
  ON v.name=q.name OR (v.name='Comercial' AND q.name IN ('Comercial externo','Comercial online'));
