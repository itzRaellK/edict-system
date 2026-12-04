import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {documentQualityAgent} from '../dist/agents/document-quality.js';
import {executeWorkflowStep} from '../dist/workflow-context.js';

test('workflow keeps concise observations and passes them to the next step without storing the report',async()=>{
  const executionId=randomUUID(),documentId=randomUUID(),stepId=randomUUID(),sourceId='document:'+documentId;
  const bytes=Buffer.from([137,80,78,71,13,10,26,10]);
  const scope={actor:{id:randomUUID(),authId:randomUUID()},requestId:stepId,
    signal:AbortSignal.timeout(10000),authorize:async()=>{}};
  let snapshot={executionId,contributions:[]},writes=0,providerCalls=0;
  const store={read:async()=>snapshot,append:async(_actor,context,contribution)=>{
    assert.equal(context,snapshot);
    assert.deepEqual(Object.keys(contribution).sort(),['agentId','items','stepId']);
    assert.equal(JSON.stringify(contribution).includes('original.png'),false);
    writes++;
    snapshot={...context,contributions:[...context.contributions,contribution]};
    return snapshot;
  }};
  const provider={respond:async()=>{
    providerCalls++;
    return {model:'synthetic',inputTokens:12,outputTokens:3,text:JSON.stringify({pages:[{
      page:1,type:'Conta de luz',identification:'Emissão em novembro.',
      findings:[{kind:'cropped',detail:'O endereço ficou cortado.'}],rotationCorrection:0,
    }]})};
  }};
  const reference={id:sourceId,label:'original.png'};
  const agent=documentQualityAgent(provider,scope,[reference],async()=>({
    id:documentId,name:reference.label,sha256:'a'.repeat(64),mimeType:'image/png',bytes,
  }));
  const step={executionId,stepId,objective:JSON.stringify({documentId})};
  const first=await executeWorkflowStep(store,scope,step,()=>agent);
  assert.match(first.result.text,/original.png/);
  assert.deepEqual(first.context.contributions[0].items.map(item=>item.kind),['finding','fact']);
  assert.ok(first.context.contributions[0].items.every(item=>item.source.id===sourceId&&item.source.page===1&&item.source.sha256==='a'.repeat(64)));

  await executeWorkflowStep(store,scope,{executionId,stepId:randomUUID(),objective:'Conferir o endereço'},context=>{
    assert.equal(context.contributions.length,1);
    assert.match(context.contributions[0].items[0].text,/endereço/);
    return {id:'address_check',kind:'agent',description:'Conferência',async run(){
      return {contractVersion:1,status:'completed',specialistId:'address_check',text:'Parecer temporário da segunda etapa.',
        sources:[reference],contextItems:[{kind:'pending',text:'Solicitar conta com endereço legível.',source:{id:sourceId,page:1}}]};
    }};
  });
  assert.equal(snapshot.contributions.length,2);
  assert.equal(writes,2);
  assert.equal(JSON.stringify(snapshot).includes('Parecer temporário'),false);
  const replay=await executeWorkflowStep(store,scope,step,()=>{throw new Error('duplicate_model_call');});
  assert.equal(replay.result,null);
  assert.equal(providerCalls,1);
});
