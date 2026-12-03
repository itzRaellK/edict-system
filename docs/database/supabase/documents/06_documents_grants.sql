REVOKE ALL ON SCHEMA documents FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA documents FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA documents FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA documents,extensions TO next_backend;
GRANT SELECT ON ALL TABLES IN SCHEMA documents TO next_backend;
GRANT EXECUTE ON FUNCTION documents.save_upload(uuid,uuid,uuid,uuid,text,text,bigint,text,text,text),
  documents.claim_processing(uuid,uuid,uuid,uuid),documents.finish_processing(uuid,uuid,uuid,uuid,jsonb,jsonb) TO next_backend;

GRANT EXECUTE ON FUNCTION documents.save_chat_upload(uuid,uuid,uuid,uuid,uuid,text,text,bigint,text,text,text) TO next_backend;

REVOKE ALL ON FUNCTION documents.archive_chat_version(uuid,uuid,uuid,uuid,uuid,text,text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION documents.archive_chat_version(uuid,uuid,uuid,uuid,uuid,text,text,text,jsonb) TO next_backend;

REVOKE ALL ON FUNCTION documents.claim_knowledge_cleanup(integer),documents.finish_knowledge_cleanup(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION documents.claim_knowledge_cleanup(integer),documents.finish_knowledge_cleanup(uuid) TO next_backend;
