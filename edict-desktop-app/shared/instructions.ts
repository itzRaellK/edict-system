import type {KnowledgeResult} from './knowledge-files.js';
/** Instructions for the agents: only the text (may be empty when the files say it all), up to 32,000 characters. */
export interface InstructionRow {id:string;notes:string|null;files:number;updatedAt:string}
export interface InstructionDetail {id:string;notes:string|null;revision:string}
export interface InstructionsBridge {
  list(input:{offset?:number;search?:string}):Promise<KnowledgeResult<{items:InstructionRow[];nextOffset:number|null}>>;
  get(input:{id:string}):Promise<KnowledgeResult<InstructionDetail>>;
  create(input:{id:string;notes:string}):Promise<KnowledgeResult<{id:string;updatedAt:string}>>;
  save(input:{id:string;notes:string;revision:string}):Promise<KnowledgeResult<{updatedAt:string}>>;
  remove(input:{id:string}):Promise<KnowledgeResult<null>>;
}
