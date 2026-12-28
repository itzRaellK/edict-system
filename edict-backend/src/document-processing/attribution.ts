import {traceStep} from '../traces.js';

/**
 * Attribution of the document work (docs/plans/pipeline-documental-integrado.md, etapa 2): each stage of the treatment is a step
 * of the trace ("document.inspection", "document.grouping", "document.facts", ...) with the lot (source), the pages and the
 * document it worked on; the model calls inside it are its child steps, with model, tokens and duration. Cost lives only in the
 * model calls, so a call shared by several documents (a grouping of the whole lot) is counted once: `shared` marks it, and any
 * split per document is a report decision, never a second record. A reused result is a step without model calls (`reused`).
 * Ids and page numbers only: no text of the document.
 */
export interface DocumentWork {
  source:string|null;
  pages:readonly number[];
  /** Position of the document in the lot, when the step is about one document. */
  document?:number;
  /** One call for pages of more than one document (inspection batch, grouping). */
  shared?:boolean;
  reused?:boolean;
  /** How the pages were read when no model call happens: text route of the triage, or blank page told by code. */
  method?:'text'|'blank';
  /** Routing of the triage (text route): one decision per page, the time it took and how many vision calls it avoided. */
  routing?:{ms:number;visionAvoided:number;fallback:string|null;decisions:readonly RoutingDecision[]};
  /** What the code fixed in the model's grouping before using it (a page in a document and in reviewPages, a missing page). */
  adjustments?:readonly string[];
}
/** route: where the page went; reason: why; vision: true when the page stays with the vision (the fallback). */
export interface RoutingDecision {page:number;route:'text'|'blank'|'vision'|'kept';reason:string;signals?:unknown}
export function documentStep<T>(stage:string,work:DocumentWork,run:()=>Promise<T>):Promise<T>{
  return traceStep('tool','document.'+stage,JSON.stringify(work),run,()=>({output:null}));
}
/** A stage done without a model call (a result reused from a checkpoint, or pages read by code). */
export function documentRecord(stage:string,work:DocumentWork):Promise<void>{
  return documentStep(stage,work,async()=>undefined);
}
