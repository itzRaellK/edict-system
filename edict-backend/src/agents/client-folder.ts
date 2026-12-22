import {z} from 'zod';
import {ServiceError,publicError} from '../errors.js';
import {findPersonDocuments} from '../cpf.js';
import type {ClientDocuments,DeliveredDocuments} from '../client-documents.js';
import {FolderTarget,caseLabel,describeCases} from '../client-folders.js';
import type {DocumentArchive,DocumentSearchScope} from '../document-processing/archive.js';
import {documentAllowed,outOfScope} from '../document-processing/access.js';
import type {AgentExecutionScope} from './execution-contract.js';
import type {Specialist} from './sophia-contract.js';

/**
 * A CPF/CNPJ in its standard mask: the form personal numbers come back in from the model (personal-data.ts), so the
 * tools list the documents typed by the person in it and take the digits back.
 */
export const maskDocumentFull=(document:string)=>document.length===14?document.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'):document.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');
/** Part of a CPF/CNPJ, enough for the person to tell homonyms apart without the model seeing the whole number. */
export function maskDocument(document:string){
  return document.length===11?'***.'+document.slice(3,6)+'.'+document.slice(6,9)+'-**':'**.'+document.slice(2,5)+'.'+document.slice(5,8)+'/****-**';
}
const plain=(text:string)=>text.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{Diacritic}/gu,'');
const wordsOf=(text:string)=>plain(text).split(/[^\p{L}\p{N}]+/u).filter(word=>word.length>=3);
/** Similarity of two words, 0 to 1, by edit distance. */
function wordSimilarity(a:string,b:string){
  if(a===b)return 1;
  let previous=Array.from({length:b.length+1},(_,index)=>index);
  for(let i=1;i<=a.length;i++){
    const row=[i];
    for(let j=1;j<=b.length;j++)row[j]=Math.min(previous[j]!+1,row[j-1]!+1,previous[j-1]!+(a[i-1]===b[j-1]?0:1));
    previous=row;
  }
  return 1-previous[b.length]!/Math.max(a.length,b.length);
}
/**
 * Clients with a name close to the one given: each word (and its first three letters) is looked up alone, and the
 * results are ranked by how close every given word is to a word of the name. Up to five, the closest first.
 */
async function similarClients(lookup:ClientLookup,actor:AgentExecutionScope['actor'],name:string){
  const words=[...new Set(wordsOf(name))].slice(0,4);
  if(!words.length)return [];
  const terms=[...new Set(words.flatMap(word=>[word,word.slice(0,3)]))];
  const found=new Map<string,{name:string;document:string}>();
  for(const results of await Promise.all(terms.map(term=>lookup(actor,term).catch(()=>[]))))for(const item of results)found.set(item.document,item);
  return [...found.values()]
    .map(item=>{const own=wordsOf(item.name);return {item,score:words.reduce((sum,word)=>sum+Math.max(0,...own.map(other=>wordSimilarity(word,other))),0)/words.length};})
    .filter(entry=>entry.score>=0.6).sort((a,b)=>b.score-a.score).slice(0,5).map(entry=>entry.item);
}
export type ClientLookup=(actor:AgentExecutionScope['actor'],name:string)=>Promise<{name:string;document:string}[]>;
/**
 * The client by the name the person wrote: one active client gives its CPF/CNPJ; none, many or homonyms give the note
 * the model shows to the person (homonyms with part of the document, to choose).
 */
export async function resolveClientByName(lookup:ClientLookup,actor:AgentExecutionScope['actor'],name:string):Promise<{document:string;name:string}|{note:Record<string,unknown>}>{
  const clients=await lookup(actor,name);
  if(clients.length===1)return {document:clients[0]!.document,name:clients[0]!.name};
  if(!clients.length){
    // No exact match: the name may have been misheard (voice) or misspelled. Similar names are offered to confirm.
    const similar=await similarClients(lookup,actor,name);
    if(similar.length)return {note:{client:null,candidates:similar.map(item=>({name:item.name,document:maskDocument(item.document)})),
      note:'Nenhum cliente com esse nome exato; estes têm nome parecido (o nome pode ter sido digitado ou ouvido errado). Pergunte se é um deles, pelo nome, antes de continuar; não diga que o cliente não existe.'}};
  }
  return {note:!clients.length?{client:null,note:'Nenhum cliente ativo com esse nome. Peça o CPF ou CNPJ ou o nome completo.'}
    :clients.length>10?{client:null,note:'Muitos clientes com esse nome. Peça o nome completo ou o CPF ou CNPJ.'}
    :{client:null,candidates:clients.map(item=>({name:item.name,document:maskDocument(item.document)})),note:'Mais de um cliente com esse nome. Pergunte qual deles, mostrando os nomes e o trecho do documento, ou peça o CPF ou CNPJ.'}};
}

