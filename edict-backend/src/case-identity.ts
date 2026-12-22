/**
 * How a process is told to the person (decisão do usuário em 22/12/2026): its action type and its number, the CNJ with
 * the mask or the protocol, or that it has no number yet. Every source of processes the Sophia reads gives it ready.
 */
export const formatCNJ=(value:string)=>value.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/,'$1-$2.$3.$4.$5.$6');

export function caseIdentity(type:string|null|undefined,lawsuit:string|null|undefined,protocol:string|null|undefined){
  const kind=type?.trim()||'Processo',number=lawsuit?formatCNJ(lawsuit):null;
  return {identificacao:number?`${kind}, processo nº ${number}`:protocol?`${kind}, protocolo ${protocol}`:`${kind}, sem número cadastrado`,numero:number,protocolo:protocol??null};
}

/** The same rule wherever processes reach the Sophia. */
export const CASE_IDENTITY_RULE='Ao listar ou citar processos, use identificacao: tipo de ação e número CNJ, ou o protocolo. Sem número, diga que ainda não há número cadastrado; nunca invente um número. Depois de identificar um processo na conversa, chame-o pelo tipo de ação, sem repetir o número sem necessidade; se houver mais de um processo do mesmo tipo de ação, use o número sempre que for preciso para não haver dúvida.';
