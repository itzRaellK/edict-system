import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {zodTextFormat} from 'openai/helpers/zod';
import {RecordManagementTurn} from '../dist/agents/record-management.js';
import {clientRecordAdapter} from '../dist/client-records.js';
import {LeadRecordRequest,leadDefinition,leadRecordAdapter} from '../dist/lead-records.js';
import {contractAdapter} from '../dist/record-contract.js';

const actor={id:randomUUID(),authId:randomUUID(),name:'Pessoa de Teste'};
const conversationId=randomUUID(),requestId=randomUUID();
const plain=text=>text.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const f=(field,value)=>({field,value});
const lead=(name,cpf,extra=[])=>({target:null,fields:[f('name',name),f('cpf',cpf),...extra]});

/** Fake database for the contract: catalog options, existing leads (overview + details), clients and the writes. */
function database({clients=[],leads=[]}={}){
  const ids={unit:randomUUID(),pending:randomUUID(),analysis:randomUUID(),type:randomUUID(),temporary:randomUUID(),city:randomUUID()};
  const catalog=[['unit',ids.unit,'Unidade Fictícia'],['situation',ids.pending,'Pendente'],['situation',ids.analysis,'Em análise'],
    ['matter_type',ids.type,'Aposentadoria por idade'],['matter_type',randomUUID(),'Aposentadoria por incapacidade permanente'],
    ['matter_type',ids.temporary,'Auxílio por incapacidade temporária'],['matter_type',randomUUID(),'Benefício de Prestação Continuada (BPC/LOAS)'],
    ['city',ids.city,'Cidade Fictícia - MG']].map(([field,value,label])=>({field,value,label}));
  const statements=[],catalogQueries=[];let refuse=null;
  const query=async(sql,params=[])=>{
    if(sql.includes('lead_options')){
      catalogQueries.push(sql);
      if(sql.includes("WHERE field='matter_type'"))return {rows:catalog.filter(option=>option.field==='matter_type')};
      const [fields,patterns,written]=params,partial=sql.includes(' ~ ');
      return {rows:fields.flatMap((field,index)=>catalog.filter(item=>item.field===field&&(partial?new RegExp(plain(patterns[index]).replace(/\\m/g,'\\b')).test(plain(item.label)):plain(item.label)===plain(patterns[index])))
        .map(item=>({field,term:written[index],value:item.value,label:item.label})))};
    }
    if(sql.includes('unnest($1::text[],$2::text[],$3::text[]) AS t(key,kind,value)')){
      const [keys,kinds,values]=params;
      return {rows:keys.flatMap((key,index)=>leads.filter(row=>kinds[index]==='id'?row.id===values[index]:kinds[index]==='document'?row.document===values[index]:plain(row.name)===plain(values[index])).map(row=>({key,...row})))};
    }
    if(sql.includes('clients_overview'))return {rows:params[0].filter(cpf=>clients.includes(cpf)).map(document=>({document}))};
    if(sql.includes('leads_overview'))return {rows:leads.filter(row=>params[0].includes(row.document)).map(row=>({cpf:row.document,id:row.id}))};
    statements.push(sql.replace(/\s+/g,' ').split(' FROM')[0].split(' SET')[0].split(' USING')[0].split(' (')[0]);
    if(refuse&&/^(INSERT|UPDATE|DELETE)/.test(sql)&&refuse(sql,params))throw Object.assign(new Error('lead_client_exists'),{code:'23505'});
    if(/^INSERT/.test(sql))return {rows:JSON.parse(params[0]).map(()=>({id:randomUUID()}))};
    if(/^(UPDATE|DELETE)/.test(sql))return {rows:JSON.parse(params[0]).filter(row=>leads.some(lead=>lead.id===row.id&&lead.revision===row.revision)).map(row=>({key:row.key}))};
    return {rows:[]};
  };
  return {ids,statements,catalogQueries,refuse:fn=>{refuse=fn;},db:{query}};
}
const existing=(name,document,extra={})=>({id:randomUUID(),name,document,status:'active',revision:'2026-12-08 12:00:00.000001+00',
  fields:{phone:'33988112041',notes:'Anotação antiga',cpf:document},labels:{situation:'Pendente',city:null},...extra});

