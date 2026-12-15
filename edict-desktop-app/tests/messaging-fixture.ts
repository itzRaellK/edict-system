import type {IncomingMessage,ServerResponse} from 'node:http';
import type {MessagingConversation,MessagingMessage} from '../shared/messaging';

const id=(value:number)=>`d2300000-0000-4000-8000-${String(value).padStart(12,'0')}`;
const names=['Atendimento','Financeiro','RH','Comercial'];
const channel={channelName:'WhatsApp de teste',provider:'simulated'} as const;
const date=(second:number)=>new Date(Date.UTC(2026,11,15,9,0,second)).toISOString();
const lastReply='Se surgir alguma dúvida até quarta, me chama por aqui.';
const recentMessages=[
  {body:'Bom dia! Chegou uma nova notificação no Meu INSS.',outbound:false},
  {body:'Bom dia, Marina. Você conseguiu agendar a perícia?',outbound:true},
  {body:'Se precisar, confiro com você os documentos.',outbound:true},
  {body:'Consegui, sim. Ficou para quarta-feira de manhã.',outbound:false},
  {body:'Já separei a identidade e os laudos.',outbound:false},
  {body:'Ótimo. Quer conferir a lista comigo?',outbound:true},
  {body:'Sim. Preciso levar os documentos originais?',outbound:false},
  {body:'Também fiz exames na semana passada.',outbound:false},
  {body:'Leve um documento com foto e os laudos originais que você separou.',outbound:true},
  {body:'Se tiver exames mais recentes, vale levar também.',outbound:true},
  {body:'O comprovante do agendamento pode ser no celular?',outbound:false},
  {body:'Pode, sim.',outbound:true},
  {body:lastReply,outbound:true},
];
function message(number:number):MessagingMessage{
  const recent=recentMessages[number-33];
  return {id:id(400+number),direction:recent?.outbound?'outbound':'inbound',body:recent?.body??`Mensagem de teste ${number}`,
    occurredAt:date(number*18),deliveryStatus:recent?.outbound?'delivered':null,deliveryCode:null};
}
const contextDate=date(15);
const contextEvents=[{
  id:'interaction-'+id(705),event:'interaction',title:'Retorno sobre a perícia',body:'O escritório orientou a cliente sobre o agendamento.',
  pending:'Conferir os laudos na próxima conversa.',occurred_at:contextDate,author:'Edict',demands:[],details:{},
},{
  id:'document-'+id(706),event:'document',title:'Laudo médico',body:'Laudo recebido e aguardando leitura.',
  pending:null,occurred_at:contextDate,author:'Edict',demands:[],details:{reading:'stored'},
}];
const contacts=[
  ['Marina Costa',lastReply],['Carlos Almeida','Recebi o comprovante, obrigado pela ajuda.'],
  ['Rafaela Mendes','Já mandei os documentos pelo WhatsApp.'],['André Ribeiro','Podemos conversar de manhã?'],
  ['Luana Santos','Qual é o endereço para a perícia?'],['Pedro Rocha','Confirmado. Até quarta!'],
  ['Helena Ferreira','Vou conferir e retorno por aqui.'],['Tiago Oliveira','Preciso atualizar meu contato.'],
  ['Camila Martins','Já consegui acessar, obrigada.'],['Eduardo Lima','Posso enviar o arquivo por aqui?'],
  ['Patrícia Gomes','Obrigada pelo retorno.'],['Bruno Teixeira','Anotei o horário.'],
];
const conversations=Array.from({length:101},(_,index):MessagingConversation=>({id:id(200+index),contactName:contacts[index]?.[0]??`Contato ${index+1}`,
  lastMessageAt:date(810-index*540),preview:contacts[index]?.[1]??'Mensagem de teste',messageCount:index===0?45:1,...channel}));

let simulation:MessagingConversation|undefined;
let simulatedMessages:MessagingMessage[];
const heldReplies=new Map<string,Promise<void>>();
export const messagingCalls:{path:string;query:string;method:string;authenticated:boolean}[]=[];
export function resetMessagingFixture(){messagingCalls.length=0;simulation=undefined;simulatedMessages=[];}
export function holdMessagingReply(endpoint:string){
  const {promise,resolve}=Promise.withResolvers<void>();
  heldReplies.set(endpoint,promise);
  return ()=>{heldReplies.delete(endpoint);resolve();};
}

