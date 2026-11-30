import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchOfficialGeography, normalizeOfficialGeography, renderGeographyReferenceSql } from '../../scripts/database/geo-source.mjs';

const states = [
  { id: 11, sigla: 'RO', nome: 'Rondônia' },
  { id: 51, sigla: 'MT', nome: 'Mato Grosso' },
];
const city = { 'municipio-id': 1100015, 'municipio-nome': "Alta Floresta D'Oeste", 'UF-id': 11, 'UF-sigla': 'RO' };

test('deduplica respostas idênticas pelo código sem confundir homônimos', () => {
  const homonym = { ...city, 'municipio-id': 5101837, 'UF-id': 51, 'UF-sigla': 'MT' };
  const data = normalizeOfficialGeography([...states, states[0]], [city, { ...city }, homonym]);
  assert.equal(data.states.length, 2);
  assert.equal(data.cities.length, 2);
  assert.equal(data.cities[0].name, data.cities[1].name);
  assert.notEqual(data.cities[0].stateIbgeCode, data.cities[1].stateIbgeCode);
});

test('aceita cidade nova sem microrregião e preserva acentos do nome', () => {
  const smallCity = { 'municipio-id': 5101837, 'municipio-nome': 'Boa Esperança do Norte', 'UF-id': 51, 'UF-sigla': 'MT', 'microrregiao-id': null };
  const data = normalizeOfficialGeography(states, [smallCity]);
  assert.deepEqual(data.cities, [{ ibgeCode: '5101837', stateIbgeCode: '51', name: 'Boa Esperança do Norte' }]);
});

test('rejeita versões conflitantes do mesmo código em vez de escolher uma silenciosamente', () => {
  assert.throws(() => normalizeOfficialGeography(states, [city, { ...city, 'municipio-nome': 'Outro nome' }]), /conflitantes/);
  assert.throws(() => normalizeOfficialGeography([states[0], { ...states[0], sigla: 'MT' }], [city]), /conflitantes/);
});

test('não aceita distritos no lugar de cidades nem vínculos de UF inválidos', () => {
  assert.throws(() => normalizeOfficialGeography(states, [{ id: 110001505, nome: 'Distrito' }]), /identificador/);
  assert.throws(() => normalizeOfficialGeography(states, [{ ...city, 'municipio-id': 110001505 }]), /identificador/);
  assert.throws(() => normalizeOfficialGeography(states, [{ ...city, 'UF-id': 51 }]), /compatível/);
  assert.throws(() => normalizeOfficialGeography(states, [{ ...city, 'UF-sigla': 'MT' }]), /divergente/);
});

test('gera referência com escape de nomes e atualização restrita aos campos oficiais', () => {
  const sql = renderGeographyReferenceSql(normalizeOfficialGeography(states, [city]), '2026-11-30T15:00:00Z');
  assert.ok(sql.includes("Alta Floresta D''Oeste"));
  assert.ok(sql.includes('ON CONFLICT (ibge_code) DO UPDATE'));
  assert.ok(sql.includes('IS DISTINCT FROM'));
  assert.doesNotMatch(sql, /SET\s+(?:id|status|created_at|created_by)\s*=/i);
  assert.doesNotMatch(sql, /DELETE FROM|INSERT INTO.*postal|CREATE TABLE/i);
});

test('propaga falha da fonte e não normaliza uma carga vazia como sucesso', async () => {
  await assert.rejects(fetchOfficialGeography(async () => ({ ok: false, status: 503 })), /HTTP 503/);
  assert.throws(() => normalizeOfficialGeography(states, []), /precisa conter/);
});
