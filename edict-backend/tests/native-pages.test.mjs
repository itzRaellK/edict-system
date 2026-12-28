// Text route of the triage (docs/plans/diagnostico-agentes-documentais.md): which pages of a PDF made by a system can be read
// from their text and which stay with the vision. Synthetic PDFs with fictitious data; no model, no Poppler (texts are given).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PDFDocument,StandardFonts,degrees,rgb,setTextRenderingMode,TextRenderingMode} from 'pdf-lib';
import {pageSignals,routePages,textHolder} from '../dist/document-processing/native-pages.js';
import {DocumentQuality} from '../dist/document-processing/quality.js';
import {documentPipeline} from '../dist/document-processing/quality.js';
// The vision path, as before the etapa 10: these synthetic PDFs have a text layer the triage would read instead of the vision.
Object.assign(documentPipeline,{nativeText:false,dossier:false,transcription:false});

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==','base64');
const line='Cláusula fictícia de avaliação: o contratante contrata os serviços do escritório fictício conforme as condições.';
const cpf=base=>{const d=[...base].map(Number);for(const n of [9,10]){const s=d.reduce((t,v,i)=>t+v*(n+1-i),0);d.push((s*10)%11%10);}return d.join('');};
/** pages: one function per page that draws on it; returns the routes and the texts as a reader would give them. */
async function routes(pages){
  const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),image=await pdf.embedPng(png),texts=[];
  for(const draw of pages){
    const page=pdf.addPage([595,842]);let text='';
    const write=(value,options={})=>{page.drawText(value,{x:56,y:760,size:10,font,...options});text+=value+'\n';};
    await draw({page,write,image,font,pdf});
    texts.push(text);
  }
  const loaded=await PDFDocument.load(await pdf.save());
  return {routes:routePages(texts.map((text,index)=>pageSignals(loaded,index,text))),texts,bytes:Buffer.from(await loaded.save())};
}
const text=({write})=>{write(line);write(line,{y:740});};
const kinds=result=>result.routes.map(route=>route.kind);

test('texto puro vai pelo texto; página em branco é decidida por código',async()=>{
  assert.deepEqual(kinds(await routes([text,text,()=>{}])),['text','text','blank']);
});

test('logotipo repetido no mesmo lugar em todas as páginas não manda para a visão; logotipo numa página só manda',async()=>{
  const logo=({page,image})=>page.drawImage(image,{x:40,y:790,width:80,height:30});
  assert.deepEqual(kinds(await routes([async c=>{logo(c);text(c);},async c=>{logo(c);text(c);},async c=>{logo(c);text(c);}])),['text','text','text']);
  assert.deepEqual(kinds(await routes([async c=>{logo(c);text(c);},text,text])),['vision','text','text']);
});

test('texto invisível e texto danificado ficam com a visão',async()=>{
  const invisible=c=>{c.page.pushOperators(setTextRenderingMode(TextRenderingMode.Invisible));text(c);};
  const damaged=({write})=>{write(line);write('\uFFFD\uFFFD\uFFFD',{y:740,font:undefined})};
  const symbols=({page,font})=>page.drawText('@@ ## $$ %% && ** ++ == ;; :: ,, .. !! ?? || -- __ ~~ ^^ (( )) [[ ]] {{ }} << >> // 12 34 56 78 90 12 34 56 78 90',{x:56,y:760,size:10,font});
  const result=await routes([invisible,symbols]);
  // The symbols page draws text the test reader does not return: text drawn and not extracted is never taken as blank.
  assert.deepEqual(result.routes.map(route=>route.reason),['texto invisível','texto desenhado que a leitura não extraiu']);
  const loaded=await PDFDocument.load(result.bytes);
  const garbled=routePages([pageSignals(loaded,1,'@@ ## $$ %% && ** ++ == ;; :: 12 34 56 78 90 12 34 56 78 90 12 34 56 78 90 12 34 56 78 90 12 34 56 78 90'),
    pageSignals(loaded,1,line+' \uFFFD')]);
  assert.deepEqual(garbled.map(route=>route.reason),['texto danificado','texto danificado']);
  void damaged;
});

