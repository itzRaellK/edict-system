import test from 'node:test';
import assert from 'node:assert/strict';
import {failureRequest,failureResponse,issueFilters} from '../../dist-electron/shared/failure-issues.js';
import {auditRequest} from '../../dist-electron/shared/audit.js';

const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const issue=n=>({id:id(n),origin:'client',client:'desktop',place:'ponte · runpod:start',code:'unavailable',state:'open',occurrences:'3',
 first_seen_at:'2026-12-10T12:00:00Z',last_seen_at:`2026-12-11T12:00:${String(n%60).padStart(2,'0')}Z`,resolved_at:null,resolved_by:null,updated_at:'2026-12-11T12:00:00Z'});

test('falhas: lista pela view, mais recentes primeiro, com estado, origem e busca; cursor por última vez e id', () => {
  const query=failureRequest('list',{filters:{state:'open',origin:'client',search:'runpod'}});
  assert.equal(`${query.schema}.${query.view}`,'failures.issues_overview');
  assert.deepEqual(query.order,['-last_seen_at','-id']);
  assert.deepEqual(query.filters.slice(0,2),[{column:'state',operator:'eq',value:'open'},{column:'origin',operator:'eq',value:'client'}]);
  assert.match(query.filters[2].value,/place\.imatch\..*code\.imatch/);
  assert.equal(issueFilters({state:'gone'}),null);assert.equal(failureRequest('list',{after:'nope',filters:{}}),null);
  const page=failureResponse('list',Array.from({length:100},(_,index)=>issue(index+1)));
  assert.equal(page.rows[0].occurrences,3);assert.equal(page.nextCursor,`${page.rows[99].last_seen_at}|${page.rows[99].id}`);
  assert.equal(failureResponse('list',[{...issue(1),state:'x'}]),null);
});

test('falhas: estado gravado direto em failures.issues, só a coluna state; número por RPC', () => {
  const write=failureRequest('setState',{id:id(1),state:'resolved'});
  assert.deepEqual({write:write.write,target:`${write.schema}.${write.table}`,values:write.values},{write:'update',target:'failures.issues',values:{state:'resolved'}});
  assert.equal(failureRequest('setState',{id:id(1),state:'deleted'}),null);
  assert.deepEqual(failureRequest('summary',{from:'2026-12-01T00:00:00-03:00',to:'2027-01-01T00:00:00-03:00'}).rpc,'summary');
  assert.deepEqual(failureResponse('summary',[{open_issues:'2',occurrences:'9',issues_in_period:'3',people:'1'}]),{open_issues:2,occurrences:9,issues_in_period:3,people:1});
});

test('movimentações: a trilha de auditoria deixa as falhas de fora (lista e gráfico)', () => {
  const filters={period:'month',year:2026,month:12};
  const list=auditRequest('list',{filters});
  assert.deepEqual(list.filters.find(filter=>filter.column==='action'),{column:'action',operator:'neq',value:'failed'});
  const counts=auditRequest('counts',{filters});
  assert.equal(counts.args.p_actions.includes('failed'),false);assert.ok(counts.args.p_actions.includes('created'));
});

test('falhas: as outras falhas do mesmo pedido, de qualquer parte, pelo id de correlação', () => {
  const query=failureRequest('related',{correlationId:'4bf92f3577b34da6a3ce929d0e0e4736',issueId:id(1)});
  assert.deepEqual(query.filters,[{column:'correlation_id',operator:'eq',value:'4bf92f3577b34da6a3ce929d0e0e4736'},{column:'issue_id',operator:'neq',value:id(1)}]);
  assert.equal(failureRequest('related',{correlationId:"x' or",issueId:id(1)}),null);
  const rows=failureResponse('related',[{id:id(2),issue_id:id(3),occurred_at:'2026-12-11T12:00:00Z',actor:null,correlation_id:'4bf92f3577b34da6a3ce929d0e0e4736',exception_type:null,
    exception_message:null,exception_stacktrace:null,detail:'RunPod respondeu 400',app_version:null,place:'POST /v1/runpod/pods/:id/start → 502',code:'provider_unavailable',origin:'request'}]);
  assert.equal(rows[0].place,'POST /v1/runpod/pods/:id/start → 502');
});
