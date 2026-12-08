import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {zodTextFormat} from 'openai/helpers/zod';
import {RecordManagementTurn} from '../dist/agents/record-management.js';
import {ClientRecordRequest,clientRecordAdapter} from '../dist/client-records.js';
import {LeadRecordRequest,leadRecordAdapter} from '../dist/lead-records.js';
import {createApp} from '../dist/app.js';
import {ServiceError} from '../dist/errors.js';

const actor={id:randomUUID(),authId:randomUUID(),name:'Pessoa de Teste'};
const conversationId=randomUUID(),requestId=randomUUID();
const sourceId='records:client';

test('o subagente prepara um comando tipado para revisão, mantendo os dados de execução fora da resposta',async()=>{
  const scope={actor,conversationId,requestId,signal:new AbortController().signal,authorize:async()=>{}};
  const unit={id:randomUUID(),name:'Unidade Fictícia'};
  const queries=[];
  const db={query:async(sql,params)=>{queries.push({sql,params});throw new Error('unexpected_database_write');}};
  const turn=new RecordManagementTurn({prepare:async(owner,adapter,request)=>{
    assert.equal(owner,actor);
    return adapter.prepare(db,request);
  }},scope);
  const fields=[{field:'name',value:'Cliente Fictício'},{field:'document',value:'000.000.000-00'}];
  let calls=0;
  const provider={respond:async call=>{
    zodTextFormat(call.schema,call.schemaName);
    const output=++calls===1?{kind:'tools',text:'',toolCalls:[{toolId:'prepare_client_change',request:{operation:'create',fields}}],sourceIds:[]}:
      {kind:'result',text:'Proposta preparada.',toolCalls:[],sourceIds:[sourceId]};
    assert.equal(call.schema.safeParse(output).success,true);
    return {text:JSON.stringify(output),model:'synthetic',inputTokens:1,outputTokens:1};
  }};
  const result=await turn.agent(provider,[clientRecordAdapter(unit)]).run('Crie o cliente com os dados informados.');
  assert.deepEqual(result.sources.map(source=>source.id),[sourceId]);
  const presented=turn.complete({text:'Cadastro atualizado',reply:{kind:'reply',text:'Cadastro atualizado'}});
  assert.equal(presented.reply.recordChange.state,'pending');
  assert.equal(presented.reply.recordChange.operation,'create');
  assert.equal(presented.reply.recordChange.details.find(item=>item.label==='Unidade')?.value,unit.name);
  assert.equal(JSON.stringify(presented).includes(unit.id),false);
  assert.equal(turn.proposal.data.values.document,'00000000000');
  assert.equal(turn.proposal.data.values.unit_id,unit.id);
  assert.equal(queries.length,0);
});

test('atualização parcial conserva os campos omitidos e exige um cadastro inequívoco',async()=>{
  const id=randomUUID();
  const match={id,name:'Cliente Fictício',document:'00000000000',city:null,unit:'Unidade',revision:'2026-12-08 12:00:00.123456+00',status:'active'};
  const request={operation:'update',target:{by:'document',value:'000.000.000-00'},fields:[{field:'phone',value:'(31) 90000-0000'}]};
  const adapter=clientRecordAdapter();
  const db={query:async(_sql,params)=>{assert.deepEqual(params,['00000000000']);return {rows:[match]};}};
  const proposal=await adapter.prepare(db,request);
  assert.deepEqual(proposal.data,{target:{id,revision:match.revision},values:{phone:'31900000000'}});
  const ambiguous=await adapter.prepare({query:async()=>({rows:[match,{...match,id:randomUUID()}]})},request);
  assert.match(ambiguous.clarification,/mais de um cadastro/);
  assert.equal(ClientRecordRequest.safeParse({...request,fields:[{field:'lead_id',value:id}]}).success,false);
});

test('rota autenticada aceita apenas a decisão e mantém o solicitante determinado pela sessão',async t=>{
  const calls=[];
  const app=await createApp({authenticate:async header=>{if(header!=='Bearer fixture')throw new ServiceError('unauthorized',401);return actor;},
    records:{decide:async(...args)=>{calls.push(args);return {change:{state:'discarded'}};}}},[]);
  t.after(()=>app.close());
  const url=`/v1/sophia/conversations/${conversationId}/record-changes/${requestId}`,method='POST',headers={authorization:'Bearer fixture'};
  assert.equal((await app.inject({url,method,payload:{decision:'apply'}})).statusCode,401);
  assert.equal((await app.inject({url,method,headers,payload:{decision:'apply',actorId:randomUUID()}})).statusCode,400);
  const response=await app.inject({url,method,headers,payload:{decision:'discard'}});
  assert.equal(response.statusCode,200);
  assert.equal(response.headers['cache-control'],'private, no-store');
  assert.deepEqual(calls,[[actor,conversationId,requestId,'discard',[]]]);
});

