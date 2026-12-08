import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {zodTextFormat} from 'openai/helpers/zod';
import {RecordManagementTurn} from '../dist/agents/record-management.js';
import {ClientRecordRequest,clientRecordAdapter} from '../dist/client-records.js';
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