test('criar: Comercial informado pela pessoa, padrões, cliente existente bloqueado e CPF repetido como aviso',async()=>{
  const {ids,db,catalogQueries}=database({clients:['22222222222'],leads:[existing('Outro','11111111111'),existing('Mais um','11111111111')]});
  const adapter=leadRecordAdapter({id:ids.unit,name:'Unidade Fictícia'});
  const base={operation:'create',shared:[f('matter_type','aposentadoria idade')],items:[lead('Ana Fictícia','111.111.111-11'),lead('Bruno Fictício','222.222.222-22'),lead('Carla Fictícia','333.333.333-33',[f('city','cidade ficticia - mg')])]};
  assert.match((await adapter.prepare(db,base)).clarification,/Comercial externo ou Comercial online/);
  assert.ok(catalogQueries.length<=2);
  catalogQueries.length=0;
  const {change,data}=await adapter.prepare(db,{...base,shared:[...base.shared,f('channel','externo')]});
  assert.equal(change.title,'3 leads');
  assert.deepEqual(change.details.map(item=>item.label),['Comercial','Unidade','Tipo de processo','Situação']);
  const [ana,bruno,carla]=change.items;
  assert.match(ana.notice,/2 leads/);
  assert.match(bruno.blocked,/Já é cliente/);
  assert.equal(carla.details.find(item=>item.label==='Cidade').value,'Cidade Fictícia - MG');
  assert.equal(data.items[1].values,null);
  assert.deepEqual({channel:data.items[0].values.channel,cpf:data.items[0].values.cpf,situation:data.items[0].values.situation_id,type:data.items[0].values.matter_type_id},
    {channel:'external',cpf:'11111111111',situation:ids.pending,type:ids.type});
  assert.equal(JSON.stringify(change).includes(ids.unit),false);
  assert.ok(catalogQueries.length<=2);
});

test('a criação reúne pendências de uma vez e lê as obrigações da definição atual',async()=>{
  const {ids,db,statements}=database();
  const unit={id:ids.unit,name:'Unidade Fictícia'};
  const definition=leadDefinition(unit);
  const request={operation:'create',shared:[f('matter_type','Benefício fictício')],items:[lead('Ana Fictícia','123')]};
  const first=await contractAdapter(definition).prepare(db,request);
  assert.match(first.clarification,/Comercial externo ou Comercial online/);
  assert.doesNotMatch(first.clarification,/\bcanal\b/i);
  assert.match(first.clarification,/Tipo de processo “Benefício fictício” não encontrado/);
  assert.match(first.clarification,/CPF inválido/);
  assert.doesNotMatch(first.clarification,/Unidade|Situação/);

  const complete={operation:'create',shared:[f('matter_type','Aposentadoria por idade'),f('channel','externo')],items:[lead('Ana Fictícia','11111111111')]};
  const phone=definition.fields.find(field=>field.key==='phone');
  phone.required=true;
  const changed=contractAdapter(definition);
  assert.match(changed.proposalDescription,/phone \(Telefone\)/);
  assert.match((await changed.prepare(db,complete)).clarification,/Informe Telefone/);
  phone.required=false;
  const restored=contractAdapter(definition);
  assert.doesNotMatch(restored.proposalDescription,/phone \(Telefone\)/);
  assert.equal((await restored.prepare(db,complete)).change.items.length,1);
  assert.deepEqual(statements,[]);
});

test('lead resolve o tipo pela fala e oferece tipos reais do cadastro quando a escolha está incerta',async()=>{
  const {ids,db,statements}=database();
  const adapter=leadRecordAdapter({id:ids.unit,name:'Unidade Fictícia'});
  const prepare=(type,{commercial=true}={})=>adapter.prepare(db,{operation:'create',shared:[],
    items:[lead('Ana Fictícia','11111111111',[f('matter_type',type),...(commercial?[f('channel','externo')]:[])])]});

  const missing=await prepare('auxilio temporario por incapacidade',{commercial:false});
  assert.match(missing.clarification,/Comercial externo ou Comercial online/);
  assert.doesNotMatch(missing.clarification,/Tipo de processo/);
  const {change,data}=await prepare('auxilio temporario por incapacidade');
  assert.equal(data.items[0].values.matter_type_id,ids.temporary);
  assert.deepEqual(change.items[0].details.find(detail=>detail.label==='Tipo de processo'),
    {label:'Tipo de processo',value:'Auxílio por incapacidade temporária'});

  const ambiguous=await prepare('incapacidade');
  assert.match(ambiguous.clarification,/Aposentadoria por incapacidade permanente.*Auxílio por incapacidade temporária/);
  const approximate=await prepare('loas deficiente');
  assert.match(approximate.clarification,/Opções cadastradas: Benefício de Prestação Continuada \(BPC\/LOAS\)\./);
  assert.equal(approximate.change,undefined);
  assert.deepEqual(statements,[]);
});

