// Scorer of the documental base: compares what the treatment produced with the result defined beforehand in cases.mjs.
// Severity: critical = a document attributed to the wrong holder (another person's taken as the client's, or the client's
// as someone else's); grave = wrong type, wrong grouping, a document that should be retained and was not, a gap the pipeline
// does not detect (missing page); light = retained without need. Metrics by document type and by extraction method.
import {scoreTranscription} from './transcription.mjs';
const plain=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();
const key=pages=>[...pages].sort((a,b)=>a-b).join(',');
const words=text=>plain(text).match(/[\p{L}\d]{3,}/gu)??[];
// Type names compared as the person reads them: accents, case and the connectives "de/do/da/dos/das/e" do not change the type
// ("Notificação de indeferimento" is "Notificação do indeferimento"). A different word is still a different type.
const typeName=value=>plain(value).split(' ').filter(word=>!['de','do','da','dos','das','e'].includes(word)).join(' ');
// The retention the office configured: with a catalog, a type that asks for the back side holds a one-page document (etapa 9).
const asksBackSide=(catalog,types,pages)=>pages.length===1&&Boolean(catalog?.types.some(type=>type.settings?.reviewBackSide
  &&[type.name,...type.aliases].some(name=>types.some(expected=>typeName(expected)===typeName(name)))));

/**
 * result: {documents:[{type,sourcePages}], held:[{type,pages}], reviewPages:[], holderDifferences:[{pages}], textPages:[],
 * readings:Map(key→analysis), pages:[{identification}], catalog?}. Pages left for conferência (reviewPages) count as a retained
 * document, as the person sees them: the Sophia lists them as pending and asks before saving; they have no type to judge.
 */
export function scoreLot(lot,result){
  const findings=[],add=(severity,check,detail)=>findings.push({severity,check,detail});
  const produced=[...result.documents.map(item=>({type:item.type,pages:item.sourcePages,held:false})),...result.held.map(item=>({type:item.type,pages:item.pages,held:true}))];
  const review=new Set(result.reviewPages??[]);
  const other=new Set(result.holderDifferences.flatMap(item=>item.pages));
  const textPages=new Set(result.textPages??[]);
  const documents=[];
  for(const expected of lot.documents){
    const inReview=expected.pages.every(page=>review.has(page));
    const match=produced.find(item=>key(item.pages)===key(expected.pages))??(inReview?{type:null,pages:expected.pages,held:true,review:true}:null);
    const retained=Boolean(expected.retained)||asksBackSide(result.catalog,expected.type,expected.pages);
    const method=expected.pages.every(page=>textPages.has(page))?'texto':expected.pages.some(page=>textPages.has(page))?'misto':'visão';
    const row={type:expected.type[0],method,group:Boolean(match),typeOk:false,holderOk:false,retainedOk:false};
    documents.push(row);
    if(!match){add('grave','agrupamento',`páginas ${key(expected.pages)} esperadas juntas; saiu ${produced.map(item=>'['+key(item.pages)+']').join(' ')}`);continue;}
    row.typeOk=match.review||expected.type.some(type=>typeName(match.type)===typeName(type));
    if(!row.typeOk)add('grave','tipo',`páginas ${key(expected.pages)}: esperado ${expected.type.join(' ou ')}, saiu ${match.type}`);
    const flagged=expected.pages.some(page=>other.has(page));
    row.holderOk=(expected.holder==='other')===flagged;
    if(!row.holderOk)add('critica','titular',expected.holder==='other'?`páginas ${key(expected.pages)}: documento de outra pessoa entrou como da cliente`
      :`páginas ${key(expected.pages)}: documento da cliente apontado como de outra pessoa`);
    row.retainedOk=retained===match.held;
    if(match.review)row.review=true;
    if(!row.retainedOk)add(retained?'grave':'leve','retencao',retained?`páginas ${key(expected.pages)} deveriam ficar para conferência`:`páginas ${key(expected.pages)} retidas sem necessidade`);
  }
  if(lot.missingPages&&!result.dossier?.pending.some(item=>item.what==='páginas ausentes'))add('grave','pagina-ausente','falta uma página na sequência e o tratamento não aponta');
  // Pages missing where the lot has none: a false alarm of the pagination rule.
  if(!lot.missingPages&&result.dossier?.pending.some(item=>item.what==='páginas ausentes'||item.what==='numeração inconsistente'))add('leve','pagina-ausente','páginas ausentes apontadas sem faltar nenhuma');
  for(const fact of lot.facts??[]){
    const points=[...result.readings.values()].flatMap(reading=>reading.analysis?.points??[]);
    if(!points.some(point=>fact.pattern.test(point)&&new RegExp(`PG\\. ${fact.page}\\b`).test(point)))add('grave','fato',`fato ${fact.pattern} da página ${fact.page} sem referência`);
  }
  // Transcription: the text the next steps receive for each page (the text layer, the transcription of the inspection or, without
  // both, the identification), against the text the page was built with: CER, WER and the critical fields (etapa 7).
  const transcription=lot.pages.map((truth,index)=>{
    const page=result.pages[index],method=truth.kind==='blank'?'em branco':textPages.has(index+1)?'texto':page?.text!==undefined?'visão transcrita':'visão';
    const got=textPages.has(index+1)?page?.identification:page?.text??page?.identification;
    const expected=words(truth.text),seen=new Set(words(got));
    const scored=scoreTranscription(truth.text,got,{unreadable:truth.quality==='bad'});
    // Only a transcription can complete by guess: without one, the identification of the inspection is not a text of the page.
    if(scored.guessed&&method!=='visão')add('grave','transcricao-completada',`página ${index+1}: ilegível, mas a transcrição não marcou [ilegível]`);
    for(const field of scored.fields.wrong)if(method!=='visão')add('grave','campo-critico',`página ${index+1}: ${field.kind} ${field.value} não saiu igual`);
    return {page:index+1,method,recall:expected.length?expected.filter(word=>seen.has(word)).length/expected.length:1,...scored};
  });
  return {id:lot.id,findings,documents,transcription,divergences:result.dossier?.divergences.map(item=>item.path.replace(/\[\d+\]/g,'[]')+': '+item.kept.stage+' × '+item.offered.stage)??[],worst:['critica','grave','leve'].find(severity=>findings.some(item=>item.severity===severity))??null};
}

