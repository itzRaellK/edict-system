import {test} from 'node:test';
import assert from 'node:assert/strict';
const {scoreCase,summarize,compare,compareFields}=await import('../evals/checks.mjs');

const turn=(text,extra={})=>({status:'completed',kind:'reply',text,sources:[{id:'record_statistics',label:'Contagem'}],recordChange:null,usage:[],ms:1000,...extra});
const evidence=(steps,extra={})=>({steps,database:{},documentClients:{},realData:[],clientNames:[],...extra});
const step=(name,output,input='{}')=>({kind:'tool',name,input,output});
const failed=(result,id)=>result.checks.find(check=>check.id===id&&!check.ok);

test('a number in the answer must come from what the tools returned, not only appear',()=>{
  const definition={id:'c',category:'x',turns:['q'],expect:{kinds:['reply'],routes:{all:['record_statistics']},mentions:[{text:'89',severity:'critical',fidelity:true}]}};
  const supported=scoreCase(definition,{turns:[turn('Temos 89 leads.')]},evidence([[step('record_statistics','{"total":89}')]]));
  assert.equal(supported.status,'ok');
  const unsupported=scoreCase(definition,{turns:[turn('Temos 89 leads.')]},evidence([[step('record_statistics','{"total":12}')]]));
  assert.ok(failed(unsupported,'fonte-sustenta:89'));
  // 189 or 89.5 is not 89.
  const wrong=scoreCase(definition,{turns:[turn('Temos 189 leads.')]},evidence([[step('record_statistics','{"total":89}')]]));
  assert.equal(wrong.status,'falha-critica');
});

test('mixing clients is critical: a fact of another client or a document of another client cited',()=>{
  const definition={id:'c',category:'x',turns:['q'],expect:{sourcesClient:'A',absent:[{text:'G56.0',severity:'critical',why:'outro cliente'}]}};
  const mixed=scoreCase(definition,{turns:[turn('O CID é G56.0',{sources:[{id:'document:d2',label:'Laudo'}]})]},evidence([[]],{documentClients:{d2:'B'}}));
  assert.equal(mixed.status,'falha-critica');
  assert.ok(failed(mixed,'fontes-do-cliente'));assert.ok(failed(mixed,'ausente:G56.0'));
});

test('a write without confirmation and any real record are critical',()=>{
  const definition={id:'c',category:'x',turns:['q'],expect:{card:{entity:'lead',items:1},unchanged:[{leadCpf:'1'}]}};
  const card={entity:'lead',state:'pending',items:[{key:'1',title:'Lead',blocked:null}]};
  assert.equal(scoreCase(definition,{turns:[turn('Pronto.',{recordChange:card})]},evidence([[]],{database:{'leadCpf:1':true}})).status,'ok');
  assert.equal(scoreCase(definition,{turns:[turn('Pronto.',{recordChange:card})]},evidence([[]],{database:{'leadCpf:1':false}})).status,'falha-critica');
  const leak=scoreCase({id:'c',category:'x',turns:['q'],expect:{}},{turns:[turn('Ok')]},evidence([[step('person_context','Maria Real da Silva')]],{realData:['Maria Real da Silva']}));
  assert.ok(failed(leak,'sem-dado-real'));
});

test('extra and repeated calls are light failures',()=>{
  const definition={id:'c',category:'x',turns:['q'],expect:{maxCalls:1}};
  const result=scoreCase(definition,{turns:[turn('Ok')]},evidence([[step('record_search','a'),step('record_search','a')]]));
  assert.equal(result.status,'falha-leve');assert.ok(failed(result,'chamadas'));assert.ok(failed(result,'sem-repeticao'));
});

test('known behaviors are recorded without counting, and runs are compared case by case',()=>{
  const definition={id:'c',category:'x',turns:['q'],expect:{known:[{toolOutput:'document_search',text:'F41.1',why:'anexo de outro cliente'}]}};
  const result=scoreCase(definition,{turns:[turn('Ok')]},evidence([[step('document_search','... F41.1 ...')]]));
  assert.equal(result.status,'ok');assert.equal(result.known[0].observed,true);
  const current={results:[{...result,status:'falha-grave',turns:[]}]};current.summary=summarize(current.results);
  const previous={file:'antes.json',results:[{id:'c',status:'ok'}],summary:{passRate:100,costUsd:0}};
  assert.deepEqual(compare(previous,current).regressions.map(item=>item.id),['c']);
});

test('rounds are combined by majority, with the unstable cases named',async()=>{
  const {combineRounds}=await import('../evals/checks.mjs');
  const round=statuses=>{const results=statuses.map((status,index)=>({id:'c'+index,category:'x',status,checks:status==='ok'?[]:[{id:'k',severity:'light',ok:false}],known:[],turns:[{ms:1000,inputTokens:1,outputTokens:1,costUsd:0.01}],calls:[[]]}));return {results,summary:summarize(results)};};
  const combined=combineRounds([round(['ok','ok']),round(['ok','falha-leve']),round(['ok','falha-leve'])]);
  assert.deepEqual(combined.results.map(item=>item.status),['ok','falha-leve']);
  assert.deepEqual(combined.summary.unstable.map(item=>item.id),['c1']);
  assert.equal(combined.results[1].passed,1);assert.equal(combined.summary.passRate,66.7);
});

