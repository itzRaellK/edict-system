import {z} from 'zod';
import {findCpfs} from '../cpf.js';
import type {DocumentArchive} from '../document-processing/archive.js';
import {ServiceError} from '../errors.js';
import type {AgentExecutionScope} from './execution-contract.js';
import type {Specialist} from './sophia-contract.js';

export function documentLookup(archive:Pick<DocumentArchive,'listByCpf'>,scope:AgentExecutionScope,userMessages:readonly string[]):Specialist|null{
  const cpfs=findCpfs(userMessages).slice(0,20);
  if(!cpfs.length)return null;
  const schema=z.object({cpf:z.enum(cpfs as [string,...string[]]),documentType:z.string().trim().max(80).nullable()}).strict();
  return {
    id:'document_lookup_by_cpf',kind:'tool',requestSchema:schema,
    description:'Localizar PDFs já guardados e disponíveis para consulta pelo CPF informado pelo usuário. Use ao pedir para trazer, localizar ou baixar documentos de um cliente. Se a pessoa indicar um tipo específico como CNH, use documentType para restringir. Use null quando a pessoa pedir os documentos do CPF em geral.',
    async run(request){
      let value:unknown;
      try{value=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
      const input=schema.safeParse(value);
      if(!input.success)throw new ServiceError('invalid_request',400);
      scope.signal.throwIfAborted();
      await scope.authorize();
      const page=await archive.listByCpf(scope.actor,input.data.cpf,{limit:20,documentType:input.data.documentType??''});
      const sources=page.items.map(document=>({id:'document:'+document.id,label:'Documento encontrado'}));
      const names=page.items.map(document=>document.name.replace(/^\d{3}\.?\d{3}\.?\d{3}-?\d{2} - /,''));
      return {specialistId:'document_lookup_by_cpf',text:JSON.stringify({found:page.items.length,names,hasMore:page.nextOffset!==null}),
        sources,retrievedDocuments:page.items};
    },
  };
}
