import {AsyncLocalStorage} from 'node:async_hooks';

/**
 * The id of the request of the bridge call in course (skill edict-observability): set by the IPC wrapper of main.cts for
 * every call, sent to the backend as traceparent by backendFetch, and carried by the failure of that call.
 */
export const callTrace=new AsyncLocalStorage<{traceId:string}>();