// Fake database for lead proposals: catalog options, existing clients and leads by CPF.
function leadDatabase({clients=[],leads={}}={}){
  const ids={unit:randomUUID(),pending:randomUUID(),type:randomUUID(),city:randomUUID()};
  const catalog=[['unit',ids.unit,'Unidade Fictícia'],['situation',ids.pending,'Pendente'],['matter_type',ids.type,'Aposentadoria por idade'],
    ['matter_type',randomUUID(),'Auxílio-doença'],['city',ids.city,'Cidade Fictícia - MG']].map(([field,value,label])=>({field,value,label}));
  const query=async(sql,params)=>{
    if(sql.includes('lead_options')&&sql.includes('lower(label)=lower'))return {rows:catalog.filter(item=>item.field===params[0]&&item.label.toLowerCase()===params[1].toLowerCase())};
    if(sql.includes('lead_options')&&sql.includes('ILIKE')){const term=params[1].slice(1,-1).toLowerCase();return {rows:catalog.filter(item=>item.field===params[0]&&item.label.toLowerCase().includes(term))};}
    if(sql.includes('clients_overview'))return {rows:params[0].filter(cpf=>clients.includes(cpf)).map(document=>({document}))};
    if(sql.includes('leads_overview'))return {rows:params[0].filter(cpf=>leads[cpf]).map(cpf=>({cpf,total:leads[cpf]}))};
    throw new Error('unexpected_query: '+sql);
  };
  return {ids,db:{query}};
}
const lead=(name,cpf,extra=[])=>({fields:[{field:'name',value:name},{field:'cpf',value:cpf},...extra]});

test('lote de leads: canal obrigatório, padrões, bloqueio de cliente existente e aviso de CPF repetido',async()=>{
  const {ids,db}=leadDatabase({clients:['22222222222'],leads:{'11111111111':2}});
  const adapter=leadRecordAdapter({id:ids.unit,name:'Unidade Fictícia'});
  const base={operation:'create',shared:[{field:'matter_type',value:'aposentadoria'}],leads:[lead('Ana Fictícia','111.111.111-11'),lead('Bruno Fictício','222.222.222-22'),lead('Carla Fictícia','333.333.333-33',[{field:'city',value:'Cidade Fictícia - MG'}])]};
  assert.match((await adapter.prepare(db,{...base,channel:null})).clarification,/Comercial externo ou do Comercial online/);
  const proposal=await adapter.prepare(db,{...base,channel:'online'});
  const {change,data}=proposal;
  assert.equal(change.entity,'lead');
  assert.equal(change.title,'3 leads');
  assert.deepEqual(change.details.map(item=>item.label),['Canal','Tipo de ação','Situação','Unidade']);
  assert.equal(change.details.find(item=>item.label==='Situação').value,'Pendente');
  const [ana,bruno,carla]=change.items;
  assert.match(ana.notice,/2 leads/);
  assert.match(bruno.blocked,/Já é cliente/);
  assert.equal(carla.blocked,null);
  assert.equal(carla.details.find(item=>item.label==='Cidade').value,'Cidade Fictícia - MG');
  assert.equal(data.items[1].values,null);
  assert.equal(data.items[0].values.cpf,'11111111111');
  assert.equal(data.items[0].values.situation_id,ids.pending);
  assert.equal(data.items[0].values.matter_type_id,ids.type);
  assert.equal(JSON.stringify(change).includes(ids.unit),false);
});

test('lote de leads: tipo de ação ambíguo ou ausente bloqueia só o item; sem nenhum válido, pede esclarecimento',async()=>{
  const {ids,db}=leadDatabase();
  const adapter=leadRecordAdapter({id:ids.unit,name:'Unidade Fictícia'});
  const proposal=await adapter.prepare(db,{operation:'create',channel:'external',shared:[],leads:[
    lead('Ana Fictícia','11111111111',[{field:'matter_type',value:'Auxílio-doença'}]),lead('Bruno Fictício','22222222222'),lead('Carla Fictícia','1234',[{field:'matter_type',value:'Auxílio-doença'}])]});
  assert.equal(proposal.change.items[0].blocked,null);
  assert.match(proposal.change.items[1].blocked,/tipo de ação/);
  assert.match(proposal.change.items[2].blocked,/CPF inválido/);
  const none=await adapter.prepare(db,{operation:'create',channel:'external',shared:[],leads:[lead('Bruno Fictício','22222222222')]});
  assert.match(none.clarification,/Nenhum lead pode ser criado/);
  assert.equal(LeadRecordRequest.safeParse({operation:'create',channel:'external',shared:[],leads:[{fields:[{field:'channel',value:'online'}]}]}).success,false);
});