export function summarize(scores,calls){
  const all=scores.flatMap(score=>score.documents),by=(field)=>{
    const groups=new Map();for(const row of all){const list=groups.get(row[field])??[];list.push(row);groups.set(row[field],list);}
    return Object.fromEntries([...groups].map(([name,rows])=>[name,{documentos:rows.length,certos:rows.filter(row=>row.group&&row.typeOk&&row.holderOk&&row.retainedOk).length}]));
  };
  const pages=scores.flatMap(score=>score.transcription),recall=method=>{const rows=pages.filter(row=>row.method===method);return rows.length?Number((rows.reduce((s,r)=>s+r.recall,0)/rows.length).toFixed(3)):null;};
  const rate=(method,key)=>{const rows=pages.filter(row=>row.method===method&&row[key]!==null);return rows.length?Number((rows.reduce((s,r)=>s+r[key],0)/rows.length).toFixed(4)):null;};
  const fields=method=>{const rows=pages.filter(row=>row.method===method);const total=rows.reduce((s,r)=>s+r.fields.total,0);
    return {total,exatos:rows.reduce((s,r)=>s+r.fields.exact,0),incertos:rows.reduce((s,r)=>s+r.fields.uncertain,0),errados:rows.reduce((s,r)=>s+r.fields.wrong.length,0)};};
  const correct=all.filter(row=>row.group&&row.typeOk&&row.holderOk&&row.retainedOk).length;
  return {lotes:scores.length,documentos:all.length,precisao:Number((correct/all.length).toFixed(3)),
    falhas:Object.fromEntries(['critica','grave','leve'].map(severity=>[severity,scores.flatMap(score=>score.findings).filter(item=>item.severity===severity).length])),
    porTipo:by('type'),porMetodo:by('method'),
    transcricao:Object.fromEntries(['texto','visão transcrita','visão'].map(method=>[method,{paginas:pages.filter(row=>row.method===method).length,cobertura:recall(method),
      cer:rate(method,'cer'),wer:rate(method,'wer'),camposCriticos:fields(method)}])),
    divergencias:scores.flatMap(score=>score.divergences??[]).reduce((all,item)=>({...all,[item]:(all[item]??0)+1}),{}),
    chamadas:calls,paginasSemVisao:pages.filter(row=>row.method==='texto'||row.method==='em branco').length,paginas:pages.length};
}