test('texto girado ou página girada ficam com a visão',async()=>{
  const result=await routes([c=>{c.write(line,{rotate:degrees(90),x:300,y:100});c.write(line,{rotate:degrees(90),x:320,y:100});},c=>{text(c);c.page.setRotation(degrees(90));},text]);
  assert.deepEqual(result.routes.map(route=>route.reason),['página ou texto girado','página ou texto girado','texto legível sem nada desenhado']);
});

test('PDF misto: página digitalizada vai para a visão, a nativa pelo texto',async()=>{
  const scan=({page,image})=>page.drawImage(image,{x:0,y:0,width:595,height:842});
  assert.deepEqual((await routes([text,scan,text])).routes.map(route=>route.kind+': '+route.reason),
    ['text: texto legível sem nada desenhado','vision: imagem na página inteira (digitalizada)','text: texto legível sem nada desenhado']);
});

test('assinatura ou carimbo sobre o texto ficam com a visão, em imagem, em traço ou em campo',async()=>{
  const signature=c=>{text(c);c.page.drawImage(c.image,{x:300,y:720,width:150,height:50});};
  const stroke=c=>{text(c);c.page.drawSvgPath('M 0 0 C 20 -30 40 30 60 0 C 80 -30 100 30 120 0',{x:300,y:760,borderWidth:1,borderColor:rgb(0,0,.4)});};
  const field=c=>{text(c);c.pdf.getForm().createTextField('assinatura-'+randomUUID()).addToPage(c.page,{x:300,y:700,width:200,height:40});};
  assert.deepEqual((await routes([signature,stroke,field,text])).routes.map(route=>route.kind),['vision','vision','vision','text']);
});

test('titular pelo texto: um CPF válido é o titular; dois ou mais deixam a página para a visão',()=>{
  const a=cpf('123456789'),b=cpf('987654321');
  assert.deepEqual(textHolder(`Contratante: Pessoa Fictícia, CPF ${a}`),{name:null,document:a,people:1});
  assert.equal(textHolder(`CPF ${a} e CPF ${b}`).people,2);
  assert.equal(textHolder('Sem documento').document,null);
});

const usage={model:'fixture',inputTokens:1,outputTokens:1};
async function inspected(nativeText,draws){
  const {bytes,texts}=await routes(draws);
  const calls=[];
  const provider={respond:async call=>{
    calls.push(call);
    if(call.schemaName==='document_quality_grouping')return {...usage,text:JSON.stringify({documents:[{type:'Contrato',pages:draws.map((_,i)=>i+1)}],reviewPages:[]})};
    const pages=JSON.parse(call.input[0].content[1].text).originalPages;
    return {...usage,text:JSON.stringify({pages:pages.map(page=>({page,type:'Contrato',identification:'Contrato',findings:[],rotationCorrection:0,holder:{name:null,document:null}}))})};
  }};
  const source={id:randomUUID(),name:'contrato.pdf',mimeType:'application/pdf',sha256:randomUUID().replace(/-/g,'').padEnd(64,'0'),bytes,
    extraction:{coverage:'full',issues:[],units:texts.map((text,index)=>({label:`Página ${index+1}`,text}))}};
  const result=await new DocumentQuality(provider,undefined,'visual',nativeText).preparePdf(source,'000.000.000-00',{signal:AbortSignal.timeout(10000),authorize:async()=>{}});
  return {calls,result,vision:calls.filter(call=>call.schemaName.startsWith('document_quality_page')).length};
}

test('com a rota de texto: contrato de 4 páginas sem visão; o agrupamento recebe o texto e sabe de onde ele veio',async()=>{
  const off=await inspected(false,[text,text,text,text]);
  const on=await inspected(true,[text,text,text,text]);
  assert.equal(off.vision,4);
  assert.equal(on.vision,0);
  assert.deepEqual(on.result.report.textPages,[1,2,3,4]);
  assert.equal(on.result.report.inspection,'hybrid');
  const grouping=on.calls.find(call=>call.schemaName==='document_quality_grouping');
  assert.match(grouping.instructions,/readFrom pdf_text/);
  assert.ok(JSON.parse(grouping.input[0].content).every(page=>page.readFrom==='pdf_text'&&page.identification.includes('Cláusula')));
  assert.equal(on.result.documents.length,1);
  assert.doesNotMatch(off.calls.find(call=>call.schemaName==='document_quality_grouping').instructions,/readFrom/);
});

