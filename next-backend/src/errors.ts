export class ServiceError extends Error {
  constructor(public readonly code: string, public readonly status = 503) { super(code); }
}
export function publicError(error: unknown): ServiceError {
  if(error instanceof ServiceError)return error;
  const driver=error as {code?:string;message?:string}|null;
  if(driver?.code==='42501')return new ServiceError('access_denied',403);
  const known:Record<string,number>={conversation_not_found:404,run_not_found:404,request_conflict:409,
    conversation_busy:409,run_not_pending:409,run_already_started:409,context_conflict:409,context_too_large:413,
    invalid_request:400,invalid_model_response:502};
  if(['P0001','22023'].includes(driver?.code??'')&&Object.hasOwn(known,driver?.message??''))
    return new ServiceError(driver!.message!,known[driver!.message!]);
  return new ServiceError('unavailable');
}
