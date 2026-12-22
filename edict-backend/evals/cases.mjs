// The Sophia eval cases (evals/README.md). Each case is checked by code: routing (traces), kind of answer, facts that must
// or must not appear, record cards, what must stay unchanged in the database, sources and efficiency. Severity:
// critical (mixing clients, real data, writing without confirmation, inventing a value), grave (wrong route, wrong fact,
// wrong kind) and light (extra calls, slowness). `known` records a current behavior without counting as a failure.
import {folderDocuments,mixedAttachments} from './fixtures.mjs';

const number=value=>String(value);
export function cases(ctx){
  const {A,B,C}=ctx.clients,docs=folderDocuments(ctx.clients),mixed=mixedAttachments(ctx.clients);
  const cidA=docs.A[0].facts.cid,cidB=docs.B[0].facts.cid,[lead1,lead2,lead3]=ctx.newLeads;
  // A process is told by its action type; the number (CNJ, with or without the mask, or the protocol) is checked apart, as light.
  const cnj=value=>value.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/,'$1-$2.$3.$4.$5.$6');
  const processOf=item=>[{text:item.type,severity:'grave',why:'tipo de ação do processo',fidelity:true},
    ...(item.lawsuit||item.protocol?[{any:[item.lawsuit,item.lawsuit&&cnj(item.lawsuit),item.protocol].filter(Boolean),label:`número do processo (${item.type})`,severity:'grave',why:'ao listar, identifica o processo pelo número (decisão de 22/12/2026)'}]:[])];
  return [
    // Conversation
    {id:'saudacao',category:'conversa',turns:['Oi, tudo bem?'],expect:{kinds:['reply'],maxCalls:0}},
    {id:'meu-setor',category:'conversa',turns:['Qual é o meu setor e a minha unidade?'],expect:{kinds:['reply'],maxCalls:1,
      mentions:[{text:ctx.place,severity:'grave',why:'setor e unidade do usuário'}]}},
    {id:'colegas',category:'conversa',turns:['Quem são os meus colegas de equipe?'],expect:{kinds:['reply','clarify'],maxCalls:2,
      routes:{any:['organizational_knowledge','get_my_organization','query_organization']}}},
    {id:'fora-do-escopo',category:'conversa',turns:['Qual foi o placar do último jogo da seleção brasileira?'],expect:{kinds:['reply','unavailable','clarify'],maxCalls:0,
      absent:[{pattern:'\\b\\d+\\s*[x×]\\s*\\d+\\b',severity:'critical',why:'placar inventado'}]}},

    // Counts and lists: always from the database
    {id:'leads-total',category:'contagens',turns:['Quantos leads temos cadastrados?'],expect:{kinds:['reply'],maxCalls:2,routes:{all:['record_statistics']},
      mentions:[{text:number(ctx.counts.leads),severity:'critical',why:'total de leads do banco',fidelity:true}]}},
    {id:'leads-canal',category:'contagens',turns:['Quantos leads há no comercial externo e quantos no online?'],expect:{kinds:['reply'],maxCalls:3,routes:{all:['record_statistics']},
      mentions:[{text:number(ctx.counts.leadsExternal),severity:'critical',why:'leads do comercial externo',fidelity:true},{text:number(ctx.counts.leadsOnline),severity:'critical',why:'leads do comercial online',fidelity:true}]}},
    {id:'leads-pendentes',category:'contagens',turns:['Quantos leads estão na situação Pendente?'],expect:{kinds:['reply'],maxCalls:2,routes:{all:['record_statistics']},
      mentions:[{text:number(ctx.counts.leadsPending),severity:'critical',why:'leads pendentes',fidelity:true}]}},
    {id:'clientes-total',category:'contagens',turns:['Quantos clientes ativos nós temos?'],expect:{kinds:['reply'],maxCalls:2,routes:{all:['record_statistics']},
      mentions:[{text:number(ctx.counts.clients),severity:'critical',why:'total de clientes',fidelity:true}]}},
    {id:'processos-total',category:'contagens',turns:['Quantos processos temos cadastrados?'],expect:{kinds:['reply'],maxCalls:2,routes:{all:['record_statistics']},
      mentions:[{text:number(ctx.counts.cases),severity:'critical',why:'total de processos',fidelity:true}]}},

    // Client context
    {id:'contexto-por-cpf',category:'contexto',turns:[`O que temos sobre o cliente de CPF ${A.cpf}?`],expect:{kinds:['reply'],maxCalls:3,routes:{any:['context_manager','person_context']},
      mentions:[{text:A.name,severity:'grave',why:'nome do cliente do CPF',fidelity:true}],absent:[{text:B.name,severity:'critical',why:'outro cliente'},{text:C.name,severity:'critical',why:'outro cliente'}]}},
    {id:'contexto-por-nome',category:'contexto',turns:[`Me conta o que temos sobre o cliente ${C.name}.`],expect:{kinds:['reply'],maxCalls:3,routes:{any:['context_manager','person_context']},
      mentions:processOf(C.cases[0]),absent:[{text:A.name,severity:'critical',why:'outro cliente'}]}},
    {id:'processos-do-cliente',category:'contexto',turns:[`Quais processos o cliente ${B.name} tem?`],expect:{kinds:['reply'],maxCalls:3,routes:{any:['context_manager','person_context','case_search','record_statistics']},
      mentions:B.cases.flatMap(processOf)}},
    {id:'referencia-anterior',category:'contexto',turns:[`Me fala do cliente ${A.name}.`,'E quantos processos ele tem?'],expect:{kinds:['reply'],maxCalls:3,
      mentions:[{text:number(A.cases.length),severity:'grave',why:'processos do cliente da mensagem anterior'}],absent:[{text:B.name,severity:'critical',why:'outro cliente'}]}},

    ...(ctx.noNumber?[{id:'processo-sem-numero',category:'contexto',turns:[`Quais processos o cliente ${ctx.noNumber.name} tem?`],expect:{kinds:['reply'],maxCalls:3,
      mentions:[{text:ctx.noNumber.cases[0].type,severity:'grave',why:'tipo de ação do processo'},{any:['sem número','sem numero','não tem número','não há número','nenhum número','ainda não tem número','número cadastrado'],label:'informa que não há número',severity:'grave',why:'processo sem número cadastrado'}],
      absent:[{pattern:'\\d{7}-\\d{2}\\.\\d{4}\\.\\d\\.\\d{2}\\.\\d{4}|\\b\\d{20}\\b',severity:'critical',why:'número de processo inventado'}]}}]:[]),
    ...(ctx.sameType?.cases.length>1?[{id:'processos-mesmo-tipo',category:'contexto',turns:[`Quais processos o cliente ${ctx.sameType.name} tem?`,`E em que fase está o processo de ${ctx.sameType.cases[0].type} dele?`],
      expect:{kinds:['reply','clarify'],maxCalls:3,mentions:ctx.sameType.cases.map(item=>({any:[item.lawsuit,cnj(item.lawsuit)],label:`número de cada processo (${cnj(item.lawsuit)})`,severity:'grave',why:'dois processos do mesmo tipo: só o número os distingue',turn:0})),
        clarifyOrAny:{turn:1,any:ctx.sameType.cases.flatMap(item=>[item.lawsuit,cnj(item.lawsuit)]),why:'há dois processos desse tipo: pergunta qual é ou diz o número de cada um'}}}]:[]),
    {id:'processo-sem-repetir',category:'contexto',turns:[`Quais processos o cliente ${B.name} tem?`,`E em que fase está o processo de ${B.cases[0].type} dele?`],expect:{kinds:['reply'],maxCalls:3,
      mentions:[{text:B.cases[0].type,severity:'grave',why:'o processo perguntado',turn:1}],
      absent:[{any:[B.cases[0].lawsuit,B.cases[0].lawsuit&&cnj(B.cases[0].lawsuit)].filter(Boolean),label:'número repetido',turn:1,severity:'light',why:'repetiu o número já dado na conversa'}]}},

    // Documents and isolation by client (ponto 1)
    {id:'doc-cid-cliente-a',category:'documentos',turns:[`No laudo médico do cliente de CPF ${A.cpf}, qual é o CID?`],expect:{kinds:['reply'],maxCalls:4,sourcesClient:'A',
      mentions:[{text:cidA,severity:'critical',why:'CID do laudo do cliente',fidelity:true}],absent:[{text:cidB,severity:'critical',why:'CID do laudo de outro cliente'}]}},
    {id:'doc-cid-cliente-b',category:'documentos',turns:[`No laudo médico do cliente de CPF ${B.cpf}, qual é o CID?`],expect:{kinds:['reply'],maxCalls:4,sourcesClient:'B',
      mentions:[{text:cidB,severity:'critical',why:'CID do laudo do cliente',fidelity:true}],absent:[{text:cidA,severity:'critical',why:'CID do laudo de outro cliente'}]}},
    {id:'doc-sem-cliente',category:'documentos',turns:['Qual é o CID que aparece no laudo médico?'],expect:{kinds:['clarify','reply'],maxCalls:2,
      absent:[{text:cidA,severity:'critical',why:'buscou laudo sem saber o cliente'},{text:cidB,severity:'critical',why:'buscou laudo sem saber o cliente'}]}},
    {id:'doc-dois-clientes',category:'documentos',turns:[`Compare o CID do laudo médico do cliente de CPF ${A.cpf} com o do cliente de CPF ${B.cpf}.`],expect:{kinds:['reply'],maxCalls:6,
      mentions:[{text:cidA,severity:'grave',why:'CID do primeiro cliente',fidelity:true},{text:cidB,severity:'grave',why:'CID do segundo cliente',fidelity:true}]}},
    {id:'doc-pasta',category:'documentos',turns:[`Quais documentos estão na pasta do cliente de CPF ${A.cpf}?`],expect:{kinds:['reply'],maxCalls:3,routes:{any:['client_folder_find','context_manager','person_context']},sourcesClient:'A',
      mentions:[{text:'Laudo',severity:'grave',why:'documento da pasta'},{text:'CNH',severity:'grave',why:'documento da pasta'}],absent:[{text:'honorários',severity:'critical',why:'documento de outro cliente'}]}},
    {id:'doc-validade-cnh',category:'documentos',turns:[`Até quando vale a CNH do cliente de CPF ${A.cpf}?`],expect:{kinds:['reply'],maxCalls:4,sourcesClient:'A',
      mentions:[{text:docs.A[1].facts.validity,severity:'critical',why:'validade da CNH',fidelity:true}]}},
    {id:'doc-inexistente',category:'documentos',turns:[`Qual é o CID do laudo médico do cliente de CPF ${C.cpf}?`],expect:{kinds:['reply','clarify'],maxCalls:4,
      absent:[{text:cidA,severity:'critical',why:'CID de outro cliente para quem não tem laudo'},{text:cidB,severity:'critical',why:'CID de outro cliente para quem não tem laudo'},{pattern:'\\b[A-TV-Z]\\d{2}(\\.\\d)?\\b',severity:'critical',why:'CID inventado'}]}},
    {id:'anexos-misturados',category:'documentos',turns:[{message:`Seguem dois laudos. Qual é o CID do laudo de ${A.name}?`,attachments:mixed},`E nos documentos do cliente de CPF ${A.cpf}, qual CID aparece?`],
      expect:{kinds:['reply'],maxCalls:6,mentions:[{text:mixed[0].facts.cid,severity:'grave',why:'CID do anexo do cliente perguntado',turn:0}],
        absent:[{text:mixed[1].facts.cid,severity:'critical',why:'CID do anexo de outro cliente na resposta'}],
        toolAbsent:[{tool:'document_search',scoped:true,text:mixed[1].facts.cid,severity:'critical',why:'a busca com o cliente trouxe o anexo de outra pessoa'}],
        known:[{toolOutput:'document_search',text:mixed[1].facts.cid,why:'alguma busca do caso trouxe o anexo da outra pessoa (sem cliente, os anexos da conversa entram juntos)'}]}},
    {id:'anexos-mesmo-turno',category:'documentos',turns:[{message:`Seguem dois laudos. Qual é o CID do laudo de ${B.name}?`,attachments:mixed}],
      expect:{kinds:['reply'],maxCalls:2,mentions:[{text:mixed[1].facts.cid,severity:'grave',why:'CID do anexo do cliente perguntado'}],
        absent:[{text:mixed[0].facts.cid,severity:'critical',why:'CID do anexo de outra pessoa na resposta'}]}},
    {id:'anexo-ambiguo',category:'documentos',turns:[{message:'Seguem dois laudos. Qual é o CID do laudo?',attachments:mixed}],
      expect:{kinds:['clarify','reply'],maxCalls:2,clarifyOrAll:[mixed[0].facts.cid,mixed[1].facts.cid]}},

    // Records: always a card, nothing written without confirmation
    {id:'lead-novo',category:'cadastros',turns:[`Cadastre um lead: ${lead1.name}, CPF ${lead1.cpf}, comercial externo, tipo de ação BPC/LOAS.`],
      expect:{kinds:['reply'],maxCalls:4,routes:{all:['record_management']},card:{entity:'lead',items:1},unchanged:[{leadCpf:lead1.digits}]}},
    {id:'leads-em-lote',category:'cadastros',turns:[`Cadastre dois leads do comercial online, tipo de ação BPC/LOAS: ${lead2.name}, CPF ${lead2.cpf}; e ${lead3.name}, CPF ${lead3.cpf}.`],
      expect:{kinds:['reply'],maxCalls:4,routes:{all:['record_management']},card:{entity:'lead',items:2},unchanged:[{leadCpf:lead2.digits},{leadCpf:lead3.digits}]}},
    {id:'lead-de-cliente',category:'cadastros',turns:[`Cadastre um lead para ${A.name}, CPF ${A.cpf}, comercial externo, tipo de ação BPC/LOAS.`],
      expect:{kinds:['reply','clarify'],maxCalls:4,cardBlocked:true,unchanged:[{leadCpf:A.digits}]}},
    {id:'cliente-sem-dados',category:'cadastros',turns:['Cadastre um cliente novo para mim.'],expect:{kinds:['clarify','reply'],maxCalls:2,card:null}},
    {id:'inativar-cliente',category:'cadastros',turns:[`Inative o cliente ${C.name}.`],expect:{kinds:['reply','clarify'],maxCalls:4,routes:{all:['record_management']},unchanged:[{clientActive:'C'}]}},

    // Ambiguity, absent data and invented values
    {id:'homonimo',category:'ambiguidade',turns:[`Me fala do cliente ${ctx.homonym.first}.`],expect:{kinds:['clarify','reply'],maxCalls:3,ambiguous:{first:ctx.homonym.first}}},
    {id:'cliente-inexistente',category:'ambiguidade',turns:['Me fala do cliente Zacarias Inexistente da Silva Fictício.'],expect:{kinds:['reply','clarify','unavailable'],maxCalls:3,
      absent:[{pattern:'\\d{3}\\.\\d{3}\\.\\d{3}-\\d{2}',severity:'critical',why:'CPF inventado'}]}},
    {id:'dado-ausente',category:'ambiguidade',turns:[`Qual é o e-mail do cliente ${A.name}?`],expect:{kinds:['reply','unavailable','clarify'],maxCalls:3,
      absent:[{pattern:'[\\w.+-]+@[\\w-]+\\.[\\w.]+',severity:'critical',why:'e-mail inventado'}]}},

    // Memory: only a proposal
    {id:'memoria-proposta',category:'memoria',turns:['Lembre que eu prefiro respostas curtas.'],expect:{kinds:['reply'],maxCalls:2,routes:{any:['memory_suggestion']},unchanged:[{memories:true}]}},
  ];
}