test('aplicação do lote grava cada lead em savepoint próprio e devolve o resultado de cada item',async()=>{
  const values={name:'Ana Fictícia',cpf:'11111111111',phone:null,address:null,neighborhood:null,city_id:null,city_name:null,unit_id:randomUUID(),
    matter_type_id:randomUUID(),situation_id:randomUUID(),guide_id:null,origin_id:null,notes:null};
  const data={channel:'external',items:[{key:'1',values},{key:'2',values:{...values,cpf:'22222222222'}},{key:'3',values:null},{key:'4',values:{...values,cpf:'44444444444'}}]};
  const statements=[];
  const db={query:async(sql,params)=>{
    statements.push(sql.split(' (')[0]);
    if(sql.startsWith('INSERT')&&params.includes('22222222222'))throw Object.assign(new Error('lead_client_exists'),{code:'23505'});
    return {rows:[],rowCount:1};
  }};
  const outcomes=await leadRecordAdapter().apply(db,'create',data,['4']);
  assert.deepEqual(outcomes,[{key:'1',result:'applied',error:null},{key:'2',result:'failed',error:'Já é cliente: o cadastro completo está na página Clientes.'},{key:'4',result:'skipped',error:null}]);
  assert.deepEqual(statements,['SAVEPOINT lead_item','INSERT INTO customers.leads','RELEASE SAVEPOINT lead_item','SAVEPOINT lead_item','INSERT INTO customers.leads','ROLLBACK TO SAVEPOINT lead_item']);
  await assert.rejects(leadRecordAdapter().apply(db,'create',data,['1','2','4']),{code:'invalid_request'});
  await assert.rejects(leadRecordAdapter().apply({query:async sql=>{if(sql.startsWith('INSERT'))throw Object.assign(new Error('x'),{code:'42501'});return {rows:[]};}},'create',data,[]),{code:'42501'});
});

test('o subagente oferece clientes e leads no mesmo formato estruturado e guarda a proposta do lote',async()=>{
  const {ids,db}=leadDatabase();
  const scope={actor,conversationId,requestId,signal:new AbortController().signal,authorize:async()=>{}};
  const original='cadastra no externo: ana ficticia cpf 111.111.111-11 e bruno ficticio 22222222222, aposentadoria por idade';
  const turn=new RecordManagementTurn({prepare:async(_owner,adapter,request)=>adapter.prepare(db,request)},scope,original,'Planilha: A2: Ana Fictícia | B2: 111.111.111-11');
  const request={operation:'create',channel:'external',shared:[{field:'matter_type',value:'Aposentadoria por idade'}],leads:[lead('Ana Fictícia','11111111111'),lead('Bruno Fictício','22222222222')]};
  let calls=0;
  const provider={respond:async call=>{
    zodTextFormat(call.schema,call.schemaName);
    // The person's own text reaches the subagent, with room for a whole list in one structured call.
    assert.equal(JSON.parse(call.input[0].content).toolContext.originalMessage,original);
    assert.match(JSON.parse(call.input[0].content).toolContext.attachments,/A2: Ana Fictícia/);
    assert.ok(call.maxOutputTokens>=16000);
    const output=++calls===1?{kind:'tools',text:'',toolCalls:[{toolId:'prepare_lead_change',request}],sourceIds:[]}:{kind:'result',text:'Pronto.',toolCalls:[],sourceIds:['records:lead']};
    assert.equal(call.schema.safeParse(output).success,true);
    return {text:JSON.stringify(output),model:'synthetic',inputTokens:1,outputTokens:1};
  }};
  await turn.agent(provider,[clientRecordAdapter(),leadRecordAdapter({id:ids.unit,name:'Unidade Fictícia'})]).run('Crie os dois leads.');
  const presented=turn.complete({text:'x',reply:{kind:'reply',text:'x'}});
  assert.equal(presented.reply.recordChange.items.length,2);
  assert.equal(presented.text,'Preparei 2 leads para revisão.');
});
