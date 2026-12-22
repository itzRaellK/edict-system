-- Edict | schema agents | functions
-- Fichas dos agentes. O codigo e a origem; o worker copia ao iniciar. Regras e ordem: readme.md.

-- Copia as fichas do codigo: grava so o que mudou e inativa o que saiu. Devolve quantas linhas mudaram.
CREATE FUNCTION agents.sync_catalog(p_catalog jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE total integer:=0; changed integer;
BEGIN
  IF jsonb_typeof(p_catalog->'agents') IS DISTINCT FROM 'array' OR jsonb_array_length(p_catalog->'agents')=0
    OR jsonb_typeof(p_catalog->'tools') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('agents.sync_catalog',0));

  -- O que saiu do codigo e inativado antes, para liberar nomes e a coordenadora unica.
  UPDATE agents.agents a SET status='inactive' WHERE a.status='active'
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_catalog->'agents') e WHERE e->>'code'=a.code);
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;
  UPDATE agents.tools t SET status='inactive' WHERE t.status='active'
    AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_catalog->'tools') e WHERE e->>'code'=t.code);
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;

  INSERT INTO agents.tools AS t (code,purpose,effect)
    SELECT e->>'code',e->>'purpose',e->>'effect' FROM jsonb_array_elements(p_catalog->'tools') e
  ON CONFLICT (code) DO UPDATE SET purpose=excluded.purpose,effect=excluded.effect,status='active'
    WHERE (t.purpose,t.effect,t.status) IS DISTINCT FROM (excluded.purpose,excluded.effect,'active');
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;

  INSERT INTO agents.agents AS a (code,name,area,purpose,used_when,limits,delivers,coordinator,called_by,model_tiers,reads_personal_memory,reads_office_memory,reads_trainings,reads_instructions)
    SELECT r.code,r.name,r.area,r.purpose,r.used_when,r.limits,r.delivers,r.coordinator,r.called_by,r.model_tiers,r.reads_personal_memory,r.reads_office_memory,r.reads_trainings,r.reads_instructions
    FROM jsonb_to_recordset(p_catalog->'agents') AS r(code text,name text,area text,purpose text,used_when text,limits text,delivers text,coordinator boolean,
      called_by text[],model_tiers text[],reads_personal_memory boolean,reads_office_memory boolean,reads_trainings boolean,reads_instructions boolean)
  ON CONFLICT (code) DO UPDATE SET name=excluded.name,area=excluded.area,purpose=excluded.purpose,used_when=excluded.used_when,limits=excluded.limits,delivers=excluded.delivers,
      coordinator=excluded.coordinator,called_by=excluded.called_by,model_tiers=excluded.model_tiers,reads_personal_memory=excluded.reads_personal_memory,
      reads_office_memory=excluded.reads_office_memory,reads_trainings=excluded.reads_trainings,reads_instructions=excluded.reads_instructions,status='active'
    WHERE (a.name,a.area,a.purpose,a.used_when,a.limits,a.delivers,a.coordinator,a.called_by,a.model_tiers,a.reads_personal_memory,a.reads_office_memory,a.reads_trainings,a.reads_instructions,a.status)
      IS DISTINCT FROM (excluded.name,excluded.area,excluded.purpose,excluded.used_when,excluded.limits,excluded.delivers,excluded.coordinator,excluded.called_by,excluded.model_tiers,
        excluded.reads_personal_memory,excluded.reads_office_memory,excluded.reads_trainings,excluded.reads_instructions,'active');
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;

  UPDATE agents.agent_tools x SET status='inactive' FROM agents.agents a,agents.tools t
    WHERE x.agent_id=a.id AND x.tool_id=t.id AND x.status='active' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_catalog->'agents') e,jsonb_array_elements(e->'tools') u
      WHERE e->>'code'=a.code AND u->>'code'=t.code);
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;
  INSERT INTO agents.agent_tools AS x (agent_id,tool_id,chosen_by_agent)
    SELECT a.id,t.id,(u->>'chosen')::boolean FROM jsonb_array_elements(p_catalog->'agents') e CROSS JOIN LATERAL jsonb_array_elements(e->'tools') u
      JOIN agents.agents a ON a.code=e->>'code' JOIN agents.tools t ON t.code=u->>'code'
  ON CONFLICT (agent_id,tool_id) DO UPDATE SET chosen_by_agent=excluded.chosen_by_agent,status='active'
    WHERE (x.chosen_by_agent,x.status) IS DISTINCT FROM (excluded.chosen_by_agent,'active');
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;

  UPDATE agents.tool_resources r SET status='inactive' FROM agents.tools t
    WHERE r.tool_id=t.id AND r.status='active' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_catalog->'tools') e,jsonb_array_elements(e->'resources') u
      WHERE e->>'code'=t.code AND u->>'resource'=r.resource AND u->>'access'=r.access);
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;
  INSERT INTO agents.tool_resources AS r (tool_id,resource,access)
    SELECT t.id,u->>'resource',u->>'access' FROM jsonb_array_elements(p_catalog->'tools') e CROSS JOIN LATERAL jsonb_array_elements(e->'resources') u
      JOIN agents.tools t ON t.code=e->>'code'
  ON CONFLICT (tool_id,resource,access) DO UPDATE SET status='active' WHERE r.status<>'active';
  GET DIAGNOSTICS changed=ROW_COUNT; total:=total+changed;
  RETURN total;
END;
$$;
