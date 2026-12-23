import {AsyncLocalStorage} from 'node:async_hooks';

/**
 * The gate before the first model call of a request (docs/plans/idempotencia-dos-pedidos.md, fase 3): the request records,
 * in the database, that a model is about to be called. Without that mark no provider was asked, so the request can be sent
 * again without a second charge; with it, nothing is sent again. Calls outside a request (pleadings, knowledge) pass freely.
 */
const scope=new AsyncLocalStorage<{gate?:()=>Promise<void>}>();

export const withModelGate=<T>(work:()=>Promise<T>)=>scope.run({},work);
/** Set once the request is open; every model call of the request waits for it. */
export function setModelGate(gate:()=>Promise<void>){const store=scope.getStore();if(store)store.gate=gate;}
export async function passModelGate(){await scope.getStore()?.gate?.();}
