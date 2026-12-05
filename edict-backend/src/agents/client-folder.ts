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
      const unavailable:string[]=[],deliveries:{id:string;fileName:string;title:string;category:'personal'|'office'|'financial';open:()=>Promise<AsyncIterable<Uint8Array>>}[]=[];
      for(const file of input.data.files){
        try{
          const original=await archive.openOriginal(scope.actor,scope.conversationId,file.documentId);
          deliveries.push({id:file.documentId,fileName:original.name,title:file.title,category:file.category,open:original.open});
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
