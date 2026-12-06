import {z} from 'zod';
import {ServiceError,publicError} from '../errors.js';
import {findPersonDocuments} from '../cpf.js';
import type {ClientDocuments,DeliveredDocuments} from '../client-documents.js';
import type {DocumentArchive} from '../document-processing/archive.js';
import type {AgentExecutionScope} from './execution-contract.js';
import type {Specialist} from './sophia-contract.js';

/**
 * Saves chat attachments, as they are, to the client's folder: images, Word, Excel, text, audio, video and any other
 * type the folder accepts. PDFs that need separating, rotating or joining go through the preparation instead.
 * The CPF/CNPJ must have been typed by the person; the stored name is "{CPF/CNPJ} - {title}.{ext}".
 */
export function clientFolderSave(
  archive:Pick<DocumentArchive,'openOriginal'|'discardOriginal'>,
  folders:Pick<ClientDocuments,'deliver'>,
  scope:AgentExecutionScope&{conversationId:string},
  attachments:readonly {id:string;name:string}[],
  userMessages:readonly string[],
  saved:(id:string)=>void,
  link:(delivered:DeliveredDocuments)=>Promise<void>,
):Specialist|null{
  const documents=findPersonDocuments(userMessages).slice(0,20);
  if(!documents.length||!attachments.length)return null;
  const ids=attachments.map(item=>item.id);
  const schema=z.object({
    cpf:z.enum(documents as [string,...string[]]).describe('CPF ou CNPJ do cliente, como a pessoa informou, só dígitos.'),
    files:z.array(z.object({
      documentId:z.enum(ids as [string,...string[]]),
      title:z.string().trim().min(1).max(120).describe('Título do documento, sem CPF e sem extensão: o que ele é, como "CNH frente e verso", "Planilha de cálculos" ou "Provas do trabalho".'),
      category:z.enum(['personal','office','financial']).describe('personal para documentos pessoais, office para documentos do escritório (contratos, procurações, petições), financial para comprovantes e cobranças.'),
    }).strict()).min(1).max(20),
  }).strict();
  return {
    id:'client_folder_save',kind:'tool',requestSchema:schema,
    description:'Guardar na pasta do cliente, do jeito que vieram, arquivos anexados nesta conversa: imagens, Word, Excel, texto, áudio, vídeo e outros. Informe o CPF ou CNPJ que a pessoa digitou e, para cada arquivo, um título que identifique o documento e a pasta. Para PDFs que precisam ser separados, girados ou juntados, use o preparo de documentos com destino na pasta do cliente.',
    async run(request){
      let value:unknown;
      try{value=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
      const input=schema.safeParse(value);
      if(!input.success)throw new ServiceError('invalid_request',400);
      scope.signal.throwIfAborted();
      await scope.authorize();
      const unavailable:string[]=[],deliveries:{id:string;ref:string;fileName:string;title:string;category:'personal'|'office'|'financial';open:()=>Promise<AsyncIterable<Uint8Array>>}[]=[];
      for(const file of input.data.files){
        try{
          const original=await archive.openOriginal(scope.actor,scope.conversationId,file.documentId);
          deliveries.push({id:file.documentId,ref:file.documentId,fileName:original.name,title:file.title,category:file.category,open:original.open});
        }catch(error){
          const code=publicError(error).code;
          if(code!=='document_expired'&&code!=='document_not_found'&&code!=='storage_integrity_failed')throw error;
          unavailable.push(attachments.find(item=>item.id===file.documentId)?.name??file.documentId);
        }
      }
      let result:DeliveredDocuments={client:null,saved:[],failed:[]};
      if(deliveries.length){
        await scope.authorize();
        result=await folders.deliver(scope.actor,input.data.cpf,deliveries);
        await link(result);
      }
      for(const delivery of deliveries){
        if(result.client&&!result.failed.includes(delivery.fileName)){saved(delivery.id);await archive.discardOriginal(scope.actor,delivery.id).catch(()=>{});}
      }
      const folder={personal:'Pessoais',office:'Escritório',financial:'Financeiro'} as const;
      return {
        specialistId:'client_folder_save',
        text:JSON.stringify(result.client||!deliveries.length
          ?{client:result.client?.name??null,saved:result.saved.map(item=>({name:item.name,folder:folder[item.category as keyof typeof folder]??item.category})),
            failed:result.failed,unavailable,...(unavailable.length?{note:'Arquivos indisponíveis expiraram ou não pertencem a esta conversa; peça para anexar de novo.'}:{})}
          :{client:null,note:'Nenhum cliente cadastrado com este CPF/CNPJ; nada foi guardado. Cadastre o cliente para guardar os arquivos na pasta dele.',unavailable}),
        sources:result.client?deliveries.map(item=>({id:'document:'+item.id,label:item.fileName})):[],
      };
    },
  };
}

const folders={personal:'Pessoais',office:'Escritório',financial:'Financeiro',process:'Processos'} as const;
const states={ready:'contexto pronto',stored:'ainda sem contexto',processing:'contexto em montagem',failed:'leitura falhou'} as const;

/**
 * Finds documents in the client's folder and opens one: the first time a document is opened its context is built
 * (transcription, what it is, reading issues) and kept for every later use. The person gets a download below the reply.
 */
export function clientFolderConsult(
  folders_:Pick<ClientDocuments,'find'>,
  archive:Pick<DocumentArchive,'clientContext'>,
  scope:AgentExecutionScope,
  userMessages:readonly string[],
):Specialist[]{
  const documents=findPersonDocuments(userMessages).slice(0,20);
  if(!documents.length)return [];
  const known=new Map<string,{name:string;mime_type:string;byte_size:number}>();
  const findSchema=z.object({
    cpf:z.enum(documents as [string,...string[]]).describe('CPF ou CNPJ do cliente, como a pessoa informou, só dígitos.'),
    search:z.string().trim().max(80).nullable().describe('Termo para o título ou o tipo do documento, como "CNH" ou "contrato"; null para listar tudo.'),
    category:z.enum(['personal','office','financial','process']).nullable(),
  }).strict();
  const openSchema=z.object({documentId:z.uuid().describe('ID de um documento retornado por client_folder_find.')}).strict();
  const parse=<T extends z.ZodType>(schema:T,request:string):z.output<T>=>{
    let value:unknown;try{value=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
    const input=schema.safeParse(value);if(!input.success)throw new ServiceError('invalid_request',400);return input.data;
  };
  const attachment=(id:string,item:{name:string;mime_type:string;byte_size:number;processing_state?:string;coverage?:string})=>({
    id,name:item.name,mimeType:item.mime_type,bytes:Number(item.byte_size),state:item.processing_state??'stored',coverage:item.coverage??'pending',area:'client' as const,
  });
  return [{
    id:'client_folder_find',kind:'tool',requestSchema:findSchema,
    description:'Localizar documentos guardados na pasta do cliente pelo CPF ou CNPJ que a pessoa digitou, com termo opcional para o título ou o tipo. Retorna título, pasta, tipo identificado e se o contexto já existe. Use antes de client_folder_open.',
    async run(request){
      const input=parse(findSchema,request);
      await scope.authorize();
      const page=await folders_.find(scope.actor,input.cpf,{search:input.search??'',category:input.category??undefined});
      for(const item of page.items)known.set(item.id,item);
      return {specialistId:'client_folder_find',
        text:JSON.stringify(page.client?{client:page.client.name,documents:page.items.map(item=>({id:item.id,title:item.title,folder:folders[item.category as keyof typeof folders],kind:item.kind,type:item.mime_type,context:states[item.processing_state as keyof typeof states]??item.processing_state})),hasMore:page.hasMore}
          :{client:null,note:'Nenhum cliente cadastrado com este CPF ou CNPJ.'}),
        sources:page.items.map(item=>({id:'document:'+item.id,label:item.title}))};
    },
  },{
    id:'client_folder_open',kind:'tool',requestSchema:openSchema,
    description:'Abrir um documento da pasta do cliente para responder sobre ele ou entregá-lo à pessoa. Na primeira vez monta o contexto do documento (transcrição, o que é, problemas de leitura) e o guarda; depois reaproveita. Retorna o entendimento; para o texto integral use document_read com o mesmo ID. O documento aparece para download abaixo da resposta.',
    async run(request){
      const input=parse(openSchema,request);
      await scope.authorize();
      const {item}=await archive.clientContext(scope.actor,input.documentId,scope.signal,scope.authorize);
      const listed=known.get(input.documentId)??item;
      return {specialistId:'client_folder_open',
        text:JSON.stringify({id:input.documentId,name:item.name,coverage:item.coverage,analysis:item.analysis?{kind:item.analysis.kind,summary:item.analysis.summary,points:item.analysis.points,uncertainties:item.analysis.uncertainties,issues:item.analysis.issues}:null,
          note:item.coverage==='none'?'Arquivo guardado sem leitura do conteúdo; descreva-o pelo nome e pelo tipo.':'Para o texto integral, use document_read com este ID.'}),
        sources:[{id:'document:'+input.documentId,label:item.name}],
        retrievedDocuments:[attachment(input.documentId,{...listed,processing_state:item.processing_state,coverage:item.coverage})]};
    },
  }];
}

