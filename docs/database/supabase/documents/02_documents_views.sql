CREATE VIEW documents.document_overview WITH(security_invoker=true) AS
 SELECT id,original_key,original_file_id,mime_type,byte_size,sha256,extracted_key,processing_state,unit_count,processed_units,
  coverage,analysis,processing_request_id,processing_until,error_code,status,created_at,created_by,updated_at,updated_by,
  inactivated_at,inactivated_by,owner_id,area,scope,name,extraction,retention,conversation_id
 FROM documents.documents WHERE status='active';
