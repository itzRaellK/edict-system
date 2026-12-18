import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {zodTextFormat} from 'openai/helpers/zod';
import {generatePleading,pendingItems} from '../dist/pleadings/generation.js';
import {fixedTexts} from '../dist/pleadings/blocks.js';
import {renderPleading} from '../dist/pleadings/docx.js';
import {loasCase} from './fixtures/pleading-case.mjs';

const folder=new URL('../../docs/pleadings/peticao-inicial/',import.meta.url);
const prompts=await Promise.all(['prompt.md','previdenciario/prompt.md','previdenciario/loas-deficiente.md'].map(path=>readFile(new URL(path,folder),'utf8')));
const e=(block,...sources)=>({block,sources:sources.map(([document,page])=>({document,page}))});
const p=text=>({type:'paragraph',text});
const draft=()=>({address:'JUÍZO',city:'Governador Valadares/MG',notes:['Pedir notas dos medicamentos.'],attachments:[],
  body:[e(p('MARIA FICTÍCIA DA SILVA, brasileira'),[1,1]),e({type:'fixed',name:'gratuidade',values:[]}),e(p('Requereu em 10/03/2026.'),[5,1])]});
const keep={address:null,city:null,changes:[],notes:['Pedir notas dos medicamentos.']};
const fake=(...answers)=>{const calls=[];return {calls,respond:async call=>{calls.push(call);const value=answers.shift();
  return {text:typeof value==='string'?value:JSON.stringify(value),model:'fake',inputTokens:1,outputTokens:1};}};};
const run=provider=>generatePleading(provider,prompts,loasCase,AbortSignal.timeout(5000));

test('the prompts of the three layers have valid fixed passages and no repeated name',()=>{
  assert.deepEqual([...fixedTexts(...prompts).keys()],['gratuidade','tutela','autenticidade','inss','honorarios','direito_loas']);
});
test('a more specific prompt may redefine a fixed passage, but not twice in the same prompt',()=>{
  const one='[[texto: a]]\ngeral\n[[fim]]',two='[[texto: a]]\ntema\n[[fim]]';
  assert.deepEqual(fixedTexts(one,two).get('a'),['tema']);
  assert.throws(()=>fixedTexts(one+two),{code:'pleading_fixed_text_invalid'});
});
test('writes, reviews and reaches the DOCX with the party in bold capitals',async()=>{
  const provider=fake(draft(),keep),result=await run(provider);
  assert.equal(provider.calls.length,2);assert.equal(result.usage.length,2);
  assert.ok(provider.calls.every(call=>prompts.every(prompt=>call.instructions.includes(prompt.trim()))));
  assert.equal(result.content.place,'Governador Valadares/MG, data da assinatura eletrônica.');
  assert.equal(result.content.body.length,4);
  await renderPleading(await readFile(new URL('base.docx',folder)),result.content);
});
test('the schemas fit structured outputs',async()=>{
  const provider=fake(draft(),keep);await run(provider);
  for(const call of provider.calls)assert.doesNotMatch(JSON.stringify(zodTextFormat(call.schema,call.schemaName)),/"oneOf"/);
});
test('the review replaces, removes and inserts by the original numbers',async()=>{
  const result=await run(fake(draft(),{...keep,city:'Ipatinga/MG',changes:[
    {region:'body',index:3,action:'replace',entry:e(p('Corrigido.')),reason:'data'},
    {region:'body',index:1,action:'insert_after',entry:e(p('Novo.')),reason:'faltava'},
    {region:'body',index:2,action:'remove',entry:null,reason:'sobra'}]}));
  assert.deepEqual(result.draft.body.map(item=>item.block.text),['MARIA FICTÍCIA DA SILVA, brasileira','Novo.','Corrigido.']);
  assert.match(result.content.place,/^Ipatinga/);
});
test('an answer outside the contract gets one correction, then fails',async()=>{
  const wrong=draft();wrong.body[0].sources=[{document:99,page:null}];
  const provider=fake(wrong,draft(),keep);await run(provider);
  assert.match(provider.calls[1].input[0].content,/recusada: pleading_source_invalid \(document 99/);
  await assert.rejects(run(fake(wrong,wrong)),{code:'pleading_source_invalid'});
  await assert.rejects(run(fake('não é JSON','{}')),{code:'invalid_model_response'});
  const change={region:'body',index:9,action:'remove',entry:null,reason:'x'};
  await assert.rejects(run(fake(draft(),{...keep,changes:[change]},{...keep,changes:[change]})),{code:'pleading_review_invalid'});
});
test('dates, amounts and benefit numbers without evidence become pending items',()=>{
  const value=draft();value.body.push(e(p('DER 11/03/2026, NB 700.000.000-1, R$ 650,00 e R$ 99,00. [A conferir: agência]')));
  assert.deepEqual(pendingItems(value,loasCase),[
    {description:'agência',origin:'text'},
    {description:'11/03/2026 não aparece nos documentos do caso',origin:'unsupported'},
    {description:'R$ 99,00 não aparece nos documentos do caso',origin:'unsupported'},
    {description:'Pedir notas dos medicamentos.',origin:'note'}]);
});
