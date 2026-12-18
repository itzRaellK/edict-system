import {ServiceError} from './errors.js';
import type {RecordDatabase} from './record-management.js';
import {deletePleadings} from './pleadings/removal.js';

/**
 * Deleting a client for good, shared by the Clients screen and the record contract. Kept apart from client-records so
 * record-management can use it without importing the contract (which imports record-management back).
 */
/** Storage of the client folders: files of the deleted documents are removed after the deletion commits. */
export type RemoveObjects=(keys:string[])=>Promise<void>;
/** The list of what goes with the client, in words ("2 documentos, 1 processo..."), or that nothing else goes. */
export function removalText(removal:{documents:number}){
  return (removal.documents?removal.documents+(removal.documents===1?' documento da pasta, ':' documentos da pasta, '):'')+'processos e contexto próprio do cliente; o lead continua. Ação irreversível.';
}
/**
 * Documents that go with a client deleted for good, for the warning before confirming. The processes and the client's
 * own context go too, by the database, without being counted here (the backend does not read matters).
 */
export async function clientRemoval(db:RecordDatabase,clientId:string){
  const {rows}=await db.query<{documents:number}>('SELECT count(*)::int AS documents FROM documents.documents WHERE client_id=$1',[clientId]);
  return {documents:rows[0]?.documents??0};
}
/**
 * Deletes a client for good, with everything that is only theirs: the documents of the folder (rows here, files after
 * the commit), the processes and the context registered only on the client (database cascade and trigger). The lead
 * stays. The same path for the screen and for the Sophia. With a revision, only the version read is deleted.
 */
export async function deleteClient(db:RecordDatabase,clientId:string,revision:string|null,removeObjects?:RemoveObjects){
  const {rows:documents}=await db.query<{id:string}>('SELECT id FROM documents.documents WHERE client_id=$1 ORDER BY id',[clientId]);
  // The pleadings hold their case, so they go first; their drafts leave storage with the other files.
  const keys:string[]=await deletePleadings(db,'client_id',clientId);
  for(const document of documents){
    const {rows}=await db.query<{data:{key:string;thumbnail_key:string|null;context_key:string|null}}>(
      "SELECT documents.delete_client_document(current_setting('request.jwt.claim.sub')::uuid,users.current_actor_id(),$1) AS data",[document.id]);
    const removed=rows[0]!.data;keys.push(...[removed.key,removed.thumbnail_key,removed.context_key].filter((key):key is string=>!!key));
  }
  const result=revision?await db.query('DELETE FROM customers.clients WHERE id=$1 AND updated_at=$2::timestamptz',[clientId,revision])
    :await db.query('DELETE FROM customers.clients WHERE id=$1',[clientId]);
  if(!result.rowCount)throw new ServiceError(revision?'record_changed':'client_not_found',revision?409:404);
  if(keys.length&&removeObjects)db.onCommit?.(()=>removeObjects(keys));
  return {documents:documents.length};
}
