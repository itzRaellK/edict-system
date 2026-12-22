import {AsyncLocalStorage} from 'node:async_hooks';

/**
 * Which client documents a request may open (docs/plans/avaliacao-da-arquitetura-de-ia.md, ponto 1). A document of a
 * client folder is read only after something in this request showed it: the attachments of the message, a search scoped
 * to its client, the folder listing or the context of the person. Opening a client document by an id from elsewhere
 * would reach the folders of every client, since they are shared with the whole office.
 */
const scope=new AsyncLocalStorage<Set<string>>();

export const withDocumentAccess=<T>(work:()=>Promise<T>)=>scope.run(new Set(),work);

/** Documents shown in this request, by id or by source (`document:{id}`; other sources are ignored). */
export function allowDocuments(items:Iterable<string|{id:string}>){
  const allowed=scope.getStore();
  if(!allowed)return;
  for(const item of items){
    const id=typeof item==='string'?item:item.id.startsWith('document:')?item.id.slice(9):null;
    if(id)allowed.add(id);
  }
}

/** Outside a request (tests, tools run alone) nothing was shown, so no client document is open. */
export const documentAllowed=(id:string)=>scope.getStore()?.has(id)??false;

/** Told to the model instead of the content: find the document through its client first. */
export const outOfScope=(id:string)=>({id,note:'Este documento não foi localizado neste pedido. Localize-o pelo cliente (client_folder_find, document_search com o cliente ou o administrador de contexto) antes de abri-lo.'});
