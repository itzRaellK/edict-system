import test from 'node:test';
import assert from 'node:assert/strict';
import {aiRequest,aiResponse,aiPriceValues,aiFilters} from '../../dist-electron/shared/ai.js';

const id='b3eb824c-18c5-46c2-ab25-c00070a86691';
const filters={period:'month',year:2026,month:12};
const price={provider:'openai',model:'gpt-5.6-sol',input_price:1.25,cached_input_price:null,output_price:10,valid_from:'2026-12-01T00:00:00-03:00'};

test('ia: lista as chamadas do período pela view, da mais recente, com cursor por data e id e filtros por UUID', () => {
  const list=aiRequest('list',{filters:{...filters,feature:id,provider:'anthropic'}});
  assert.equal(`${list.schema}.${list.view}`,'ai.usage_overview');
  assert.deepEqual(list.order,['-occurred_at','-id']);
  assert.deepEqual(list.filters.slice(0,2).map(filter=>[filter.column,filter.operator]),[['occurred_at','gte'],['occurred_at','lt']]);
  assert.ok(list.filters.some(filter=>filter.column==='feature_id'&&filter.value===id));
  assert.ok(list.filters.some(filter=>filter.column==='provider'&&filter.value==='anthropic'));
  const next=aiRequest('list',{filters,after:`2026-12-22T10:00:00.000Z|${id}`});
  assert.match(next.filters.at(-1).value,/occurred_at\.lt\./);
  assert.equal(aiRequest('list',{filters,after:'x'}),null);
  assert.equal(aiFilters({...filters,feature:'chat'}),null);
  assert.equal(aiFilters({...filters,provider:'other'}),null);
  assert.equal(aiFilters({...filters,month:13}),null);
});

test('ia: totais por RPC num intervalo válido e opções de 20 em 20', () => {
  assert.deepEqual(aiRequest('totals',{from:'2026-12-01T03:00:00.000Z',to:'2027-01-01T03:00:00.000Z'}),{rpc:'usage_totals',args:{p_from:'2026-12-01T03:00:00.000Z',p_to:'2027-01-01T03:00:00.000Z'}});
  assert.equal(aiRequest('totals',{from:'2026-12-02',to:'2026-12-01'}),null);
  const options=aiRequest('options',{field:'model',search:'sol',offset:20});
  assert.equal(options.view,'usage_filter_options');assert.equal(options.limit,20);assert.equal(options.offset,20);
  assert.equal(aiRequest('options',{field:'cost'}),null);
  const totals=aiResponse('totals',[{currency:'USD',cost:'1.5',calls:'3',input_tokens:'100',output_tokens:'20',unpriced:'0'},{currency:null,cost:null,calls:'2',input_tokens:'10',output_tokens:'0',unpriced:'2'}]);
  assert.deepEqual(totals,{costs:[{currency:'USD',cost:1.5}],calls:5,input_tokens:110,output_tokens:20,unpriced:2});
});

test('ia: preço gravado direto em ai.prices, com valores conferidos antes', () => {
  assert.deepEqual(aiPriceValues({...price,model:' gpt-5.6-sol '}),price);
  assert.equal(aiPriceValues({...price,input_price:-1}),null);
  assert.equal(aiPriceValues({...price,output_price:Number.NaN}),null);
  assert.equal(aiPriceValues({...price,model:''}),null);
  assert.equal(aiPriceValues({...price,valid_from:'ontem'}),null);
  const insert=aiRequest('savePrice',{id:null,values:price});
  assert.equal(insert.write,'insert');assert.equal(`${insert.schema}.${insert.table}`,'ai.prices');assert.equal(insert.row.view,'prices_overview');
  assert.equal(aiRequest('savePrice',{id,values:price}).write,'update');
  assert.deepEqual(aiRequest('removePrice',{id}),{write:'delete',schema:'ai',table:'prices',id});
  assert.equal(aiRequest('removePrice',{id:'x'}),null);
  const row=aiResponse('savePrice',{id,...price,input_price:'1.250000',output_price:'10.000000',currency:'USD',status:'active',updated_at:'2026-12-22T10:00:00Z'});
  assert.equal(row.input_price,1.25);assert.equal(row.cached_input_price,null);
});

test('ia: linhas de uso conferidas, com custo nulo quando o modelo não tem preço', () => {
  const usage={id,occurred_at:'2026-12-22T10:00:00Z',provider:'openai',model:'gpt-5.6-sol',tier:'balanced',kind:'response',input_tokens:10,cached_input_tokens:0,output_tokens:5,
    cost:null,currency:null,feature_name:'Chat da Sophia',agent_name:'Sophia',actor_name:null};
  const page=aiResponse('list',[usage],{});
  assert.equal(page.rows[0].cost,null);assert.equal(page.nextCursor,null);
  assert.equal(aiResponse('list',[{...usage,provider:'x'}],{}),null);
  assert.equal(aiResponse('list',[{...usage,input_tokens:-1}],{}),null);
});
