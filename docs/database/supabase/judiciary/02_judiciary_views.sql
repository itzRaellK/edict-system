-- Edict | schema judiciary | views
-- Juizo federal de cada cidade; sem vinculo, os campos do juizo ficam vazios.
CREATE VIEW judiciary.federal_units WITH (security_invoker=false,security_barrier=true) AS
SELECT c.id AS city_id,c.name AS city,s.abbreviation AS state,u.id AS unit_id,u.name AS unit,k.abbreviation AS court,
  b.id AS seat_id,b.name AS seat,bs.abbreviation AS seat_state,l.source_url,l.verified_on
FROM geo.cities c
JOIN geo.states s ON s.id=c.state_id
LEFT JOIN (judiciary.unit_cities l JOIN judiciary.judicial_units u ON u.id=l.judicial_unit_id AND u.kind='federal_subsection' AND u.status='active'
  JOIN judiciary.courts k ON k.id=u.court_id JOIN geo.cities b ON b.id=u.city_id JOIN geo.states bs ON bs.id=b.state_id)
  ON l.city_id=c.id AND l.status='active'
WHERE c.status='active' AND (SELECT allowed FROM users.session_access);

-- Temas em uso, com ate quatro processos, o paradigma primeiro.
CREATE VIEW judiciary.precedents_overview WITH (security_invoker=false,security_barrier=true) AS
SELECT p.id,k.abbreviation AS court,p.number,a.name AS area,p.subject,p.question,coalesce(p.thesis,p.summary) AS thesis,p.thesis IS NOT NULL AS literal,
  p.situation,p.citable,p.notes,p.source_url,p.judged_on,p.search,
  ARRAY(SELECT c.case_number::text FROM judiciary.precedent_cases c WHERE c.precedent_id=p.id AND c.status='active' ORDER BY c.is_leading DESC,c.case_number LIMIT 4) AS cases
FROM judiciary.precedents p JOIN judiciary.courts k ON k.id=p.court_id JOIN matters.practice_areas a ON a.id=p.practice_area_id
WHERE p.status='active' AND (SELECT allowed FROM users.session_access);
