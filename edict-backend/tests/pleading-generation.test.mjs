import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {zodTextFormat} from 'openai/helpers/zod';
import {ages,chooseKnowledge,correctPleading,generatePleading,missingInformation,pendingItems,preparePleading} from '../dist/pleadings/generation.js';
import {fixedTexts} from '../dist/pleadings/blocks.js';
import {renderPleading} from '../dist/pleadings/docx.js';
import {PleadingGuide,guideText} from '../dist/pleadings/guides/contract.js';
import {pleadingGuides} from '../dist/pleadings/guides/index.js';
import {catalog,preference} from './fixtures/pleading-trainings.mjs';
import {loasCase} from './fixtures/pleading-case.mjs';

const folder=new URL('../../docs/pleadings/peticao-inicial/',import.meta.url),knowledge={guides:pleadingGuides,trainings:catalog};
const keys=pleadingGuides.flatMap(guide=>guide.information.map(item=>guide.id+'/'+item.id));
const gathered=(changes={})=>({items:keys.map(key=>({key,status:'found',value:'x',sources:[{document:1,page:1}],note:null,...changes[key]}))});
const chosen={choices:[1,2,4]}; // both guides and the preference training
const e=(block,...sources)=>({block,sources:sources.map(([document,page])=>({document,page}))});
const p=text=>({type:'paragraph',text});
const draft=()=>({address:'JUÍZO',city:'Governador Valadares/MG',notes:['Pedir notas dos medicamentos.'],attachments:[],
  body:[e(p('MARIA FICTÍCIA DA SILVA, brasileira'),[1,1]),e({type:'fixed',name:'gratuidade',values:[]}),e(p('Requereu em 10/03/2026.'),[5,1])]});
const keep={address:null,city:null,changes:[],notes:['Pedir notas dos medicamentos.']};
const fake=(...answers)=>{const calls=[];return {calls,respond:async call=>{calls.push(call);const value=answers.shift();
  return {text:typeof value==='string'?value:JSON.stringify(value),model:'fake',inputTokens:1,outputTokens:1};}};};
const signal=AbortSignal.timeout(20000);
const run=async(...answers)=>{const provider=fake(chosen,gathered(),...answers);return {...await generatePleading(provider,knowledge,loasCase,signal),provider};};

