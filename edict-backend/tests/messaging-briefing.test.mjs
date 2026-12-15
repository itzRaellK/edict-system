import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareMessagingBriefing} from '../dist/messaging-briefing.js';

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
