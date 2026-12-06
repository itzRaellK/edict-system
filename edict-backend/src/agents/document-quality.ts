import {z} from 'zod';
import {findCpfs} from '../cpf.js';
import {readingUnavailable} from '../document-processing/reading.js';
import {DocumentQuality,type QualityInput,type QualityReport} from '../document-processing/quality.js';
import type {AgentExecutionScope} from './execution-contract.js';
import type {ModelProvider} from './provider.js';
import {PreparedDestinationSchema,type SourceReference,type Specialist,type SpecialistResult} from './sophia-contract.js';
import type {ReportRunProgress} from '../contracts.js';
import type {PreparedDocuments} from '../document-processing/prepared.js';
import {ServiceError} from '../errors.js';
import type {DeliveredDocuments} from '../client-documents.js';
import type {ContextItem} from './context-contribution.js';

function summary(report:QualityReport) {
  if(report.inspection==='extraction_only')return [report.source.name,...report.limitations].join('\n');

  const pages=report.pages.flatMap(page=>{
    if(!page.findings.length)return [];
    const label='Página '+page.page+(page.type?' ('+page.type+')':'');
    return [label+' — '+page.findings.map(finding=>finding.detail).join(' ')];
  });
  return [report.source.name,'Páginas inspecionadas: '+report.pages.length,
    ...(pages.length?pages:['Nenhum problema de qualidade visual identificado.']),...report.limitations].join('\n');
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
    description:'Inspecionar a qualidade visual e a legibilidade de um PDF ou imagem da conversa. Aponta achados por página. Use o ID do arquivo realmente solicitado. A consulta não salva nem modifica arquivos.',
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

export function documentPreparationAgent(
  provider:ModelProvider,scope:AgentExecutionScope,references:readonly SourceReference[],
  read:(id:string)=>Promise<QualityInput>,stage:PreparedDocuments['stage'],
  userMessages:readonly string[],progress?:ReportRunProgress,
  originals?:{retain(id:string):void;prepared(id:string):void},
  /** Sends the prepared PDFs to the client's folder; each file carries its source document, pages and type to link the context. */
  deliver?:(actor:AgentExecutionScope['actor'],cpf:string,files:{name:string;bytes:Buffer;sourceId:string;pages:number[];type:string}[])=>Promise<DeliveredDocuments>,
):Specialist|null {
  const ids=[...new Set(references.filter(source=>source.id.startsWith('document:')).map(source=>source.id.slice(9)))];
  if(!ids.length)return null;
  const cpfs=new Set(findCpfs(userMessages));
  const requestSchema=z.object({documentId:z.enum(ids as [string,...string[]]),cpf:z.string().regex(/^\d{11}$/).nullable(),destination:PreparedDestinationSchema}).strict();
  const quality=new DocumentQuality(provider);
  const pending=new Map<string,Promise<SpecialistResult>>();

  return {
    id:'document_prepare',kind:'agent',requestSchema,
    description:'Operação de preparo do agente de qualidade documental. Use quando a pessoa pedir PDFs separados, girados e nomeados para envio. Informe apenas um CPF declarado pela pessoa para esse lote ou null se faltar. No campo destination, use client_documents quando a pessoa pedir para tratar e enviar documentos de cliente: os PDFs preparados são guardados na pasta do cliente com esse CPF (pessoais, escritório ou financeiro conforme o tipo), nunca nos materiais da IA; se não houver cliente com o CPF, ficam disponíveis para download e a pessoa deve cadastrar o cliente. Use unspecified para destino ainda aberto. Retorna os PDFs preparados, o resultado da pasta do cliente e páginas pendentes.',
    async run(request){
      const {documentId,cpf,destination}=requestSchema.parse(JSON.parse(request));
      const source=references.find(item=>item.id==='document:'+documentId)!;
      const base={contractVersion:1 as const,specialistId:'document_prepare',sources:[source]};
      const clarify=(text:string)=>({...base,status:'clarification' as const,text});
      if(!cpf||!cpfs.has(cpf)){
        scope.signal.throwIfAborted();
        await scope.authorize();
        const input=await read(documentId);
        if(input.mimeType!=='application/pdf')return clarify('Para separar este lote, envie o arquivo em PDF.');
        if(!input.bytes)return clarify('Reenvie o PDF original e informe o CPF para o nome dos arquivos.');
        originals?.retain(documentId);
        return clarify('Qual CPF devo usar no nome dos PDFs?');
      }
      const previous=pending.get(documentId);
      if(previous)return previous;

      const preparation=(async()=>{
        scope.signal.throwIfAborted();
        await scope.authorize();
        const input=await read(documentId);
        if(input.mimeType!=='application/pdf')return clarify('Para separar este lote, envie o arquivo em PDF.');
        if(!input.bytes)return clarify('Reenvie o PDF original para que eu possa preparar os arquivos.');

        try {
          const result=await quality.preparePdf({...input,bytes:input.bytes},cpf,{...scope,progress});
          const prepared=await stage(scope.actor,result.documents,scope.signal);
          originals?.prepared(documentId);
          const preparedPages=new Set(result.documents.flatMap(document=>document.sourcePages));
          const rotated=result.report.pages.filter(page=>preparedPages.has(page.page)&&page.rotationCorrection).map(page=>page.page);
          const types=[...new Set(result.documents.map(document=>document.type))];
          // Client documentation goes to the client's folder (never ai/materials) through the same upload as the page.
          let delivery:DeliveredDocuments|undefined;
          if(destination==='client_documents'&&deliver){
            await scope.authorize();
            delivery=await deliver(scope.actor,cpf,result.documents.map(document=>({name:document.name,bytes:document.bytes,sourceId:documentId,pages:document.sourcePages,type:document.type})));
          }
          const clientFolder=delivery&&(delivery.client
            ?{client:delivery.client.name,saved:delivery.saved.map(item=>({name:item.name,folder:item.category})),failed:delivery.failed}
            :{client:null,note:'Nenhum cliente cadastrado com este CPF; os PDFs ficaram disponíveis para download. Cadastre o cliente para guardá-los na pasta dele.'});
          return {...base,status:'completed' as const,preparedDocuments:prepared,preparedDestination:destination,usage:result.usage,
            text:JSON.stringify({count:prepared.length,types,rotatedPages:rotated,reviewPages:result.reviewPages,destination,...(clientFolder?{clientFolder}:{})})};
        } catch(error) {
          if(error instanceof ServiceError&&error.code==='document_requires_review')
            return clarify('Este PDF contém campos de formulário. Ele precisa de conferência antes da separação.');
          if(readingUnavailable(error)){
            originals?.retain(documentId);
            return clarify('A leitura visual do PDF falhou. Posso tentar preparar o mesmo arquivo novamente.');
          }
          throw error;
        }
      })();
      pending.set(documentId,preparation);
      return preparation;
    },
  };
}
