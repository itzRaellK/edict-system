import test from 'node:test';
import assert from 'node:assert/strict';
import {actionLabels,auditRequest,auditResponse,currentPeriod,displayAuditAction,periodRange,sourceLabel} from '../../dist-electron/shared/audit.js';

const month={period:'month',year:2026,month:12};
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const row=n=>({id:id(n),occurred_at:`2026-12-10T12:00:${String(n%60).padStart(2,'0')}+00:00`,event_type:'sophia.messages.insert',action:'created',source:'sophia.messages',record_id:id(n),notes:'insert',actor:{id:id(9999),name:'Pessoa'},record_label:null});

test('auditoria: período em horário de Brasília, mês e ano', () => {
  assert.deepEqual(periodRange(month),{from:'2026-12-01T00:00:00-03:00',to:'2027-01-01T00:00:00-03:00'});
  assert.deepEqual(periodRange({period:'year',year:2026,month:5}),{from:'2026-01-01T00:00:00-03:00',to:'2027-01-01T00:00:00-03:00'});
  // 01/01 às 01h em UTC ainda é 31/12 em Brasília.
  assert.deepEqual(currentPeriod(new Date('2027-01-01T01:00:00Z')),{year:2026,month:12});
});

test('auditoria: tabela paginada no servidor, do mais recente, com cursor por data e id', () => {
  const first=auditRequest('list',{filters:{...month,action:'failed',source:'backend.sophia_runs',search:'Cláudia'}});
  assert.equal(first.view,'events_overview');assert.equal(first.limit,100);
  assert.deepEqual(first.order,['-occurred_at','-id']);
  assert.deepEqual(first.filters.slice(0,2).map(filter=>[filter.column,filter.operator]),[['occurred_at','gte'],['occurred_at','lt']]);
  assert.ok(first.filters.some(filter=>filter.column==='action'&&filter.value==='failed'));
  const page=auditResponse('list',Array.from({length:100},(_,n)=>row(n)),{});
  assert.equal(page.rows.length,100);
  const next=auditRequest('list',{after:page.nextCursor,filters:month});
  assert.match(next.filters.find(filter=>filter.operator==='or').value,/^occurred_at\.lt\.".+",and\(occurred_at\.eq\.".+",id\.lt\.[0-9a-f-]{36}\)$/);
  assert.equal(auditResponse('list',[row(1)],{}).nextCursor,null);
});

test('auditoria: filtros fora do padrão são recusados', () => {
  for(const filters of [{...month,month:13},{...month,year:2025},{...month,action:'hack'},{...month,source:"x'; drop"},{...month,actor:'nope'},{period:'week',year:2026,month:1}])
    assert.equal(auditRequest('list',{filters}),null,JSON.stringify(filters));
  assert.equal(auditRequest('list',{after:'qualquer',filters:month}),null);
  assert.equal(auditRequest('options',{field:'notes'}),null);
  assert.equal(auditRequest('options',{field:'source',offset:20}).limit,20);
});

test('auditoria: contagem por dia no mês e por mês no ano, com zero onde não houve evento', () => {
  const rpc=auditRequest('counts',{filters:{...month,action:'deleted'}});
  assert.equal(rpc.rpc,'event_counts');assert.equal(rpc.args.p_bucket,'day');assert.deepEqual(rpc.args.p_actions,['deleted']);
  const days=auditResponse('counts',[{bucket:'2026-12-03',total:414,failed:0},{bucket:'2026-12-05',total:'819',failed:'5'}],{filters:month});
  assert.equal(days.points.length,31);assert.equal(days.points[2].total,414);assert.deepEqual(days.points[3],{date:'2026-12-04',total:0,failed:0});assert.equal(days.points[4].failed,5);
  assert.equal(auditResponse('counts',[{bucket:'2026-12-03',total:1,failed:2}],{filters:month}),null);
  const months=auditResponse('counts',[{bucket:'2026-12-01',total:5880,failed:32}],{filters:{period:'year',year:2026,month:1}});
  assert.equal(months.bucket,'month');assert.equal(months.points.length,12);assert.equal(months.points[11].total,5880);
  assert.equal(auditResponse('counts',[{bucket:'x',total:1,failed:0}],{filters:month}),null);
});

test('auditoria: nomes legíveis das origens, com reserva para as desconhecidas', () => {
  assert.equal(sourceLabel('customers.clients'),'Clientes');
  assert.equal(sourceLabel('nav.messages'),'nav · messages');
});

test('auditoria: ligar e desligar pods têm rótulos e filtros próprios', () => {
  for(const [action,label] of [['pod_start','Pod ligado'],['pod_stop','Pod desligado']]){
    const event={...row(1),event_type:`runpod.${action}`,source:'runpod.pods'};
    const previous=auditResponse('list',[{...event,action:'other'}],{}).rows[0];
    const current=auditResponse('list',[{...event,action}],{}).rows[0];
    assert.equal(actionLabels[displayAuditAction(previous)],label);
    assert.equal(actionLabels[displayAuditAction(current)],label);
    const filters={...month,action};
    assert.ok(auditRequest('list',{filters}).filters.some(filter=>filter.column==='action'&&filter.value===action));
    assert.deepEqual(auditRequest('counts',{filters}).args.p_actions,[action]);
    assert.ok(auditRequest('counts',{filters:month}).args.p_actions.includes(action));
  }
  assert.equal(displayAuditAction({...row(1),action:'other'}),'other');
});

test('auditoria: a foto do registro é lida pelo ID do evento, uma linha só', () => {
  const query=auditRequest('snapshot',{eventId:id(7)});
  assert.equal(query.view,'event_snapshots_overview');assert.equal(query.single,true);
  assert.deepEqual(query.filters,[{column:'event_id',operator:'eq',value:id(7)}]);
  assert.equal(auditRequest('snapshot',{eventId:'x'}),null);
  assert.deepEqual(auditResponse('snapshot',{event_id:id(7),content:'nome: Fulano',created_at:'2026-12-11T10:00:00+00:00'},{}),{content:'nome: Fulano',created_at:'2026-12-11T10:00:00+00:00'});
  assert.equal(auditResponse('snapshot',{content:5},{}),null);
});

test('auditoria: a cópia do registro é lida pela view sem coluna id (ordem por event_id)', () => {
  const query=auditRequest('snapshot',{eventId:'00000000-0000-4000-8000-000000000001'});
  assert.deepEqual(query.order,['event_id']);
});