test('atualizar mostra antes e depois, recusa campo só de criação e só grava o que mudou',async()=>{
  const geraldo=existing('Geraldo Fictício','90123456010');
  const {db,statements}=database({leads:[geraldo]});
  const adapter=leadRecordAdapter();
  const {change,data}=await adapter.prepare(db,{operation:'update',shared:[],items:[{target:{by:'name',value:'geraldo ficticio'},fields:[f('phone','33 91111-2222'),f('situation','em analise'),f('notes',null)]}]});
  assert.deepEqual(change.items[0].details.map(item=>item.label+': '+item.value),
    ['CPF: 901.234.560-10','Telefone: (33) 98811-2041 → (33) 91111-2222','Situação: Pendente → Em análise','Anotações: Anotação antiga → Remover']);
  assert.deepEqual(Object.keys(data.items[0].values).sort(),['notes','phone','situation_id']);
  assert.equal(data.items[0].revision,geraldo.revision);
  assert.match((await adapter.prepare(db,{operation:'update',shared:[],items:[{target:{by:'id',value:geraldo.id},fields:[f('channel','online')]}]})).clarification,/não pode ser alterado depois de criado/);
  const outcomes=await adapter.apply(db,'update',data,[]);
  assert.deepEqual(outcomes,[{key:'1',result:'applied',error:null}]);
  assert.deepEqual(statements,['SAVEPOINT record_batch','UPDATE customers.leads t','RELEASE SAVEPOINT record_batch']);
});

test('inativar, reativar e excluir: alvo inequívoco, estado conferido e versão da proposta',async()=>{
  const ana=existing('Ana Fictícia','11111111111'),inactive=existing('Bia Fictícia','22222222222',{status:'inactive'});
  const twins=[existing('Caio Fictício','33333333333'),existing('Caio Fictício','44444444444')];
  const {db}=database({leads:[ana,inactive,...twins]});
  const adapter=leadRecordAdapter();
  const inactivate=await adapter.prepare(db,{operation:'inactivate',shared:[],items:[{target:{by:'document',value:'111.111.111-11'},fields:[]},{target:{by:'name',value:'Bia Fictícia'},fields:[]},{target:{by:'name',value:'Caio Fictício'},fields:[]}]});
  assert.equal(inactivate.change.items[0].blocked,null);
  assert.equal(inactivate.change.items[1].blocked,'Já está inativo.');
  assert.match(inactivate.change.items[2].blocked,/Há 2 cadastros correspondentes/);
  assert.match((await adapter.prepare(db,{operation:'reactivate',shared:[],items:[{target:{by:'id',value:ana.id},fields:[]}]})).clarification,/Já está ativo/);
  assert.match((await adapter.prepare(db,{operation:'delete',shared:[],items:[{target:{by:'id',value:ana.id},fields:[f('notes','x')]}]})).clarification,/os campos não mudam/);
  const remove=await adapter.prepare(db,{operation:'delete',shared:[],items:[{target:{by:'id',value:ana.id},fields:[]},{target:{by:'name',value:'Ninguém'},fields:[]}]});
  assert.match(remove.change.items[1].blocked,/Não encontrei/);
  // A record changed after the proposal is left out.
  const stale={...remove.data,items:remove.data.items.map(item=>item.id?{...item,revision:'2026-12-08 13:00:00+00'}:item)};
  assert.deepEqual(await adapter.apply(db,'delete',stale,[]),[{key:'1',result:'failed',error:'O cadastro mudou desde a proposta; peça uma nova.'}]);
});

test('gravação do lote: uma instrução; com recusa, um savepoint por item; itens retirados ficam fora',async()=>{
  const {db,statements,refuse}=database();
  const values=cpf=>({channel:'external',name:'Pessoa',cpf,unit_id:randomUUID(),matter_type_id:randomUUID(),situation_id:randomUUID()});
  const data={operation:'create',items:[{key:'1',values:values('11111111111'),id:null,revision:null},{key:'2',values:values('22222222222'),id:null,revision:null},
    {key:'3',values:null,id:null,revision:null},{key:'4',values:values('44444444444'),id:null,revision:null}]};
  assert.deepEqual((await leadRecordAdapter().apply(db,'create',data,[])).map(item=>item.result),['applied','applied','applied']);
  assert.deepEqual(statements.splice(0),['SAVEPOINT record_batch','INSERT INTO customers.leads','RELEASE SAVEPOINT record_batch']);
  refuse((_sql,params)=>params[0].includes('22222222222'));
  const outcomes=await leadRecordAdapter().apply(db,'create',data,['4']);
  assert.deepEqual(outcomes,[{key:'1',result:'applied',error:null},{key:'2',result:'failed',error:'Já é cliente: o cadastro completo está na página Clientes.'},{key:'4',result:'skipped',error:null}]);
  assert.deepEqual(statements,['SAVEPOINT record_batch','INSERT INTO customers.leads','ROLLBACK TO SAVEPOINT record_batch',
    'SAVEPOINT record_item','INSERT INTO customers.leads','RELEASE SAVEPOINT record_item','SAVEPOINT record_item','INSERT INTO customers.leads','ROLLBACK TO SAVEPOINT record_item']);
  await assert.rejects(leadRecordAdapter().apply(db,'create',data,['1','2','4']),{code:'invalid_request'});
  await assert.rejects(leadRecordAdapter().apply(db,'update',data,[]),{code:'invalid_record_proposal'});
});

