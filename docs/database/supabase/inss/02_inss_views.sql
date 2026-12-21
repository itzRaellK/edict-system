-- Edict | schema inss | views
-- Agencias com a cidade e, em serves, as cidades que atendem.
CREATE VIEW inss.agencies_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT a.id,a.city_id,c.name AS city,s.abbreviation AS state,a.address,a.neighborhood,a.postal_code,a.source_url,a.verified_on,
  ARRAY(SELECT l.city_id FROM inss.agency_cities l WHERE l.agency_id=a.id AND l.status='active') AS serves
FROM inss.agencies a JOIN geo.cities c ON c.id=a.city_id JOIN geo.states s ON s.id=c.state_id
WHERE a.status='active' AND (SELECT allowed FROM users.session_access);
