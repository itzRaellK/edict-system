import {ServiceError} from '../errors.js';
import type {RecordDatabase} from '../record-management.js';

/** Hard delete of pleadings, by their id or by client; returns the files that leave storage after the commit. */
export async function deletePleadings(db:RecordDatabase,by:'id'|'client_id',id:string):Promise<string[]>{
  const {rows:pleadings}=await db.query<{id:string}>(`SELECT id FROM pleadings.pleadings_overview WHERE ${by}=$1`,[id]);
  if(!pleadings.length){if(by==='id')throw new ServiceError('pleading_not_found',404);return [];}
  const ids=pleadings.map(item=>item.id),{rows}=await db.query<{storage_key:string}>('SELECT storage_key FROM pleadings.drafts WHERE pleading_id=ANY($1::uuid[])',[ids]);
  await db.query('DELETE FROM pleadings.pleadings WHERE id=ANY($1::uuid[])',[ids]);
  return rows.map(row=>row.storage_key);
}
