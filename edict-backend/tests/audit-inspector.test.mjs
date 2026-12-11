import test from 'node:test';
import assert from 'node:assert/strict';
import {auditPeriod,AuditInspectorRequest} from '../dist/audit-inspector.js';

test('audit inspector: period in Brasília time; current month by default, a whole year with only the year', () => {
  const now=new Date('2027-01-01T01:00:00Z'); // still 31/12/2026 in Brasília
  assert.deepEqual(auditPeriod({year:null,month:null},now),{from:'2026-12-01T00:00:00-03:00',to:'2027-01-01T00:00:00-03:00',name:'12/2026',bucket:'day'});
  assert.deepEqual(auditPeriod({year:2026,month:null},now),{from:'2026-01-01T00:00:00-03:00',to:'2027-01-01T00:00:00-03:00',name:'2026',bucket:'month'});
  assert.equal(auditPeriod({year:2026,month:3},now).to,'2026-04-01T00:00:00-03:00');
});

test('audit inspector: strict request, origin as schema.table, no free fields', () => {
  const base={question:'events',year:null,month:null,source:null,search:null,record:null,failureState:null};
  assert.equal(AuditInspectorRequest.safeParse(base).success,true);
  assert.equal(AuditInspectorRequest.safeParse({...base,source:'customers.clients'}).success,true);
  assert.equal(AuditInspectorRequest.safeParse({...base,source:"x'; drop"}).success,false);
  assert.equal(AuditInspectorRequest.safeParse({...base,sql:'select'}).success,false);
});