export async function serveMessagingFixture(request:IncomingMessage,response:ServerResponse){
  const {pathname,searchParams,search}=new URL(request.url!,'http://localhost');
  const authenticated=Boolean(request.headers.authorization?.startsWith('Bearer eyJ'));
  messagingCalls.push({path:pathname,query:search,method:request.method??'',authenticated});
  const json=(value:unknown)=>response.end(JSON.stringify(value));
  if(!authenticated)return response.writeHead(401).end('{}');
  await heldReplies.get(pathname.split('/').at(-1)??'');
  if(pathname==='/v1/messaging/views')return json({views:names.map((name,index)=>({id:id(index+1),name,
    total:index===0?101:index===3&&simulation?1:0,queues:index===3?[{id:id(13),name:'Comercial externo'},{id:id(14),name:'Comercial online'}]:[{id:id(index+10),name}]}))});
  if(pathname==='/v1/messaging/conversations'){
    const query=searchParams.get('search');
    if(searchParams.get('viewId')===id(4))return json({rows:simulation?[simulation]:[],nextCursor:null});
    if(searchParams.get('viewId')!==id(1))return json({rows:[],nextCursor:null});
    if(query)return json({rows:conversations.filter(row=>row.contactName===query),nextCursor:null});
    return searchParams.has('after')?json({rows:conversations.slice(100),nextCursor:null}):json({rows:conversations.slice(0,100),nextCursor:'next'});
  }
  if(pathname===`/v1/messaging/conversations/${id(200)}/context`){
    return json({link:'client',events:contextEvents,processes:[{id:id(704),action:'Benefício por incapacidade',stage:'Perícia',
      activity:'Aguardando perícia',situation:'Em andamento',number:null,updatedAt:contextDate}]});
  }
  if(pathname===`/v1/messaging/conversations/${id(200)}/briefing`&&request.method==='POST'){
    return json({points:[
      {category:'processes',text:'O processo de benefício por incapacidade está aguardando perícia.',sources:[{title:'Benefício por incapacidade',date:contextDate}]},
      {category:'documents',text:'O laudo médico foi recebido e está aguardando leitura.',sources:[{title:'Laudo médico',date:contextDate}]},
      {category:'records',text:'O escritório registrou que precisa conferir os laudos na próxima conversa.',sources:[{title:'Retorno sobre a perícia',date:contextDate}]},
    ]});
  }
  if(pathname===`/v1/messaging/conversations/${id(200)}/messages`){
    const before=searchParams.get('before');
    const end=before?Number(before):45;
    const start=Math.max(0,end-20);
    return json({rows:Array.from({length:end-start},(_,index)=>message(start+index+1)),nextCursor:start?String(start):null});
  }
  if(pathname==='/v1/messaging/simulations'&&request.method==='POST'){
    let raw='';for await(const chunk of request)raw+=chunk;
    const input=JSON.parse(raw);
    if(input.queueId!==id(14))return response.writeHead(400).end('{}');
    simulation={id:id(600),contactName:input.name,preview:input.body,messageCount:1,lastMessageAt:date(50*18),...channel};
    simulatedMessages=[{...message(50),id:input.id,body:input.body}];
    return json({conversation:simulation});
  }
  if(simulation&&pathname===`/v1/messaging/conversations/${simulation.id}/context`){
    return json({link:null,processes:[],events:[]});
  }
  if(simulation&&pathname===`/v1/messaging/conversations/${simulation.id}/messages`){
    if(request.method==='GET')return json({rows:simulatedMessages,nextCursor:null});
    let raw='';for await(const chunk of request)raw+=chunk;
    const input=JSON.parse(raw);
    const sent:MessagingMessage={...message(51),body:input.body,id:input.id,direction:'outbound',deliveryStatus:'delivered'};
    simulatedMessages.push(sent);
    simulation={...simulation,preview:sent.body,messageCount:simulatedMessages.length,lastMessageAt:sent.occurredAt};
    return json({message:sent,conversation:simulation});
  }
  return response.writeHead(404).end('{}');
}
