import test from 'node:test';
import assert from 'node:assert/strict';
import {auditInspector,auditPeriod,AuditInspectorRequest} from '../dist/audit-inspector.js';

test('audit inspector: period in Brasília time; current month by default, a whole year with only the year', () => {
  const now=new Date('2027-01-01T01:00:00Z'); // still 31/12/2026 in Brasília
  assert.deepEqual(auditPeriod({year:null,month:null},now),{from:'2026-12-01T00:00:00-03:00',to:'2027-01-01T00:00:00-03:00',name:'12/2026',bucket:'day'});
  assert.deepEqual(auditPeriod({year:2026,month:null},now),{from:'2026-01-01T00:00:00-03:00',to:'2027-01-01T00:00:00-03:00',name:'2026',bucket:'month'});
  assert.equal(auditPeriod({year:2026,month:3},now).to,'2026-04-01T00:00:00-03:00');
});

test('audit inspector: strict request, origin as schema.table, no free fields', () => {
  const base={question:'events',year:null,month:null,source:null,action:null,search:null,record:null,failureState:null};
  assert.equal(AuditInspectorRequest.safeParse(base).success,true);
  assert.equal(AuditInspectorRequest.safeParse({...base,source:'customers.clients'}).success,true);
  assert.equal(AuditInspectorRequest.safeParse({...base,source:"x'; drop"}).success,false);
  assert.equal(AuditInspectorRequest.safeParse({...base,sql:'select'}).success,false);
});

test('audit inspector: an empty text search shows what exists without the text instead of proving nothing happened', async () => {
  const row={occurred_at:'2026-12-20T13:00:00Z',event_type:'x.delete',action:'deleted',source:'sophia.skills',record_id:'1',record_label:null,actor:null,notes:''};
  const client={release(){},query:async(sql,values)=>{
    if(sql.includes('current_actor_id'))return {rows:[{allowed:true}]};
    if(!values)return {rows:[]};
    const search=sql.includes('events_overview')?values[3]:values[5];
    if(sql.includes('event_counts'))assert.deepEqual(values[3],['deleted']);
    return {rows:search?[]:sql.includes('event_counts')?[{total:'1'}]:[row]};
  }};
  const answer=await auditInspector({connect:async()=>client},{id:crypto.randomUUID(),authId:crypto.randomUUID()},{question:'events',year:2026,month:12,source:'sophia.skills',action:'deleted',search:'exclusão de hoje',record:null,failureState:null});
  assert.equal(answer.total,1);
  assert.match(answer.avisoDaBusca,/Nenhum registro contém o texto/);
});
