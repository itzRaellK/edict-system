export const GEO_ENDPOINTS = Object.freeze({
  states: 'https://servicodados.ibge.gov.br/api/v1/localidades/estados?orderBy=id',
  cities: 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios?view=nivelado&orderBy=id',
});

function code(value, length, label) {
  if (!(typeof value === 'string' || (typeof value === 'number' && Number.isSafeInteger(value)))) {
    throw new Error(`${label}: identificador ausente ou inválido.`);
  }
  const result = String(value);
  if (!new RegExp(`^\\d{${length}}$`).test(result)) throw new Error(`${label}: formato de identificador inválido.`);
  return result;
}

function name(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Localidade sem nome válido.');
  return value.trim();
}

function addUnique(map, key, record) {
  const existing = map.get(key);
  if (existing && JSON.stringify(existing) !== JSON.stringify(record)) {
    throw new Error(`IBGE retornou registros conflitantes para o código ${key}.`);
  }
  map.set(key, record);
}

// Somente municípios do endpoint nivelado entram em cities. Distritos não são cidades adicionais.
export function normalizeOfficialGeography(rawStates, rawCities) {
  if (!Array.isArray(rawStates) || !rawStates.length || !Array.isArray(rawCities) || !rawCities.length) {
    throw new Error('A carga oficial precisa conter estados e cidades.');
  }
  const states = new Map();
  const abbreviations = new Map();
  for (const row of rawStates) {
    const ibgeCode = code(row?.id, 2, 'Estado');
    if (typeof row.sigla !== 'string' || !/^[A-Z]{2}$/.test(row.sigla)) throw new Error('Sigla de estado inválida.');
    const state = { ibgeCode, abbreviation: row.sigla, name: name(row.nome) };
    if (abbreviations.has(state.abbreviation) && abbreviations.get(state.abbreviation) !== ibgeCode) {
      throw new Error('Sigla de estado associada a mais de um código IBGE.');
    }
    addUnique(states, ibgeCode, state);
    abbreviations.set(state.abbreviation, ibgeCode);
  }
  const cities = new Map();
  for (const row of rawCities) {
    const ibgeCode = code(row?.['municipio-id'], 7, 'Cidade');
    const stateIbgeCode = code(row['UF-id'], 2, 'Estado da cidade');
    const state = states.get(stateIbgeCode);
    if (!state || !ibgeCode.startsWith(stateIbgeCode)) throw new Error(`Cidade ${ibgeCode} sem estado compatível.`);
    if (row['UF-sigla'] !== undefined && row['UF-sigla'] !== state.abbreviation) {
      throw new Error(`Cidade ${ibgeCode} com UF divergente.`);
    }
    addUnique(cities, ibgeCode, { ibgeCode, stateIbgeCode, name: name(row['municipio-nome']) });
  }
  return {
    states: [...states.values()].sort((a, b) => a.ibgeCode.localeCompare(b.ibgeCode)),
    cities: [...cities.values()].sort((a, b) => a.ibgeCode.localeCompare(b.ibgeCode)),
  };
}

export async function fetchOfficialGeography(fetcher = globalThis.fetch) {
  const [states, cities] = await Promise.all(Object.values(GEO_ENDPOINTS).map(async (url) => {
    const response = await fetcher(url, { signal: AbortSignal.timeout(25_000) });
    if (!response.ok) throw new Error(`Consulta ao IBGE falhou: HTTP ${response.status}.`);
    return response.json();
  }));
  return normalizeOfficialGeography(states, cities);
}

function sqlText(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

// Apenas cadastros públicos de referência; nunca dados pessoais ou respostas de CEP.
export function renderGeographyReferenceSql(data, fetchedAt) {
  const checkedAt = new Date(fetchedAt);
  if (Number.isNaN(checkedAt.valueOf())) throw new Error('Data de coleta inválida.');
  if (!data.states?.length || !data.cities?.length) throw new Error('Carga de referência vazia.');
  const states = data.states.map((row) => `  (${sqlText(row.ibgeCode)}, ${sqlText(row.abbreviation)}, ${sqlText(row.name)})`).join(',\n');
  const cities = data.cities.map((row) => `  (${sqlText(row.ibgeCode)}, ${sqlText(row.stateIbgeCode)}, ${sqlText(row.name)})`).join(',\n');
  return `-- Edict | schema geo | reference_data
-- Dados publicos de referencia autorizados pelo usuario; nenhum cadastro pessoal ou base de CEPs.
-- Fonte estados: ${GEO_ENDPOINTS.states}
-- Fonte cidades: ${GEO_ENDPOINTS.cities}
-- Coletado em: ${checkedAt.toISOString()}
-- Registros distintos na fonte: ${data.states.length} UFs; ${data.cities.length} cidades.
-- Chave de sincronizacao: codigo IBGE, preservado mesmo em registros inativos.
-- Repetir esta carga nao duplica linhas, nao reativa registros nem sobrescreve campos alheios a fonte.

INSERT INTO geo.states (ibge_code, abbreviation, name)
VALUES
${states}
ON CONFLICT (ibge_code) DO UPDATE
SET abbreviation = EXCLUDED.abbreviation,
    name = EXCLUDED.name
WHERE (states.abbreviation, states.name) IS DISTINCT FROM (EXCLUDED.abbreviation, EXCLUDED.name);

WITH source (ibge_code, state_ibge_code, name) AS (
  VALUES
${cities}
)
INSERT INTO geo.cities (ibge_code, state_id, name)
SELECT source.ibge_code, states.id, source.name
FROM source
JOIN geo.states AS states ON states.ibge_code = source.state_ibge_code
ON CONFLICT (ibge_code) DO UPDATE
SET state_id = EXCLUDED.state_id,
    name = EXCLUDED.name
WHERE (cities.state_id, cities.name) IS DISTINCT FROM (EXCLUDED.state_id, EXCLUDED.name);
`;
}
