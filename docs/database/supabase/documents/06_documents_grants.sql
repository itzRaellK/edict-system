REVOKE ALL ON SCHEMA documents FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA documents FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA documents FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA documents,extensions TO edict_backend;
GRANT SELECT ON ALL TABLES IN SCHEMA documents TO edict_backend;
GRANT EXECUTE ON FUNCTION documents.save_upload(uuid,uuid,uuid,text,text,bigint,text,text,text),
  documents.claim_processing(uuid,uuid,uuid,uuid),documents.finish_processing(uuid,uuid,uuid,uuid,jsonb,jsonb) TO edict_backend;

GRANT EXECUTE ON FUNCTION documents.save_chat_upload(uuid,uuid,uuid,uuid,text,text,bigint,text,text,text) TO edict_backend;

REVOKE ALL ON FUNCTION documents.archive_chat_document(uuid,uuid,uuid,uuid,uuid,text,text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION documents.archive_chat_document(uuid,uuid,uuid,uuid,uuid,text,text,text,jsonb) TO edict_backend;

REVOKE ALL ON FUNCTION documents.claim_knowledge_cleanup(integer),documents.finish_knowledge_cleanup(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION documents.claim_knowledge_cleanup(integer),documents.finish_knowledge_cleanup(uuid) TO edict_backend;
