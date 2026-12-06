import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runTool,type Runner} from '../thumbnails.js';
import {executionSettings} from '../settings.js';

/**
 * Image formats outside JPG/PNG (WEBP, HEIC, TIFF, BMP, GIF, AVIF) become one PNG so they enter the treatment like any
 * photo. ffmpeg (already in the backend image for thumbnails) reads them; null when this build cannot decode the file,
 * so the caller keeps it as it is instead of failing the batch.
 */
export async function imageToPng(bytes:Buffer,extension:string,run:Runner=runTool):Promise<Buffer|null>{
 const directory=await mkdtemp(join(tmpdir(),'edict-convert-'));
 try{
  const path=join(directory,'source.'+extension.replace(/[^a-z0-9]/g,''));
  await writeFile(path,bytes,{mode:0o600});
  const signature=Buffer.from([137,80,78,71,13,10,26,10]),limit=executionSettings.documents.maxFileBytes*4;
  const png=await run('ffmpeg',['-v','error','-i',path,'-frames:v','1','-f','image2pipe','-vcodec','png','pipe:1'],120000,limit).catch(()=>null);
  if(png?.subarray(0,8).equals(signature))return png;
  // HEIC/HEIF (iPhone photos): this ffmpeg build has no HEIF reader, so libheif converts them.
  if(!['heic','heif','avif'].includes(extension))return null;
  const output=join(directory,'converted.png');
  await run('heif-convert',[path,output],120000,1024*1024).catch(()=>null);
  const converted=await readFile(output).catch(()=>null);
  return converted&&converted.length<=limit&&converted.subarray(0,8).equals(signature)?converted:null;
 }catch{return null;}
 finally{await rm(directory,{recursive:true,force:true});}
}
