export class ServiceError extends Error {
  /**
   * detail: what the outside service answered (status and its own message), for the log and the audit event of the
   * failure. Never a credential, a document's content or personal data; it does not reach the person's screen.
   */
  constructor(public readonly code: string, public readonly status = 503, public readonly detail?: string) { super(code); }
}
/**
 * Lack of credit at a paid provider (models, voice): the code names the provider, so the failure notice tells the person
 * which account to top up or which provider to switch away from.
 */
export const BILLING_PROVIDERS={openai:'OpenAI',anthropic:'Anthropic',elevenlabs:'ElevenLabs'} as const;
export type BillingProvider=keyof typeof BILLING_PROVIDERS;
export const billingError=(provider:BillingProvider)=>new ServiceError('provider_billing_'+provider,402);
/** The notice of a billing failure code, or null for any other code. */
export function billingNotice(code:string|undefined|null):string|null{
  const provider=code?.startsWith('provider_billing_')?code.slice('provider_billing_'.length):null;
  if(!provider||!Object.hasOwn(BILLING_PROVIDERS,provider))return null;
  return `A ${BILLING_PROVIDERS[provider as BillingProvider]} recusou o pedido por falta de crédito na conta. Troque o provedor ou recarregue o saldo e tente de novo.`;
}
export function documentRunNotice(code:string):string|null {
  if(code==='database_session_capacity')return 'O banco atingiu o limite de conexões durante o tratamento. Você pode tentar novamente em instantes.';
  if(code==='gpu_window_too_short')return 'O horário programado para desligar o modelo está próximo. Ligue o modelo com uma janela maior e tente novamente.';
  if(code==='document_model_unavailable'||code==='gpu_unavailable'||code==='provider_unavailable')return 'O modelo de documentos ficou indisponível. Você pode tentar quando ele estiver pronto.';
  if(code==='document_read_failed')return 'A leitura dos documentos foi interrompida. Você pode tentar o tratamento novamente quando o modelo estiver disponível.';
  if(code==='document_transcription_incomplete')return 'O modelo não conseguiu terminar a transcrição visual de um dos anexos.';
  return billingNotice(code);
}
export function publicError(error: unknown): ServiceError {
  if(error instanceof ServiceError)return error;
  const driver=error as {code?:string;message?:string}|null;
  if(driver?.code==='57014'&&/statement timeout/i.test(driver.message??''))
    return new ServiceError('database_statement_timeout',503,'O banco interrompeu a operação ao atingir seu tempo limite.');
  if(driver?.code==='53300'||(driver?.code==='XX000'&&/MaxClientsInSessionMode|pool_size.*session|max clients reached/i.test(driver.message??'')))
    return new ServiceError('database_session_capacity',503,'Limite de conexões simultâneas do banco atingido.');
  if(driver?.code==='42501')return new ServiceError('access_denied',403);
  if(driver?.code==='23505')return new ServiceError('duplicate_record',409);
  const known:Record<string,number>={workflow_context_not_found:404,workflow_context_conflict:409,invalid_workflow_contribution:400,knowledge_conflict:409,knowledge_proposal_conflict:409,training_not_found:404,knowledge_files_limit:409,instruction_not_found:404,instruction_conflict:409,document_not_found:404,document_conflict:409,document_busy:409,folder_not_found:404,memory_not_found:404,memory_conflict:409,conversation_not_found:404,run_not_found:404,request_conflict:409,
    conversation_busy:409,run_not_pending:409,run_already_started:409,context_conflict:409,context_too_large:413,
    invalid_request:400,invalid_model_response:502};
  if(['P0001','22023'].includes(driver?.code??'')&&Object.hasOwn(known,driver?.message??''))
    return new ServiceError(driver!.message!,known[driver!.message!]);
  return new ServiceError('unavailable');
}
