import type {SophiaDocument,SophiaResult} from './sophia.js';

export interface DownloadedDocument {name:string;mimeType:string;bytes:Uint8Array}
export interface DocumentPage {items:SophiaDocument[];nextOffset:number|null}
export interface DocumentsBridge {
  listByCpf(input:{cpf:string;offset?:number}):Promise<SophiaResult<DocumentPage>>;
  download(input:{id:string}):Promise<SophiaResult<DownloadedDocument>>;
}
