import {z} from 'zod';
import {DocumentQuality,type QualityInput,type QualityReport} from '../document-processing/quality.js';
import type {AgentExecutionScope} from './execution-contract.js';
import type {ModelProvider} from './provider.js';
import type {SourceReference,Specialist} from './nav-contract.js';
import type {ReportRunProgress} from '../contracts.js';
import type {ContextItem} from './context-contribution.js';

function summary(report:QualityReport) {
  const findings=report.pages.flatMap(page=>page.findings.map(item=>'Página '+page.page+' — '+item.detail));
  const identified=report.pages.filter(page=>page.identification).map(page=>'Página '+page.page+' — '+page.identification);
  const rotations=report.pages.flatMap(page=>page.rotationCorrection?['Página '+page.page+' — rotação sugerida de '+page.rotationCorrection+'° no sentido horário.']:[]);
  const types=[...new Set(report.pages.map(page=>page.type).filter(Boolean))];
  return [
    report.source.name,
    types.length?'Tipos identificados: '+types.join(', ')+'.':'',
    ...findings,...rotations,...identified,...report.limitations,
  ].filter(Boolean).join('\n');
}

function contextItems(report:QualityReport):ContextItem[] {
  const source={id:'document:'+report.source.id,sha256:report.source.sha256};
  const limitations=report.limitations.flatMap(text=>text.trim()?[{kind:'pending' as const,text:text.trim().slice(0,400),source}]:[]);
  if(report.inspection==='extraction_only')return limitations;

  const observations=report.pages.flatMap(page=>{
    const pageSource={...source,page:page.page};
    const items:ContextItem[]=page.findings.map(finding=>({kind:'finding',text:finding.detail,source:pageSource}));
    const fact=[page.type,page.identification].filter((value,index,list)=>value&&list.indexOf(value)===index).join(' — ');
    if(fact)items.push({kind:'fact',text:fact.slice(0,400),source:pageSource});
    if(page.rotationCorrection===null)items.push({kind:'pending',text:'Conferir a orientação desta página.',source:pageSource});
    else if(page.rotationCorrection)items.push({kind:'finding',text:'A página precisa de rotação de '+page.rotationCorrection+'° no sentido horário.',source:pageSource});
    return items;
  });
  return [...observations,...limitations];
}

export function documentQualityAgent(provider:ModelProvider,scope:AgentExecutionScope,references:readonly SourceReference[],read:(id:string)=>Promise<QualityInput>,progress?:ReportRunProgress):Specialist|null {
  const ids=[...new Set(references.filter(source=>source.id.startsWith('document:')).map(source=>source.id.slice(9)))];
  if(!ids.length)return null;
  const requestSchema=z.object({documentId:z.enum(ids as [string,...string[]])}).strict();
  const quality=new DocumentQuality(provider);
  return {
    id:'document_quality',kind:'agent',requestSchema,
    description:'Inspecionar a qualidade e a organização de um PDF ou imagem da conversa. Aponta problemas e contexto por página. Use o ID do arquivo realmente solicitado. A consulta não salva nem modifica arquivos.',
    async run(request){
      let parsed:unknown;
      try{parsed=JSON.parse(request);}catch{parsed=null;}
      const input=requestSchema.parse(parsed);
      scope.signal.throwIfAborted();
      await scope.authorize();
      const source=await read(input.documentId);
      const {report,usage}=await quality.analyze(source,{...scope,progress});
      const text=summary(report);
      return {contractVersion:1,status:'completed',specialistId:'document_quality',
        text:text.length>5900?text.slice(0,5900)+'\nO parecer foi resumido para o chat.':text,
        sources:[{id:'document:'+source.id,label:source.name}],contextItems:contextItems(report),usage};
    },
  };
}