export interface OriginalFile {documentId:string;title:string;category:'personal'|'office'|'financial'}
/**
 * Stores chat attachments, as they are, in the client's folder ("{CPF/CNPJ} - {title}.{ext}"): shared by the save tool
 * and by the treatment, for the files that need no treatment. Originals that expired are told back as unavailable;
 * each saved original is removed from the chat storage.
 */
export async function saveOriginals(
  archive:Pick<DocumentArchive,'openOriginal'|'discardOriginal'>,
  folders:Pick<ClientDocuments,'deliver'>,
  scope:AgentExecutionScope&{conversationId:string},
  attachments:readonly {id:string;name:string}[],
  files:readonly OriginalFile[],
  cpf:string,
  saved:(id:string)=>void,
  link:(delivered:DeliveredDocuments)=>Promise<void>,
  target?:FolderTarget|null,
){
  const unavailable:string[]=[],deliveries:{id:string;ref:string;fileName:string;title:string;category:'personal'|'office'|'financial';open:()=>Promise<AsyncIterable<Uint8Array>>}[]=[];
  for(const file of files){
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
    result=await folders.deliver(scope.actor,cpf,deliveries,target);
    await link(result);
  }
  for(const delivery of deliveries){
    if(result.client&&!result.failed.includes(delivery.fileName)){saved(delivery.id);await archive.discardOriginal(scope.actor,delivery.id).catch(()=>{});}
  }
  return {result,unavailable,deliveries};
}

/**
 * Saves chat attachments, as they are, to the client's folder: images, Word, Excel, text, audio, video and any other
 * type the folder accepts. A requested treatment (PDFs and images grouped, rotated and converted) goes through the preparation.
 * The client comes from the CPF/CNPJ the person typed or, without it, from the client's name; the stored name is "{CPF/CNPJ} - {title}.{ext}".
 */
