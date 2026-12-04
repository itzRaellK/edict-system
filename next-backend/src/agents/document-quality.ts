import {z} from 'zod';
import {DocumentQuality,type QualityInput,type QualityReport} from '../document-processing/quality.js';
import type {AgentExecutionScope} from './execution-contract.js';
import type {ModelProvider} from './provider.js';
import type {SourceReference,Specialist} from './nav-contract.js';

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

export function documentQualityAgent(provider:ModelProvider,scope:AgentExecutionScope,references:readonly SourceReference[],read:(id:string)=>Promise<QualityInput>):Specialist|null {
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
      const {report,usage}=await quality.analyze(source,scope);
      const text=summary(report);
      return {contractVersion:1,status:'completed',specialistId:'document_quality',
        text:text.length>5900?text.slice(0,5900)+'\nO parecer foi resumido para o chat.':text,
        sources:[{id:'document:'+source.id,label:source.name}],usage};
    },
  };
}