test('o pedido do contrato é estruturado para o modelo e não aceita campos fora da definição',()=>{
  assert.equal(LeadRecordRequest.safeParse({operation:'create',shared:[],items:[{target:null,fields:[f('lead_id',randomUUID())]}]}).success,false);
  assert.equal(LeadRecordRequest.safeParse({operation:'archive',shared:[],items:[{target:null,fields:[]}]}).success,false);
});

test('o subagente consulta, propõe e encerra com a proposta, sem outra rodada do modelo',async()=>{
  const geraldo=existing('Geraldo Fictício','90123456010');
  const {db}=database({leads:[geraldo]});
  const scope={actor,conversationId,requestId,signal:AbortSignal.timeout(10000),authorize:async()=>{}};
  const original='inativa o lead do geraldo';
  const turn=new RecordManagementTurn({prepare:async(_owner,adapter,request)=>adapter.prepare(db,request)},scope,original);
  let searched=0;const calls=[];
  const search={id:'record_search',kind:'tool',description:'Consulta',requestSchema:(await import('../dist/record-search.js')).RecordSearchRequest,
    run:async()=>{searched++;return {specialistId:'record_search',text:JSON.stringify({leads:{total:1,items:[{ref:geraldo.id,nome:geraldo.name}]}}),sources:[{id:'records:lead',label:'Cadastro de leads'}]};}};
  const provider={respond:async call=>{
    zodTextFormat(call.schema,call.schemaName);
    assert.equal(JSON.parse(call.input[0].content).toolContext.originalMessage,original);
    calls.push(call.schemaName);
    const output=calls.length===1?{kind:'tools',text:'',toolCalls:[{toolId:'record_search',request:{entity:'lead',query:'geraldo',channel:null}}],sourceIds:[]}:
      {kind:'tools',text:'',toolCalls:[{toolId:'prepare_lead_change',request:{operation:'inactivate',shared:[],items:[{target:{by:'id',value:geraldo.id},fields:[]}]}}],sourceIds:['records:lead']};
    assert.equal(call.schema.safeParse(output).success,true);
    return {text:JSON.stringify(output),model:'synthetic',inputTokens:1,outputTokens:1};
  }};
  const result=await turn.agent(provider,[clientRecordAdapter(),leadRecordAdapter()],[search]).run('Inativar o lead Geraldo.');
  assert.equal(searched,1);
  assert.equal(calls.length,2);
  assert.equal(result.final,true);
  const presented=turn.complete({text:'x',reply:{kind:'reply',text:'x'}});
  assert.equal(presented.reply.recordChange.operation,'inactivate');
  assert.equal(presented.text,'Preparei a inativação do lead para revisão.');
});

test('a Sophia encerra com o cartão, sem chamada de resposta final',async()=>{
  const {sophiaFlow}=await import('../dist/agents/flows.js');
  const {ids,db}=database();
  const scope={actor,conversationId,requestId,signal:AbortSignal.timeout(10000),authorize:async()=>{}};
  const turn=new RecordManagementTurn({prepare:async(_owner,adapter,request)=>adapter.prepare(db,request)},scope,'cadastra a ana no externo');
  const request={operation:'create',shared:[f('channel','external'),f('matter_type','Aposentadoria por idade')],items:[lead('Ana Fictícia','11111111111')]};
  const calls=[];
  const provider={respond:async call=>{
    calls.push(call.schemaName);
    const output=call.schemaName==='sophia_response'?{kind:'delegate',text:'',delegations:[{specialistId:'record_management',request:'Criar o lead da Ana no externo.'}],sourceIds:[],handoff:null}:
      {kind:'tools',text:'',toolCalls:[{toolId:'prepare_lead_change',request}],sourceIds:[]};
    return {text:JSON.stringify(output),model:'synthetic',inputTokens:1,outputTokens:1};
  }};
  const message={id:randomUUID(),requestId,turn:1,role:'user',text:'cadastra a ana no externo',createdAt:new Date().toISOString(),reply:null};
  const result=await sophiaFlow(provider).run({...scope,input:{message:message.text,conversationId,requestId},context:{summary:'',summarizedThroughTurn:0,messages:[message]},
    specialists:[turn.agent(provider,[leadRecordAdapter({id:ids.unit,name:'Unidade Fictícia'})])],saveSummary:async()=>{}});
  assert.deepEqual(calls,['sophia_response','subagent_result']);
  assert.equal(result.reply.sources[0].id,'records:lead');
  assert.equal(turn.complete(result).reply.recordChange.items.length,1);
});

