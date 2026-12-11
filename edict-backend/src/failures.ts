import { publicError, ServiceError } from './errors.js';

/**
 * Global failure record of the Edict (skill docs/skills/edict-observability): any part of the system (API, worker,
 * Sophia's tools, record confirmations, background tasks, every client and its bridge) records a failure here. It goes to
 * the schema failures, apart from the audit trail: an occurrence grouped into its issue (Auditoria → Falhas). One shape,
 * one cleanup, one size limit. Recording never throws: a failure to record goes to the log only.
 *
 * Never put conversation texts, document contents, credentials or personal data in a failure: the notes are cleaned
 * (addresses, long numbers and local paths removed), but the caller chooses what goes in.
 */
export type FailureOrigin =
  | 'request'    // an API request answered with an error
  | 'tool'       // a tool or subagent inside a request of the Sophia
  | 'record'     // an item refused when a record change is confirmed
  | 'job'        // a job of the worker (Sophia's run, maintenance, schedule)
  | 'task'       // a background task of the backend (after commit, cleanup, warm up)
  | 'process'    // an error nobody handled in the API or the worker
  | 'client';    // a client of the Edict (desktop, web, mobile): screen, main process or bridge
export type FailureClient = 'desktop' | 'web' | 'mobile';
export interface Failure {
  origin: FailureOrigin;
  /** Only for origin 'client'. */
  client?: FailureClient;
  /** Error code (snake_case, error.type of OpenTelemetry); anything else becomes 'other'. With origin and where, it groups the issue. */
  code: string;
  /** Where it happened, as names: route, tool path, job name, screen, bridge channel. Never values. */
  where: string;
  /** Who was using the Edict; without a person, the Edict itself. */
  actorId?: string | null;
  /** The request of the failure, end to end (the same id of the trace and of the client's traceparent). */
  correlationId?: string | null;
  /** exception.type / exception.message / exception.stacktrace of OpenTelemetry (cleaned and cut). */
  exceptionType?: string | null;
  exceptionMessage?: string | null;
  exceptionStacktrace?: string | null;
  /** What an outside service answered (cleaned and cut). */
  detail?: string | null;
  /** Version of the client or of the backend image. */
  appVersion?: string | null;
}
type Database = { query(sql: string, params?: unknown[]): Promise<unknown> };

/** Addresses (which may carry a password), long numbers (documents, phones), e-mails and local paths never reach the record. */
export function scrubFailureText(text: string): string {
  return text
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[endereço]')
    .replace(/\d[\d.\-/]{5,}\d/g, '[número]')
    // Local file paths only (a drive letter, or a file with an extension): API routes (/v1/runpod/pods/:id) stay as they are.
    .replace(/[A-Za-z]:[\\/](?:[^\\/\s:()]+[\\/])*([^\\/\s:()]+)/g, '$1')
    .replace(/(?:file:\/\/)?\/(?:[^\\/\s:()]+\/)+([^\\/\s:()]+\.[A-Za-z0-9]{1,8})\b/g, '$1')
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, '[e-mail]');
}
export const failureCode = (code: unknown) => typeof code === 'string' && /^[a-z][a-z0-9_]{2,59}$/.test(code) ? code : 'other';
/** The code, the kind, the message and the outside answer of any thrown value (ServiceError, driver error, plain Error). */
export function describeError(error: unknown): { code: string; detail: string | null; exceptionType: string | null; exceptionMessage: string | null; exceptionStacktrace: string | null } {
  const kind = (error as Error)?.constructor?.name ?? null;
  const stack = typeof (error as Error)?.stack === 'string' ? (error as Error).stack!.split('\n').slice(1, 7).join('\n') : null;
  if (error instanceof ServiceError) return { code: failureCode(error.code), detail: error.detail ?? null, exceptionType: 'ServiceError', exceptionMessage: null, exceptionStacktrace: null };
  const driver = (error as { code?: unknown })?.code;
  return { code: failureCode(publicError(error).code), detail: typeof driver === 'string' ? `código ${driver.slice(0, 40)}` : null,
    exceptionType: kind, exceptionMessage: String((error as Error)?.message ?? '').slice(0, 200) || null, exceptionStacktrace: stack };
}
/** One shape for the id of a request everywhere: 32 hex (W3C trace id); a request id of the Sophia (UUID) loses its dashes. */
export function normalizeCorrelation(value: string | null | undefined): string | null {
  if (!value) return null;
  const compact = value.trim().toLowerCase().replace(/-/g, '');
  return /^[0-9a-f]{32}$/.test(compact) ? compact : /^[\w.:-]{1,120}$/.test(value) ? value : null;
}
const clean = (text: string | null | undefined, limit: number) => text ? scrubFailureText(text).slice(0, limit) : null;
/** The item failures.record_many receives: one shape, cleaned and cut. */
export function failureItem(failure: Failure) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return {
    origin: failure.origin, client: failure.origin === 'client' ? failure.client ?? 'desktop' : null,
    place: clean(failure.where, 300) || 'desconhecido', code: failureCode(failure.code),
    actorId: failure.actorId && uuid.test(failure.actorId) ? failure.actorId : null,
    correlationId: normalizeCorrelation(failure.correlationId),
    exceptionType: failure.exceptionType && /^[\w.$]{1,80}$/.test(failure.exceptionType) ? failure.exceptionType : null,
    exceptionMessage: clean(failure.exceptionMessage, 500), exceptionStacktrace: clean(failure.exceptionStacktrace, 2000),
    detail: clean(failure.detail, 1500), appVersion: failure.appVersion && /^[\w.+-]{1,40}$/.test(failure.appVersion) ? failure.appVersion : null,
  };
}
/**
 * Records one or more failures in one call (failures.record_many): each becomes an occurrence of its issue, grouped by
 * origin + client + where + code. Inside a transaction when given its connection.
 */
