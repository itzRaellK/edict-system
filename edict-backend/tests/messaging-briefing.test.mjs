import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {prepareMessagingBriefing} from '../dist/messaging-briefing.js';
import {Messaging} from '../dist/messaging.js';

const actor={id:'ce48d949-3b06-43b4-908e-0ee9d109ef12',authId:'bcbf9e31-b970-420f-aab9-7c431a022e24'};
const date='2026-12-15T12:00:00Z';
const context={link:'client',processes:[{id:'case',action:'Benefício por incapacidade',stage:'Perícia',activity:'Aguardando perícia',
  situation:'Em andamento',number:'1234567-89.2026.0.12.3456',updatedAt:date}],events:[
  {id:'doc',event:'document',title:'Laudo médico',occurred_at:date,body:'Aguardando leitura.',pending:null,details:{reading:'stored'}},
]};
const usage=(points)=>({text:JSON.stringify({points}),model:'fixture',inputTokens:120,outputTokens:36});

test('the briefing attributes points to records and never sends the case number',async()=>{
  const provider={respond:async call=>{
    const input=JSON.parse(call.input[0].content);
    assert.deepEqual(input.fontes.map(source=>source.title),['Benefício por incapacidade','Laudo médico']);
    assert.ok(!call.input[0].content.includes(context.processes[0].number));
    assert.equal(input.recorte_da_conversa.length,1);
    return usage([{category:'documents',text:'O laudo aguarda leitura.',refs:[2]}]);
  }};
  const events=[];
  const result=await prepareMessagingBriefing(provider,{event:async(...args)=>{events.push(args);}},actor,'request',context,[{direction:'inbound',body:'Vocês receberam o laudo?'}]);
  assert.deepEqual(result,{points:[{category:'documents',text:'O laudo aguarda leitura.',sources:[{title:'Laudo médico',date}]}]});
  assert.equal(events[0][1],'messaging.briefing_generated');
});

test('the briefing rejects references to unavailable records and skips the model with no records',async()=>{
  const provider={respond:async()=>usage([{category:'records',text:'Fonte não fornecida',refs:[99]}])};
  const audit={event:async()=>{}};
  await assert.rejects(prepareMessagingBriefing(provider,audit,actor,'request',context,[]),{code:'invalid_model_response'});
  assert.deepEqual(await prepareMessagingBriefing({respond:()=>assert.fail('unexpected model call')},audit,actor,'request',
    {link:null,processes:[],events:[]},[]),{points:[]});
});

test('Conversas lê o cadastro e a pasta da pessoa vinculada antes de a Sophia analisar as fontes',async()=>{
  const conversationId=randomUUID(),clientId=randomUUID(),documentId=randomUUID();
  const document='12345678901', name='Pessoa fictícia';
  const queries=[];
  let documents=[];
  const database={connect:async()=>({release(){},async query(sql,params){
    queries.push({sql,params});
    if(sql.includes('current_actor_id'))return {rows:[{allowed:true}]};
    if(sql==='COMMIT'||sql==='ROLLBACK')return {rows:[]};
    if(sql.includes('messaging.conversations_overview')){
      assert.deepEqual(params,[conversationId]);
      // A conversa ainda aponta para o lead convertido, e a projeção resolve o cliente.
      return {rows:[{link:'client',document,lead_id:randomUUID()}]};
    }
    if(sql.includes('customers.client_edit_details')){
      assert.deepEqual(params,[document]);
      assert.ok(sql.includes('v.document=$1'));
      return {rows:[{clients:[{id:clientId,name,document,person_type:'individual',status:'active',updated_at:date,total:1}],leads:[]}]};
    }
    if(sql.includes('context.timeline')){
      assert.deepEqual(params,[document]);
      return {rows:[{demands:[],interactions:[],documents,cases:[]}]};
    }
    if(sql.includes('messaging.messages'))return {rows:[]};
    if(sql.includes('sophia.memories_overview'))return {rows:[{content:'Confira o telefone antes de encerrar.'}]};
    assert.fail('Consulta inesperada');
  }})};
  let calls=0;
  const messaging=new Messaging(database,{respond:async call=>{
    calls++;
    const input=JSON.parse(call.input[0].content);
    assert.deepEqual(input.fontes.map(source=>source.title),['Cadastro de cliente','Identidade digitalizada']);
    assert.equal(input.fontes[1].details.leitura,'stored');
    assert.ok(!call.input[0].content.includes('123.456.789-01'));
    assert.ok(!call.input[0].content.includes(name));
    return usage([{category:'registration',text:'O cadastro de cliente está ativo.',refs:[1]}]);
  }},{event:async()=>{}});

  const onlyRegistration=await messaging.context(actor,conversationId);
  assert.equal(onlyRegistration.registration.name,name);
  assert.equal(onlyRegistration.registration.document,'123.456.789-01');
  assert.deepEqual(onlyRegistration.summary,{demand:0,interaction:0,document:0,process:0});
  assert.equal(calls,0);

  documents=[{occurred_at:date,title:'Identidade digitalizada',body:null,author:null,demands:[],
    details:{ref:documentId,reading:'stored',category:'personal'}}];
  const withDocument=await messaging.context(actor,conversationId);
  assert.equal(withDocument.summary.document,1);
  assert.equal(withDocument.events[0].id,'document:'+documentId);
  assert.equal(calls,0);
  const analysis=await messaging.briefing(actor,conversationId,randomUUID());
  assert.equal(analysis.points[0].category,'registration');
  assert.equal(calls,1);
  assert.equal(queries.filter(query=>query.sql.includes('context.timeline')).length,3);
});

test('o contexto ignora a busca de pessoas em conversa sem vínculo cadastral',async()=>{
  const conversationId=randomUUID();
  const messaging=new Messaging({connect:async()=>({release(){},async query(sql,params){
    if(sql.includes('current_actor_id'))return {rows:[{allowed:true}]};
    if(sql==='COMMIT')return {rows:[]};
    assert.match(sql,/messaging.conversations_overview/);
    assert.deepEqual(params,[conversationId]);
    return {rows:[{link:null,document:null,lead_id:null}]};
  }})});
  assert.deepEqual(await messaging.context(actor,conversationId),{link:null,registration:null,summary:null,events:[],processes:[]});
});
