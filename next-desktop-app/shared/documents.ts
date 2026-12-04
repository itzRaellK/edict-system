import type {NavDocument,NavResult} from './nav.js';

export interface DownloadedDocument {name:string;mimeType:string;bytes:Uint8Array}
export interface DocumentPage {items:NavDocument[];nextOffset:number|null}
export interface DocumentsBridge {
  listByCpf(input:{cpf:string;offset?:number}):Promise<NavResult<DocumentPage>>;
  download(input:{id:string}):Promise<NavResult<DownloadedDocument>>;
}
