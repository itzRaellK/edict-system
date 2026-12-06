import {createHash} from 'node:crypto';
import {createWriteStream} from 'node:fs';
import {mkdir,readFile,rename,rm} from 'node:fs/promises';
import {dirname,join} from 'node:path';

/**
 * Local activation model (Vosk, small Portuguese, Apache 2.0): downloaded by the app the first time the activation is
 * turned on, into .cache/voice (outside Git), and checked by SHA-256 before use; a mismatch is discarded.
 */
const MODEL_URL='https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-pt-0.3.tar.gz';
const MODEL_SHA256='499771532fc4c5fc9d7657003a4193275c7f3561a6ccda9226f1d427c010887c';
export const MODEL_BYTES=32440432;
const sha=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');

export class WakeModel {
 private downloading:Promise<Uint8Array|null>|null=null;
 constructor(private readonly appDirectory:string){}
 private get path(){return join(this.appDirectory,'.cache','voice','vosk-model-small-pt.tar.gz');}

 /** The model bytes, downloading them first when missing or invalid; `progress` reports the download. */
 async load(progress:(event:{phase:'start'|'progress'|'done'|'failed';received?:number;total:number})=>void):Promise<Uint8Array|null>{
  const existing=await readFile(this.path).catch(()=>null);
  if(existing&&sha(existing)===MODEL_SHA256)return new Uint8Array(existing);
  this.downloading??=this.download(progress).finally(()=>{this.downloading=null;});
  return this.downloading;
 }

 private async download(progress:Parameters<WakeModel['load']>[0]){
  const partial=this.path+'.download';
  progress({phase:'start',total:MODEL_BYTES});
  try{
   await mkdir(dirname(this.path),{recursive:true});
   const response=await fetch(MODEL_URL,{signal:AbortSignal.timeout(10*60*1000)});
   if(!response.ok||!response.body)throw new Error('download_failed');
   const total=Number(response.headers.get('content-length'))||MODEL_BYTES,hash=createHash('sha256'),file=createWriteStream(partial,{mode:0o600});
   let received=0,reported=0;
   for await(const chunk of response.body){
    received+=chunk.length;if(received>MODEL_BYTES*2)throw new Error('too_large');
    hash.update(chunk);if(!file.write(chunk))await new Promise<void>(resolve=>file.once('drain',()=>resolve()));
    const now=Date.now();if(now-reported>150){reported=now;progress({phase:'progress',received,total});}
   }
   await new Promise<void>((resolve,reject)=>file.end((error?:Error|null)=>error?reject(error):resolve()));
   if(hash.digest('hex')!==MODEL_SHA256)throw new Error('integrity_failed');
   await rename(partial,this.path);
   progress({phase:'done',received,total});
   return new Uint8Array(await readFile(this.path));
  }catch{
   await rm(partial,{force:true});
   progress({phase:'failed',total:MODEL_BYTES});
   return null;
  }
 }
}
