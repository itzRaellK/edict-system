-- O acervo não é exposto aos clientes pela Data API.
ALTER TABLE documents.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents.versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents.message_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY backend_read ON documents.documents FOR SELECT TO next_backend USING(true);
CREATE POLICY backend_read ON documents.versions FOR SELECT TO next_backend USING(true);
CREATE POLICY backend_read ON documents.sections FOR SELECT TO next_backend USING(true);
CREATE POLICY backend_read ON documents.message_documents FOR SELECT TO next_backend USING(true);