test('com a rota de texto: só a página da assinatura vai para a visão',async()=>{
  const signature=c=>{text(c);c.page.drawImage(c.image,{x:300,y:720,width:150,height:50});};
  const on=await inspected(true,[text,text,text,signature]);
  assert.equal(on.vision,1);
  assert.deepEqual(on.result.report.textPages,[1,2,3]);
});

test('cada decisão da triagem fica no trace: rota, motivo, sinais, tempo, recuo para a visão e visões evitadas',async()=>{
  const {captureTrace}=await import('../dist/traces.js');
  const signature=c=>{text(c);c.page.drawImage(c.image,{x:300,y:720,width:150,height:50});};
  const {steps}=await captureTrace(()=>inspected(true,[text,text,()=>{},signature]));
  const triage=steps.filter(step=>step.name==='document.triage');
  assert.equal(triage.length,1);
  const {routing}=JSON.parse(triage[0].input);
  assert.equal(routing.fallback,null);
  assert.equal(routing.visionAvoided,3);
  assert.ok(routing.ms>=0);
  assert.deepEqual(routing.decisions.map(item=>[item.page,item.route,item.reason]),[
    [1,'text','texto legível sem nada desenhado'],[2,'text','texto legível sem nada desenhado'],[3,'blank','sem texto nem desenho'],
    [4,'vision','imagem sobre o texto (assinatura, carimbo, foto)']]);
  assert.deepEqual(Object.keys(routing.decisions[3].signals).sort(),
    ['annotations','characters','curves','damaged','images','invisibleText','largestImage','letterShare','repeatedImages','rotatedText','rotation','textShown']);
  assert.equal(routing.decisions[3].signals.images,1);
  assert.doesNotMatch(triage[0].input,/Cláusula/,'sem texto do documento no trace');
});

test('sem a leitura do texto, todas as páginas voltam para a visão e o motivo do recuo fica registrado',async()=>{
  const {captureTrace}=await import('../dist/traces.js');
  const {bytes}=await routes([text,text]);
  const calls=[];
  const provider={respond:async call=>{calls.push(call.schemaName);
    if(call.schemaName==='document_quality_grouping')return {...usage,text:JSON.stringify({documents:[{type:'Contrato',pages:[1,2]}],reviewPages:[]})};
    const pages=JSON.parse(call.input[0].content[1].text).originalPages;
    return {...usage,text:JSON.stringify({pages:pages.map(page=>({page,type:'Contrato',identification:'Contrato',findings:[],rotationCorrection:0,holder:{name:null,document:null}}))})};}};
  // Partial extraction and a reader that cannot run here: the triage falls back to the vision for every page.
  const source={id:randomUUID(),name:'c.pdf',mimeType:'application/pdf',sha256:'f'.repeat(64),bytes,extraction:{coverage:'partial',issues:[],units:[]}};
  const {steps}=await captureTrace(()=>new DocumentQuality(provider,undefined,'visual',true).preparePdf(source,'000.000.000-00',{signal:AbortSignal.timeout(10000),authorize:async()=>{}}));
  const {routing}=JSON.parse(steps.find(step=>step.name==='document.triage').input);
  if(routing.fallback){
    assert.equal(routing.visionAvoided,0);
    assert.equal(calls.filter(name=>name==='document_quality_pages').length,2);
  }else assert.equal(routing.visionAvoided,2,'com o Poppler instalado, a leitura funciona: '+JSON.stringify(routing.decisions.map(d=>[d.reason,d.signals?.characters,d.signals?.letterShare])));
});

test('com a triagem desligada, nenhuma decisão é registrada',async()=>{
  const {captureTrace}=await import('../dist/traces.js');
  const {steps}=await captureTrace(()=>inspected(false,[text,text]));
  assert.equal(steps.some(step=>step.name==='document.triage'),false);
});
