import {spawn} from 'node:child_process';
import {readFile,rm} from 'node:fs/promises';

/** Small preview images only: up to 320 px wide JPEG, never more than 3 MB (usually tens of KB). */
export const THUMBNAIL_WIDTH=320;
export const THUMBNAIL_LIMIT_BYTES=3*1024*1024;
export type ThumbnailKind='image'|'video'|'pdf';

export function thumbnailKind(mime:string):ThumbnailKind|null {
 if(mime==='application/pdf')return 'pdf';
 if(mime.startsWith('image/'))return 'image';
 if(mime.startsWith('video/'))return 'video';
 return null;
}

export type Runner=(command:string,args:string[],timeoutMs:number,limitBytes?:number)=>Promise<Buffer>;
/** Runs a converter and returns its stdout; any failure, timeout or oversized output rejects. */
export const runTool:Runner=(command,args,timeoutMs,limitBytes=THUMBNAIL_LIMIT_BYTES)=>new Promise((resolve,reject)=>{
 const child=spawn(command,args,{stdio:['ignore','pipe','ignore']});
 const chunks:Buffer[]=[];let size=0;
 const timer=setTimeout(()=>child.kill('SIGKILL'),timeoutMs);
 child.stdout.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>limitBytes){child.kill('SIGKILL');return;}chunks.push(chunk);});
 child.on('error',error=>{clearTimeout(timer);reject(error);});
 child.on('close',code=>{clearTimeout(timer);if(code===0&&size>0&&size<=limitBytes)resolve(Buffer.concat(chunks));else reject(new Error('tool_failed'));});
});

const scale=`scale='min(${THUMBNAIL_WIDTH},iw)':-2`;
/**
 * ffmpeg reads images and the first second of videos; poppler renders the first PDF page.
 * Office documents, audio and other files keep their type icon.
 */
export async function createThumbnail(path:string,kind:ThumbnailKind,run:Runner=runTool):Promise<Buffer|null>{
 try{
  if(kind==='pdf'){
   const prefix=path+'-page';
   try{
    await run('pdftoppm',['-f','1','-l','1','-scale-to',String(THUMBNAIL_WIDTH),'-jpeg','-jpegopt','quality=70','-singlefile',path,prefix],60000).catch(error=>{if((error as Error).message!=='thumbnail_failed')throw error;});
    const image=await readFile(prefix+'.jpg');
    return image.length&&image.length<=THUMBNAIL_LIMIT_BYTES?image:null;
   }finally{await rm(prefix+'.jpg',{force:true});}
  }
  const frame=(seek:string[])=>run('ffmpeg',['-v','error',...seek,'-i',path,'-frames:v','1','-vf',scale,'-f','image2pipe','-vcodec','mjpeg','-q:v','6','pipe:1'],60000);
  if(kind==='video')return await frame(['-ss','1']).catch(()=>frame([]));
  return await frame([]);
 }catch{return null;}
}
