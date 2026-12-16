-- Edict | schema messaging | grants do piloto autenticado pelo backend
REVOKE ALL ON SCHEMA messaging FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA messaging FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA messaging FROM PUBLIC, anon, authenticated, service_role;

GRANT USAGE ON SCHEMA messaging TO edict_backend;
GRANT SELECT ON messaging.inbox_views_overview,messaging.conversations_overview,messaging.conversation_inboxes TO edict_backend;
GRANT SELECT ON messaging.queues,messaging.ticket_stages,messaging.inbox_view_queues,messaging.channels,messaging.tickets,messaging.messages TO edict_backend;
GRANT SELECT (id) ON messaging.channel_contacts TO edict_backend;
GRANT SELECT (id,last_message_at) ON messaging.conversations TO edict_backend;
GRANT INSERT (name,provider,provider_channel_id,default_queue_id) ON messaging.channels TO edict_backend;
GRANT INSERT (display_name) ON messaging.contacts TO edict_backend;
GRANT INSERT (channel_id,contact_id,provider_contact_id) ON messaging.channel_contacts TO edict_backend;
GRANT INSERT (channel_contact_id), UPDATE (last_message_at) ON messaging.conversations TO edict_backend;
GRANT INSERT (conversation_id,queue_id,stage_id) ON messaging.tickets TO edict_backend;
GRANT INSERT (ticket_id,to_stage_id) ON messaging.ticket_progress TO edict_backend;
GRANT INSERT (id,conversation_id,ticket_id,direction,kind,body,provider_message_id,delivery_status) ON messaging.messages TO edict_backend;
GRANT EXECUTE ON FUNCTION messaging.inbox_counts() TO edict_backend;

-- Identificacao do contato pelo telefone e conversa iniciada pelo Edict (funcoes de fluxo); troca do vinculo por escrita direta.
GRANT SELECT (id,lead_id,client_id,user_id,status), UPDATE (lead_id,client_id,user_id) ON messaging.contacts TO edict_backend;
GRANT EXECUTE ON FUNCTION messaging.identify_contact(uuid), messaging.open_conversation(uuid,text,uuid) TO edict_backend;