export function clientFolderSave(
  archive:Pick<DocumentArchive,'openOriginal'|'discardOriginal'>,
  folders:Pick<ClientDocuments,'deliver'|'clientsByName'|'find'|'place'>,
  scope:AgentExecutionScope&{conversationId:string},
  attachments:readonly {id:string;name:string}[],
  userMessages:readonly string[],
  saved:(id:string)=>void,
  link:(delivered:DeliveredDocuments)=>Promise<void>,
):Specialist|null{
  const documents=findPersonDocuments(userMessages).slice(0,20);
  if(!attachments.length)return null;
  const ids=attachments.map(item=>item.id);
  const schema=z.object({
    cpf:(documents.length?z.enum(documents.map(maskDocumentFull) as [string,...string[]]).nullable():z.null()).describe('CPF ou CNPJ do cliente, como a pessoa informou; null quando ela informou só o nome.'),
    client:z.string().trim().min(2).max(120).nullable().optional().describe('Nome do cliente como a pessoa escreveu, quando ela não informou o CPF ou CNPJ; null quando houver CPF ou CNPJ.'),
    files:z.array(z.object({
      documentId:z.enum(ids as [string,...string[]]),
      title:z.string().trim().min(1).max(120).describe('Título do documento, sem CPF e sem extensão: o que ele é, como "CNH frente e verso", "Planilha de cálculos" ou "Provas do trabalho".'),
      category:z.enum(['personal','office','financial']).describe('personal para documentos pessoais, office para documentos do escritório (contratos, procurações, petições), financial para comprovantes e cobranças. Vale quando folder é null.'),
    }).strict()).min(1).max(20),
    folder:FolderTarget.nullable().optional().describe('Pasta que a pessoa pediu para estes arquivos: a do processo, Financeiro (com pasta própria ou a do processo), Pessoais ou Escritório. Null quando ela não disse; aí vale category de cada arquivo.'),
  }).strict();
  return {
    id:'client_folder_save',kind:'tool',requestSchema:schema,
    description:'Guardar na pasta do cliente, do jeito que vieram e sem tratamento, arquivos anexados nesta conversa: imagens, Word, Excel, texto, áudio, vídeo e outros. Só use para PDFs e imagens quando a pessoa pedir para salvar sem tratar. Informe o CPF ou CNPJ que a pessoa digitou ou, sem ele, o nome do cliente e, para cada arquivo, um título que identifique o documento e a pasta. Se ela pediu a pasta do processo ou uma pasta do Financeiro, informe em folder. Quando a pessoa pedir para tratar documentos (separar, girar, juntar frente e verso ou converter imagens em PDF), use o preparo de documentos com destino na pasta do cliente.',
    async run(request){
      let value:unknown;
      try{value=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
      const input=schema.safeParse(value);
      if(!input.success)throw new ServiceError('invalid_request',400);
      scope.signal.throwIfAborted();
      await scope.authorize();
      let cpf=input.data.cpf?input.data.cpf.replace(/\D/g,''):null;
      if(!cpf){
        if(!input.data.client)throw new ServiceError('invalid_request',400);
        const found=await resolveClientByName((actor,name)=>folders.clientsByName(actor,name),scope.actor,input.data.client);
        if('note' in found)return {specialistId:'client_folder_save',sources:[],text:JSON.stringify({...found.note,saved:[]})};
        cpf=found.document;
      }
      const target=input.data.folder??null,asked=target?await folders.place(scope.actor,cpf,target):null;
      if(asked&&'note' in asked)return {specialistId:'client_folder_save',sources:[],text:JSON.stringify(asked.note)};
      const {result,unavailable,deliveries}=await saveOriginals(archive,folders,scope,attachments,input.data.files,cpf,saved,link,target);
      // An attachment without its original was usually already treated or saved (the original is removed then):
      // the folder contents show what is there, so nothing already saved is asked again.
      let inFolder:{client:string|null;documents:string[]}|undefined;
      if(unavailable.length){
        const page=await folders.find(scope.actor,cpf,{}).catch(()=>null);
        if(page?.client)inFolder={client:page.client.name,documents:page.items.map(item=>item.title)};
      }
      const unavailableNote=inFolder
        ?'Esses anexos não têm mais o original nesta conversa: em geral já foram tratados ou guardados antes, e o original é apagado depois disso. Confira em folderDocuments o que já está na pasta do cliente; diga o que já foi guardado e só peça para anexar de novo o que não estiver lá.'
        :'Arquivos indisponíveis expiraram ou não pertencem a esta conversa; peça para anexar de novo.';
      return {
        specialistId:'client_folder_save',
        text:JSON.stringify(result.client||!deliveries.length
          ?{client:result.client?.name??null,saved:result.saved.map(item=>({name:item.name,folder:item.folder??item.category})),
            failed:result.failed,unavailable,...(unavailable.length?{note:unavailableNote,...(inFolder?{folderDocuments:inFolder.documents}:{})}:{})}
          :inFolder?{client:inFolder.client,saved:[],unavailable,note:unavailableNote,folderDocuments:inFolder.documents}
          :{client:null,note:'Nenhum cliente cadastrado com este CPF/CNPJ; nada foi guardado. Cadastre o cliente para guardar os arquivos na pasta dele.',unavailable}),
        sources:result.client?deliveries.map(item=>({id:'document:'+item.id,label:item.fileName})):[],
      };
    },
  };
}

const folders={personal:'Pessoais',office:'Escritório',financial:'Financeiro',process:'Processos'} as const;
const stopwords=new Set(['de','da','do','das','dos','documento','documentos','arquivo','arquivos','cliente','para','com','sem','uma','um']);
const states={ready:'contexto pronto',stored:'ainda sem contexto',processing:'contexto em montagem',failed:'leitura falhou'} as const;

/**
 * Finds documents in the client's folder and opens one: the first time a document is opened its context is built
 * (transcription, what it is, reading issues) and kept for every later use. The document is shown to the person below the reply.
 */
export function clientFolderConsult(
  folders_:Pick<ClientDocuments,'find'|'clientsByName'>,
  archive:Pick<DocumentArchive,'clientContext'>,
  scope:AgentExecutionScope,
  userMessages:readonly string[],
):Specialist[]{
  const documents=findPersonDocuments(userMessages).slice(0,20);
  const known=new Map<string,{name:string;mime_type:string;byte_size:number;has_thumbnail?:boolean}>();
  const findSchema=z.object({
    cpf:(documents.length?z.enum(documents.map(maskDocumentFull) as [string,...string[]]).nullable():z.null()).describe('CPF ou CNPJ do cliente, como a pessoa informou; null quando ela informou só o nome.'),
    client:z.string().trim().min(2).max(120).nullable().describe('Nome do cliente como a pessoa escreveu, quando ela não informou o CPF ou CNPJ; null quando houver CPF ou CNPJ.'),
    search:z.string().trim().max(80).nullable().describe('Termo para o título ou o tipo do documento, como "CNH" ou "contrato"; null para listar tudo.'),
    category:z.enum(['personal','office','financial','process']).nullable().describe('Só quando a pessoa disse a pasta; null nos demais casos. Sem o termo na pasta dita, a busca segue nas outras pastas do cliente.'),
  }).strict();
  const openSchema=z.object({documentId:z.uuid().describe('ID retornado por client_folder_find ou ref de um documento retornado pelo administrador de contexto.')}).strict();
  const parse=<T extends z.ZodType>(schema:T,request:string):z.output<T>=>{
    let value:unknown;try{value=JSON.parse(request);}catch{throw new ServiceError('invalid_request',400);}
    const input=schema.safeParse(value);if(!input.success)throw new ServiceError('invalid_request',400);return input.data;
  };
  const attachment=(id:string,item:{name:string;mime_type:string;byte_size:number;processing_state?:string;coverage?:string;has_thumbnail?:boolean})=>({
    id,name:item.name,mimeType:item.mime_type,bytes:Number(item.byte_size),state:item.processing_state??'stored',coverage:item.coverage??'pending',area:'client' as const,thumbnail:!!item.has_thumbnail,
  });
  return [{
    id:'client_folder_find',kind:'tool',requestSchema:findSchema,
    description:'Localizar documentos guardados na pasta do cliente pelo CPF ou CNPJ que a pessoa digitou ou, sem ele, pelo nome do cliente, com termo opcional para o título ou o tipo. Com homônimos, devolve os candidatos para a pessoa escolher. Retorna título, pasta, tipo identificado e se o contexto já existe. Use para localizar ou mostrar o arquivo quando ainda não tiver a referência.',
    async run(request){
      const input=parse(findSchema,request);
      await scope.authorize();
      let cpf=input.cpf?input.cpf.replace(/\D/g,''):null;
      if(!cpf){
        if(!input.client)throw new ServiceError('invalid_request',400);
        // By name: one active client goes on; homonyms are listed with part of the document for the person to choose.
        const found=await resolveClientByName((actor,name)=>folders_.clientsByName(actor,name),scope.actor,input.client);
        if('note' in found)return {specialistId:'client_folder_find',sources:[],text:JSON.stringify(found.note)};
        cpf=found.document;
      }
      const search=input.search?.trim()??'',asked=input.category??undefined;
      // Up to three attempts before saying nothing was found: the whole term, each of its words, then the whole folder.
      const look=async(category:typeof asked)=>{
        let page=await folders_.find(scope.actor,cpf,{search,category}),match:'term'|'words'|'all'='term';
        if(page.client&&!page.items.length&&search){
          const words=[...new Set(search.toLocaleLowerCase('pt-BR').split(/[^\p{L}\p{N}]+/u).filter(word=>word.length>=3&&!stopwords.has(word)))];
          const found=new Map<string,typeof page.items[number]>();
          for(const word of words.slice(0,5))for(const item of (await folders_.find(scope.actor,cpf,{search:word,category})).items)found.set(item.id,item);
          if(found.size){page={...page,items:[...found.values()],hasMore:false};match='words';}
          else{page=await folders_.find(scope.actor,cpf,{search:'',category});match='all';}
        }
        return {page,match};
      };
      // A folder is a narrowing, never a reason to miss a document: without the term in it, every folder of the client is searched.
      let {page,match}=await look(asked),widened=false;
      if(asked&&page.client&&(match==='all'||!search&&!page.items.length)){({page,match}=await look(undefined));widened=true;}
      for(const item of page.items)known.set(item.id,item);
      const notes={term:undefined,words:'Nenhum título tem o termo inteiro; estes têm parte dele.',
        all:'Nenhum título tem o termo; estes são todos os documentos do cliente, de todas as pastas. Escolha pelo título e pelo tipo o que corresponde ao pedido antes de dizer que não existe.'};
      const elsewhere=widened&&match!=='all'?{elsewhere:'Não estava na pasta pedida; estes são das outras pastas do cliente. Diga em qual pasta cada um está.'}:{};
      // A single document matching the whole term is already shown to the person (below the reply, or on screen by voice):
      // asking to see it needs no other step; client_folder_open is only for its content.
      const single=match==='term'&&search&&page.items.length===1?page.items[0]!:null;
      const shown=single?{note:'Este é o único documento com o termo e já aparece para a pessoa. Para só mostrar ou entregar, responda sem abri-lo; use client_folder_open apenas se precisar do conteúdo.'}:{};
      return {specialistId:'client_folder_find',
        text:JSON.stringify(page.client?{client:page.client.name,documents:page.items.map(item=>({id:item.id,title:item.title,folder:folders[item.category as keyof typeof folders],kind:item.kind,type:item.mime_type,context:states[item.processing_state as keyof typeof states]??item.processing_state})),hasMore:page.hasMore,...(notes[match]?{note:notes[match]}:{}),...elsewhere,...shown}
          :{client:null,note:'Nenhum cliente cadastrado com este CPF ou CNPJ.'}),
        sources:page.items.map(item=>({id:'document:'+item.id,label:item.title})),
        ...(single?{retrievedDocuments:[attachment(single.id,single)]}:{})};
    },
  },{
    id:'client_folder_open',kind:'tool',requestSchema:openSchema,
    description:'Abrir um documento da pasta do cliente para responder sobre ele ou entregá-lo à pessoa. Na primeira vez monta o contexto do documento (transcrição, o que é, problemas de leitura) e o guarda; depois reaproveita. Retorna o entendimento; para o texto integral use document_read com o mesmo ID. O documento fica à vista da pessoa abaixo da resposta (por voz, na tela).',
    async run(request){
      const input=parse(openSchema,request);
      await scope.authorize();
      // Only a document shown in this request (its client's listing, search or context): an id from elsewhere could be of any client.
      if(!documentAllowed(input.documentId))return {specialistId:'client_folder_open',text:JSON.stringify(outOfScope(input.documentId)),sources:[]};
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


/**
 * Who a document search is about (document_search): the CPF/CNPJ the person typed or the client's name, as the folder
 * tools resolve it, and optionally one of that client's processes. Homonyms, an unknown client and a process that is not
 * the client's come back as a question for the person, never as a search in every client's documents.
 */
export function clientDocumentScope(folders:Pick<ClientDocuments,'clientByDocument'|'clientsByName'|'caseOf'>,
  actor:AgentExecutionScope['actor'],userMessages:readonly string[]):DocumentSearchScope{
  const typed=findPersonDocuments(userMessages).slice(0,20);
  return {
    documents:typed.map(maskDocumentFull),
    async resolve({cpf,client:name,process}){
      let document=cpf?cpf.replace(/\D/g,''):null;
      if(document&&!typed.includes(document))return {note:{client:null,note:'Use o CPF ou CNPJ exatamente como a pessoa informou nesta conversa.'}};
      if(!document){
        const found=await resolveClientByName((owner,text)=>folders.clientsByName(owner,text),actor,name!);
        if('note' in found)return found;
        document=found.document;
      }
      const client=await folders.clientByDocument(actor,document);
      if(!client)return {note:{client:null,note:'Nenhum cliente ativo com este CPF ou CNPJ. Confirme o número com a pessoa.'}};
      if(!process)return {clientId:client.id,client:client.name,caseId:null,process:null};
      const match=await folders.caseOf(actor,client.id,process);
      if('item' in match)return {clientId:client.id,client:client.name,caseId:match.item.id,process:caseLabel(match.item)};
      return {note:{client:client.name,
        note:!match.all.length?'Este cliente não tem processo cadastrado. Pergunte se a pesquisa pode ser em todos os documentos dele.'
          :match.found.length?'Mais de um processo deste cliente corresponde ao pedido. Pergunte em qual deles pesquisar.'
          :'Nenhum processo deste cliente corresponde ao que foi dito. Mostre os processos dele e pergunte em qual pesquisar.',
        processos:describeCases(match.found.length?match.found:match.all)}};
    },
  };
}