test('every guide follows the contract, with its own id and fixed passages',()=>{
  for(const guide of pleadingGuides)PleadingGuide.parse(guide);
  assert.equal(new Set(pleadingGuides.map(guide=>guide.id)).size,pleadingGuides.length);assert.equal(new Set(keys).size,keys.length);
  assert.deepEqual([...fixedTexts(...pleadingGuides.map(guide=>guideText(guide,'writer'))).keys()],['gratuidade','inss','direito_loas','tutela','honorarios','autenticidade']);
});
test('only the correction agent receives the list of checks',()=>{
  for(const guide of pleadingGuides){assert.doesNotMatch(guideText(guide,'writer'),/Confira um por um/);assert.match(guideText(guide,'reviewer'),/Confira um por um/);}
});
test('the agent chooses guides and trainings by title and subject, never reading the whole texts',async()=>{
  const provider=fake(chosen),work=await chooseKnowledge(provider,knowledge,loasCase,signal);
  assert.deepEqual([work.guides.map(item=>item.id),work.trainings.map(item=>item.id)],[['initial-petition','bpc-loas'],['preferencia']]);
  assert.doesNotMatch(provider.calls[0].input[0].content,/direito_loas/);
  await assert.rejects(chooseKnowledge(fake({choices:[99]},{choices:[99]}),knowledge,loasCase,signal),{code:'pleading_choice_invalid'});
  assert.deepEqual(await chooseKnowledge(fake(),{guides:[],trainings:[]},loasCase,signal),{guides:[],trainings:[]});
});
test('what is missing is known before writing',async()=>{
  const none={status:'missing',value:null,sources:[]};
  const work=await preparePleading(fake(chosen,gathered({'bpc-loas/doenca':none,'bpc-loas/despesas':none,'initial-petition/representante':{...none,status:'not_applicable'}})),knowledge,loasCase,signal);
  assert.deepEqual(missingInformation(work).map(item=>item.key),['bpc-loas/doenca']); // despesas is optional
});
test('the gathered information needs a value, a real source and every item once',async()=>{
  for(const bad of [gathered({'bpc-loas/doenca':{sources:[]}}),gathered({'bpc-loas/doenca':{sources:[{document:99,page:1}]}}),{items:gathered().items.slice(1)}])
    await assert.rejects(preparePleading(fake(chosen,bad,bad),knowledge,loasCase,signal),error=>/pleading_(information|source)_invalid/.test(error.code));
});
test('a more specific text may redefine a fixed passage, but not twice in the same text',()=>{
  const one='[[texto: a]]\ngeral\n[[fim]]',two='[[texto: a]]\ntema\n[[fim]]';
  assert.deepEqual(fixedTexts(one,two).get('a'),['tema']);
  assert.throws(()=>fixedTexts(one+two),{code:'pleading_fixed_text_invalid'});
});
test('prepares, writes, corrects and reaches the DOCX',async()=>{
  const result=await run(draft(),keep),calls=result.provider.calls;
  assert.deepEqual(calls.map(call=>call.schemaName),['pleading_choice','pleading_information','pleading_draft','pleading_review']);assert.equal(result.usage.length,4);
  for(const call of calls.slice(2)){assert.ok(call.instructions.includes(preference.content));assert.match(call.input[0].content,/<levantamento>/);}
  assert.equal(result.content.place,'Governador Valadares/MG, data da assinatura eletrônica.');assert.equal(result.content.body.length,4);
  await renderPleading(await readFile(new URL('base.docx',folder)),result.content);
  for(const call of calls)assert.doesNotMatch(JSON.stringify(zodTextFormat(call.schema,call.schemaName)),/"oneOf"/); // structured outputs refuse it
});
test('the correction replaces, removes and inserts by the original numbers, on any draft',async()=>{
  const work={guides:[...pleadingGuides],trainings:[],information:[]};
  const {draft:result}=await correctPleading(fake({...keep,city:'Ipatinga/MG',changes:[
    {region:'body',index:3,action:'replace',entry:e(p('Corrigido.')),reason:'data'},
    {region:'body',index:1,action:'insert_after',entry:e(p('Novo.')),reason:'faltava'},
    {region:'body',index:2,action:'remove',entry:null,reason:'sobra'}]}),work,loasCase,draft(),signal);
  assert.deepEqual(result.body.map(item=>item.block.text),['MARIA FICTÍCIA DA SILVA, brasileira','Novo.','Corrigido.']);assert.equal(result.city,'Ipatinga/MG');
});
test('an answer outside the contract gets one correction, then fails',async()=>{
  const wrong=draft();wrong.body[0].sources=[{document:99,page:null}];
  assert.match((await run(wrong,draft(),keep)).provider.calls[3].input[0].content,/recusada: pleading_source_invalid \(document 99/);
  await assert.rejects(run(wrong,wrong),{code:'pleading_source_invalid'});
  await assert.rejects(run('não é JSON','{}'),{code:'invalid_model_response'});
  const bad={...keep,changes:[{region:'body',index:9,action:'remove',entry:null,reason:'x'}]};
  await assert.rejects(run(draft(),bad,bad),{code:'pleading_review_invalid'});
});
test('the age of each date in a document is counted by the code',()=>{
  assert.deepEqual(ages('Referência 07/2026, vencimento 15/07/2026, emissão 20/11/2026, nascimento 14/05/1979, processo 12/34/2026, futuro 01/2027','18/12/2026'),
    {'07/2026':5,'15/07/2026':5,'20/11/2026':0});
});
test('dates, amounts and benefit numbers without evidence become pending items',()=>{
  const value=draft();value.body.push(e(p('DER 11/03/2026, NB 700.000.000-1, R$ 650,00 e R$ 99,00. [A conferir: agência]')));
  assert.deepEqual(pendingItems(value,loasCase),[
    {description:'agência',origin:'text'},
    {description:'11/03/2026 não aparece nos documentos do caso',origin:'unsupported'},
    {description:'R$ 99,00 não aparece nos documentos do caso',origin:'unsupported'},
    {description:'Pedir notas dos medicamentos.',origin:'note'}]);
});