export async function recordFailures(database: Database, failures: readonly Failure[]): Promise<void> {
  if (!failures.length) return;
  try {
    for (let index = 0; index < failures.length; index += 100)
      await database.query('SELECT failures.record_many($1::jsonb)', [JSON.stringify(failures.slice(index, index + 100).map(failureItem))]);
  } catch (error) {
    console.warn(JSON.stringify({ event: 'failure.record_failed', origin: failures[0]!.origin, code: (error as { code?: string })?.code ?? null }));
  }
}
export const recordFailure = (database: Database, failure: Failure) => recordFailures(database, [failure]);

/**
 * The global recorder of a process (API or worker), set once at start; parts without a database at hand report here.
 * Before it is set, failures only reach the log.
 */
let globalDatabase: Database | null = null;
export function useFailureDatabase(database: Database) { globalDatabase = database; }
export function reportFailure(failure: Failure): Promise<void> {
  if (!globalDatabase) { console.warn(JSON.stringify({ event: 'failure.unrecorded', origin: failure.origin, code: failureCode(failure.code) })); return Promise.resolve(); }
  return recordFailure(globalDatabase, failure);
}
/** A fire-and-forget task that records its failure instead of losing it: guard(task(), 'records.after_commit'). */
export function guard(task: Promise<unknown>, where: string, actorId?: string | null): void {
  task.catch(error => { void reportFailure({ origin: 'task', where, actorId, ...describeError(error) }); });
}
const recorded = new WeakSet<object>();
/**
 * Errors nobody handled in the process (API or worker) are recorded, and the process then ends as Node would without
 * this listener (the container restarts it). A rejection is recorded first and thrown again as an uncaught exception.
 */
export function captureProcessFailures(name: 'api' | 'worker') {
  process.on('unhandledRejection', error => {
    const done = () => setImmediate(() => { if (error && typeof error === 'object') recorded.add(error); throw error; });
    void Promise.race([reportFailure({ origin: 'process', where: `${name} · unhandledRejection`, ...describeError(error) }), new Promise(resolve => setTimeout(resolve, 3000))]).finally(done);
  });
  process.on('uncaughtExceptionMonitor', error => {
    if (recorded.has(error)) return;
    void reportFailure({ origin: 'process', where: `${name} · uncaughtException`, ...describeError(error) });
  });
}
