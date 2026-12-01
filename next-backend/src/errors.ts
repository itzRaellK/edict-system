export class ServiceError extends Error {
  constructor(public readonly code: string, public readonly status = 503) { super(code); }
}
export function publicError(error: unknown): ServiceError {
  return error instanceof ServiceError ? error : new ServiceError('unavailable');
}