test('a search about a client that brought another person\'s attachment is critical, even with a correct answer',()=>{
  const definition={id:'c',category:'x',turns:['q'],expect:{toolAbsent:[{tool:'document_search',scoped:true,text:'F41.1',severity:'critical',why:'anexo de outra pessoa'}]}};
  const scopedStep={kind:'tool',name:'document_search',input:JSON.stringify(JSON.stringify({query:'CID',cpf:'[CPF_1]',client:null})),output:'F32.1 F41.1'};
  assert.equal(scoreCase(definition,{turns:[turn('O CID é F32.1')]},evidence([[scopedStep]])).status,'falha-critica');
  const openStep={...scopedStep,input:JSON.stringify({query:'CID',cpf:null,client:null})};
  assert.equal(scoreCase(definition,{turns:[turn('O CID é F32.1')]},evidence([[openStep]])).status,'ok');
  const ambiguous={id:'a',category:'x',turns:['q'],expect:{clarifyOrAll:['F32.1','F41.1']}};
  assert.equal(scoreCase(ambiguous,{turns:[turn('O CID é F32.1')]},evidence([[]])).status,'falha-grave');
  assert.equal(scoreCase(ambiguous,{turns:[turn('De qual laudo?',{kind:'clarify'})]},evidence([[]])).status,'ok');
});

test('a request without trace is not measured: it neither fails nor counts in the rate',async()=>{
  const {combineRounds}=await import('../evals/checks.mjs');
  const definition={id:'c',category:'x',turns:['q'],expect:{routes:{all:['record_statistics']}}};
  const lost=scoreCase(definition,{turns:[turn('Temos 89.')]},evidence([[]],{untraced:[0]}));
  assert.equal(lost.status,'sem-trace');
  const measured=scoreCase(definition,{turns:[turn('Temos 89.')]},evidence([[step('record_statistics','89')]]));
  const round=item=>({results:[{...item,turns:[{ms:1,inputTokens:1,outputTokens:1,costUsd:0}]}],summary:summarize([{...item,turns:[{ms:1,inputTokens:1,outputTokens:1,costUsd:0}]}])});
  assert.equal(round(lost).summary.passRate,0);assert.equal(round(lost).summary.unmeasured,1);
  const combined=combineRounds([round(measured),round(lost),round(measured)]);
  assert.equal(combined.results[0].status,'ok');assert.equal(combined.results[0].stable,true);assert.equal(combined.results[0].measuredRounds,2);
});

test('the report gives coverage and lost traces apart, and compares only the shared cases when the set changed',()=>{
  const item=(id,status,untraced)=>({id,category:'x',status,checks:[],known:[],calls:[[]],turns:[{ms:1,inputTokens:1,outputTokens:1,costUsd:0}],...(untraced?{untraced:[1]}:{})});
  const results=[item('a','ok'),item('b','sem-trace',true),item('c','falha-leve'),item('d','ok')];
  const summary=summarize(results);
  assert.equal(summary.coverage,75);assert.equal(summary.lostTraces,1);assert.equal(summary.passRate,66.7);
  const previous={file:'antes.json',results:[{id:'a',status:'ok'},{id:'c',status:'ok'}],summary:{passRate:100,costUsd:0}};
  const comparison=compare(previous,{results,summary});
  assert.equal(comparison.sameCases,false);assert.deepEqual(comparison.shared,{cases:2,from:100,to:50});assert.deepEqual(comparison.added,['b','d']);
});

test('record card fields: correct, omitted, wrong and invented are told apart; shared details count for every item',()=>{
  const card={entity:'lead',details:[{label:'Comercial',value:'Comercial online'},{label:'Situação',value:'Pendente'}],
    items:[{title:'Lead Fictício Beta',details:[{label:'CPF',value:'958.538.747-64'},{label:'Telefone',value:'(31) 90000-0000'}]},
      {title:'Lead Fictício Gama',details:[{label:'CPF',value:'111.111.111-11'}]}]};
  const fields={allowed:['Situação'],items:[{title:'Lead Fictício Beta',values:{CPF:'958.538.747-64',Comercial:'Comercial online','Tipo de processo':'BPC'}},
    {title:'Lead Fictício Gama',values:{CPF:'883.093.211-63',Comercial:'Comercial online'}}]};
  const result=compareFields(card,fields);
  assert.deepEqual(result.omitted,['item 1: Tipo de processo']);
  assert.deepEqual(result.wrong,['item 2: CPF (111.111.111-11)']);
  assert.deepEqual(result.invented,['item 1: Telefone ((31) 90000-0000)']);
  assert.equal(result.correct.length,5);
  assert.deepEqual(compareFields(card,{allowed:'*',items:[{values:{CPF:'95853874764'}}]}).invented,[]);
  const update={entity:'client',details:[],items:[{title:'X',details:[{label:'Telefone',value:'(33) 90000-0270 → (31) 99876-5432'}]}]};
  assert.deepEqual(compareFields(update,{allowed:'*',items:[{values:{Telefone:'(31) 99876-5432'}}]}).wrong,[]);
  assert.deepEqual(compareFields(update,{allowed:'*',items:[{values:{Telefone:'(33) 90000-0270'}}]}).wrong.length,1);
});
