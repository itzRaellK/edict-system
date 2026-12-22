import {clientRecordAdapter} from './client-records.js';
import type {RemoveObjects} from './client-removal.js';
import {demandRecordAdapter,interactionRecordAdapter} from './context-records.js';
import {leadRecordAdapter} from './lead-records.js';
import {caseRecordAdapter} from './case-records.js';
import {pleadingRecordAdapter} from './pleading-records.js';
import type {Pleadings} from './pleadings/service.js';
import type {DocumentArchive} from './document-processing/archive.js';

/** Preparation and confirmation use the same set of record types. */
/** pleadings and archive: only where confirmations run (the API); preparing a pleading card needs neither. */
export function recordAdapters({defaultUnit,removeObjects,pleadings,archive}:{defaultUnit?:{id:string;name:string}|null;removeObjects?:RemoveObjects;
  pleadings?:Pick<Pleadings,'create'|'generate'|'correct'|'correctUploaded'>;archive?:Pick<DocumentArchive,'openOriginal'>}={}){
  return [
    clientRecordAdapter(defaultUnit,removeObjects),
    leadRecordAdapter(defaultUnit),
    interactionRecordAdapter(defaultUnit),
    demandRecordAdapter(),
    caseRecordAdapter(),
    pleadingRecordAdapter({pleadings,archive}),
  ];
}