test('lead sem canal: a pergunta volta para a Sophia sem outra chamada do agente, e ela escreve a resposta',async()=>{
  const {sophiaFlow}=await import('../dist/agents/flows.js');
  const {ids,db}=database();
  const scope={actor,conversationId,requestId,signal:AbortSignal.timeout(10000),authorize:async()=>{}};
  const turn=new RecordManagementTurn({prepare:async(_owner,adapter,request)=>adapter.prepare(db,request)},scope,'cadastra a ana');
  const request={operation:'create',shared:[f('matter_type','Aposentadoria por idade')],items:[lead('Ana Fictícia','11111111111')]};
  const calls=[];let delegated=false;
  const provider={respond:async call=>{
    calls.push(call.schemaName);
    const output=call.schemaName==='subagent_result'?{kind:'tools',text:'',toolCalls:[{toolId:'prepare_lead_change',request}],sourceIds:[]}
      :!delegated?(delegated=true,{kind:'delegate',text:'',delegations:[{specialistId:'record_management',request:'Criar o lead da Ana.'}],sourceIds:[],handoff:null})
      :{kind:'reply',text:'É do Comercial externo ou do Comercial online?',delegations:[],sourceIds:['records:lead'],handoff:null};
    return {text:JSON.stringify(output),model:'synthetic',inputTokens:1,outputTokens:1};
  }};
  const message={id:randomUUID(),requestId,turn:1,role:'user',text:'cadastra a ana',createdAt:new Date().toISOString(),reply:null};
  const specialist=turn.agent(provider,[leadRecordAdapter({id:ids.unit,name:'Unidade Fictícia'})]);
  const alone=await specialist.run('Criar o lead da Ana.');
  assert.equal(alone.status,'clarification');
  assert.match(alone.text,/Comercial externo ou Comercial online/);
  assert.equal(alone.final,undefined);
  calls.length=0;
  const result=await sophiaFlow(provider).run({...scope,input:{message:message.text,conversationId,requestId},context:{summary:'',summarizedThroughTurn:0,messages:[message]},
    specialists:[specialist],saveSummary:async()=>{}});
  assert.deepEqual(calls,['sophia_response','subagent_result','sophia_response']);
  assert.equal(result.reply.text,'É do Comercial externo ou do Comercial online?');
  assert.equal(turn.complete(result).reply.recordChange,undefined);
});

test('pedido no formato errado é pergunta para o agente: ele tem a rodada de correção, e repetir igual encerra sem falhar',async()=>{
  const {ids,db}=database();
  const scope={actor,conversationId,requestId,signal:AbortSignal.timeout(10000),authorize:async()=>{}};
  let prepared=0;
  const turn=new RecordManagementTurn({prepare:async(_owner,adapter,request)=>{prepared++;return adapter.prepare(db,request);}},scope,'cadastra a ana');
  const wrong={operation:'create',shared:[],items:[{target:{by:'id',value:randomUUID()},fields:[f('name','Ana Fictícia')]}]};
  assert.equal((await leadRecordAdapter({id:ids.unit,name:'Unidade Fictícia'}).prepare(db,wrong)).for,undefined);
  let models=0;
  const provider={respond:async()=>{models++;return {text:JSON.stringify({kind:'tools',text:'',toolCalls:[{toolId:'prepare_lead_change',request:wrong}],sourceIds:[]}),model:'synthetic',inputTokens:1,outputTokens:1};}};
  const result=await turn.agent(provider,[leadRecordAdapter({id:ids.unit,name:'Unidade Fictícia'})]).run('Criar o lead da Ana.');
  assert.equal(models,2);
  assert.equal(prepared,1);
  assert.equal(result.status,'clarification');
  assert.match(result.text,/cadastro de referência/);
});
