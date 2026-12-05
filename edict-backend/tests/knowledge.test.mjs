import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {KnowledgeTurn} from '../dist/agents/knowledge.js';

const actor={id:randomUUID(),authId:randomUUID(),permissions:['sophia.run','sophia.train'],isAdmin:false};
const conversationId=randomUUID();
function turn(message,options={}){
  const input={requestId:randomUUID(),conversationId,message};
  return new KnowledgeTurn({actor,input,signal:AbortSignal.timeout(10000),authorize:async()=>{},pending:null,
    memoriesEnabled:true,conversations:{},documentFacts:[],teaching:null,...options});
}
const invoke=(turn,id,value)=>turn.tools().find(tool=>tool.id===id).run(typeof value==='string'?value:JSON.stringify(value));

test('a change of scope replaces the pending proposal and does not apply the old proposal',async()=>{
  const first=turn('Lembre que eu prefiro conferência em duas etapas.');
  await invoke(first,'memory_suggestion',{scope:'personal',content:'Conferência em duas etapas.'});
  assert.equal(first.event.proposal.operation,'personal_memory');
  assert.equal(first.tools().some(tool=>tool.id==='knowledge_confirm'),false);
  const next=turn('Pode, mas como regra do escritório.',{pending:first.event.proposal});
  await invoke(next,'memory_suggestion',{scope:'organization',content:'Aplicar conferência em duas etapas.'});
  await invoke(next,'knowledge_confirm',first.event.proposal.id);
  assert.equal(next.event.kind,'proposal');
  assert.equal(next.event.proposal.operation,'publish_office_memory');
  assert.notEqual(next.event.proposal.id,first.event.proposal.id);
  const approved=turn('Manda ver.',{pending:next.event.proposal});
  await assert.rejects(invoke(approved,'knowledge_confirm',first.event.proposal.id),/knowledge_proposal_conflict/);
  await invoke(approved,'knowledge_confirm',next.event.proposal.id);
  assert.deepEqual(approved.event,{kind:'confirm',id:next.event.proposal.id});
});

test('a collaborator without training permission cannot propose office knowledge',async()=>{
  const ordinary=turn('Pode ser uma regra do escritório?',{actor:{...actor,permissions:['sophia.run']}});
  const result=await invoke(ordinary,'memory_suggestion',{scope:'organization',content:'Revisar a fonte.'});
  assert.equal(ordinary.event,undefined);
  assert.match(result.text,/permissão Treinar a Sophia/);
});

test('this refers to the selected earlier message and proposal retains the full source',async()=>{
  const messageId=randomUUID(),source={id:messageId,text:'Conferir identificação. Pedir comprovante se houver.'};
  const knowledge=turn('Transforme isso em uma habilidade.',{
    documents:{sources:async()=>[]},
    conversations:{sourceMessages:async(_actor,id,ids)=>{assert.equal(id,conversationId);assert.deepEqual(ids,[messageId]);return [source];}},
    trainings:{prepareTeaching:async(_actor,input,_docs,_signal,_authorize,messages)=>{
      assert.equal(input.message,'');assert.deepEqual(messages,[source]);
      return {name:'Conferência',content:source.text,questions:[],sources:[source],usage:[]};
    }},
  });
  await invoke(knowledge,'teaching_create',{type:'skill',documentIds:[],messageIds:[messageId],useCurrentMessage:false});
  assert.equal(knowledge.event.proposal.operation,'create_skill');
  assert.equal(knowledge.event.proposal.content,source.text);
  assert.deepEqual(knowledge.event.proposal.sources,[source]);
  const reply=knowledge.complete({text:'',model:'synthetic',inputTokens:0,outputTokens:0,reply:{}});
  assert.match(reply.text,/^Preparei a habilidade\. Ficou assim\./);
  assert.match(reply.text,/Posso salvar essa habilidade para o escritório\?$/);
  assert.doesNotMatch(reply.text,/Salvei|consolidada|rascunho/);
});
