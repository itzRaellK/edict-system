import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
import {zodTextFormat} from 'openai/helpers/zod';
import {attachmentIntent} from '../dist/agents/attachment-intent.js';
import {documentPreparationAgent} from '../dist/agents/document-quality.js';
import {DocumentQuality,holderMatches} from '../dist/document-processing/quality.js';
import {readWithRetry} from '../dist/document-processing/reading.js';
import {ServiceError} from '../dist/errors.js';
import {sharedLimit} from '../dist/parallel.js';
import {STATISTICS,RecordStatisticsRequest,recordStatistics} from '../dist/record-statistics.js';
import {documentPipeline} from '../dist/document-processing/quality.js';
// The vision path, as before the etapa 10: these synthetic PDFs have a text layer the triage would read instead of the vision.
Object.assign(documentPipeline,{nativeText:false,dossier:false,transcription:false});

const signal=new AbortController().signal,answer=value=>({text:JSON.stringify(value),model:'fake',inputTokens:1,outputTokens:1});
const files=[{id:'a',name:'01 - PROCURAÇÃO.pdf'},{id:'b',name:'10 - PA.pdf'}];
test('the model decides from the message and the names what is read before the answer; a failure reads everything',async()=>{
  const asked=[],decide=value=>({respond:async call=>{asked.push(call);if(value instanceof Error)throw value;return answer(value);}}),usage=[];
  const intent=value=>attachmentIntent(decide(value),'Precisando tratar os documentos',[{role:'user',text:'oi'}],files,signal,usage);
  assert.deepEqual(await intent({action:'treat',read:[]}),{action:'treat',readIds:[]});assert.deepEqual(await intent({action:'store',read:[1]}),{action:'store',readIds:[]});
  assert.deepEqual(await intent({action:'read',read:[2]}),{action:'read',readIds:['b']});assert.deepEqual(await intent({action:'read',read:[9]}),{action:'read',readIds:['a','b']});
  assert.equal(usage.length,4);assert.match(asked[0].input[0].content,/Precisando tratar.*10 - PA\.pdf/s);assert.doesNotThrow(()=>zodTextFormat(asked[0].schema,'x'));
  assert.deepEqual(await intent(new ServiceError('provider_unavailable')),{action:'read',readIds:['a','b']});
});
test('a holder with part of the name is the same person; relatives and other people are not',()=>{
  const client='NEUZONIRA VIANA MATOS DAS VIRGENS',same=(name,of=client,document=null)=>holderMatches({name,document},'52998224725',of);
  for(const name of ['Neuzonira Viana Matos','NEUZONIRA VIANA','Neuzonira Matos das Virgens','Neuzonira V. das Virgens'])assert.equal(same(name),true,name);
  for(const name of ['Donilia Viana Matos','Neuzonira Souza Matos','Neuzonira'])assert.equal(same(name),false,name);
  assert.equal(same('João Silva','João Silva Filho'),false);assert.equal(same('João Silva Filho','João Silva Filho'),true);assert.equal(same('Neuzonira Viana Matos',client,'11144477735'),false);
});
const page=(number,holder={name:null,document:null},type='RG')=>({page:number,type,identification:type,findings:[],rotationCorrection:0,holder});
const pdf=async pages=>{const file=await PDFDocument.create();for(let n=0;n<pages;n++)file.addPage([500+n,800]);return Buffer.from(await file.save());};
const store=()=>{const saved=new Map();return {saved,read:async key=>saved.get(key)??null,write:async(key,value)=>{saved.set(key,structuredClone(value));}};};
test('each page is inspected once: a failure goes on from where it stopped',async()=>{
  const bytes=await pdf(5),source={id:'x',name:'a.pdf',sha256:'a'.repeat(64),mimeType:'application/pdf',bytes},checkpoints=store();let calls=0,fail=true;
  const provider={respond:async call=>{const number=Number(/"originalPages":\[(\d+)\]/.exec(JSON.stringify(call.input).replaceAll('\\',''))[1]);calls++;if(number===4&&fail)throw new ServiceError('model_incomplete',502);return answer({pages:[page(number)]});}};
  const scope={signal,authorize:async()=>{},checkpoints};
  await assert.rejects(new DocumentQuality(provider).analyze(source,scope));const before=checkpoints.saved.size;assert.ok(before>=3);
  calls=0;fail=false;const {report}=await new DocumentQuality(provider).analyze(source,scope);assert.equal(calls,5-before);assert.deepEqual(report.pages.map(item=>item.page),[1,2,3,4,5]);
});
test('the same batch in another order asks nothing again: neither the pages nor the person',async()=>{
  const inputs=await Promise.all(['01 - RG','02 - LAUDO','10 - PA'].map(async(name,index)=>({id:randomUUID(),name:name+'.pdf',sha256:String(index).repeat(64),mimeType:'application/pdf',bytes:await pdf(1)})));
  const checkpoints=store();let inspected=0,naming=0;const asked=[];
  const provider={inspectionsAtOnce:()=>12,respond:async call=>{
    if(call.schemaName==='document_quality_grouping')return answer({documents:[{type:'RG',pages:[1]},{type:naming++?'Relatório ortopédico':'Laudo médico',pages:[2]},{type:'Processo',pages:[3]}],reviewPages:[]});
    const number=Number(/"originalPages":\[(\d+)\]/.exec(JSON.stringify(call.input).replaceAll('\\',''))[1]);inspected++;
    return answer({pages:[page(number,number===2?{name:'Pedro de Souza',document:null}:undefined)]});}};
  const conversationId=randomUUID(),actor={id:randomUUID(),authId:randomUUID()};
  const run=async(order,messages,approval=null)=>{const requestId=randomUUID();asked.push(requestId);const saved=[];
    const agent=documentPreparationAgent(provider,{actor,requestId,conversationId,signal,authorize:async()=>{},checkpoints,holderReviewShown:()=>true},inputs.map(item=>({id:'document:'+item.id,label:item.name})),async id=>inputs.find(item=>item.id===id),
      async(_a,list)=>list.map(item=>({id:randomUUID(),name:item.name,sourcePages:item.sourcePages})),messages,undefined,undefined,async(_a,_c,list)=>{saved.push(...list);return {client:{id:randomUUID(),name:'Maria Lima'},saved:list.map((item,index)=>({id:randomUUID(),name:item.name,category:'personal',ref:String(index)})),failed:[]};},undefined,undefined,async()=>({name:'Maria Lima'}));
    const result=await agent.run(JSON.stringify({documentIds:order.map(index=>inputs[index].id),cpf:'52998224725',destination:'client_documents',holderApproval:approval}));return {result,saved};};
  const first=await run([2,0,1],['CPF 529.982.247-25']);assert.match(first.result.text,/Pedro de Souza/);assert.equal(inspected,3);
  const second=await run([0,1,2],['pode salvar','CPF 529.982.247-25'],{quote:'pode salvar'});
  assert.equal(second.result.status,'completed');assert.equal(inspected,3);assert.equal(second.saved.length,3);assert.equal(naming,1);
});
test('work done at once shares one limit, and too many calls wait instead of failing',async()=>{
  const limit=sharedLimit();let running=0,peak=0;const job=()=>limit(3,async()=>{peak=Math.max(peak,++running);await new Promise(done=>setTimeout(done,5));running--;});
  await Promise.all([Promise.all([job(),job(),job(),job()]),Promise.all([job(),job(),job()])]);assert.equal(peak,3);
  let calls=0;const busy={respond:async()=>{if(++calls===1)throw new ServiceError('provider_limit',429);return answer({});}};
  await readWithRetry(busy,{signal,model:'fast',instructions:'',input:[]});assert.equal(calls,2);
  await assert.rejects(readWithRetry({respond:async()=>{throw new ServiceError('provider_request_invalid',502);}},{signal,model:'fast',instructions:'',input:[]}),{code:'provider_request_invalid'});
});
test('counts come from the database, by the fields of each record, with the values only as parameters',async()=>{
  assert.doesNotThrow(()=>zodTextFormat(RecordStatisticsRequest.options[0],'x'));
  const base={filters:[],from:null,to:null,status:'active',list:false,page:1};
  for(const wrong of [{entity:'client',groupBy:['guide']},{entity:'lead',groupBy:['responsible']},{entity:'client',groupBy:['city','state','unit']},{entity:'user',groupBy:[]}])assert.equal(RecordStatisticsRequest.safeParse({...base,...wrong}).success,false);
  let sql,params;const db={query:async(text,values)=>{sql=text;params=values;return {rows:[{summary:{total:3,missing:{guide:3,city:0}},groups:[{city:'Ipatinga - MG',quantidade:3,grupos:1}],items:null}]};}};
  const result=await recordStatistics(db,RecordStatisticsRequest.parse({...base,entity:'lead',groupBy:['city'],filters:[{field:'state',value:'mg'},{field:'guide',value:null},{field:'matter_type',value:"BPC' OR 1=1"}],from:'2026-12-01'}));
  assert.deepEqual([result.total,result.semAInformacao],[3,{guide:3}]);assert.deepEqual(result.grupos,[{city:'Ipatinga - MG',quantidade:3}]);assert.deepEqual(params,['active','mg',"BPC' OR 1=1",'2026-12-01']);assert.doesNotMatch(sql,/1=1/);assert.match(sql,/IS NULL AND/);
  for(const field of ['matter_type','city','state','unit','situation','origin','guide'])assert.ok(STATISTICS.lead.fields[field]);for(const field of ['neighborhood','city','state','origin','unit'])assert.ok(STATISTICS.client.fields[field]);
});
