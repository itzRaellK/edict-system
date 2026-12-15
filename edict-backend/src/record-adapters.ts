import {clientRecordAdapter} from './client-records.js';
import type {RemoveObjects} from './client-removal.js';
import {demandRecordAdapter,interactionRecordAdapter} from './context-records.js';
import {leadRecordAdapter} from './lead-records.js';
import {caseRecordAdapter} from './case-records.js';

/** Preparation and confirmation use the same set of record types. */
export function recordAdapters({defaultUnit,removeObjects}:{defaultUnit?:{id:string;name:string}|null;removeObjects?:RemoveObjects}={}){
  return [
    clientRecordAdapter(defaultUnit,removeObjects),
    leadRecordAdapter(defaultUnit),
    interactionRecordAdapter(defaultUnit),
    demandRecordAdapter(),
    caseRecordAdapter(),
  ];
}
