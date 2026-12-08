import {createHash} from 'node:crypto';
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {BrowserWindow} from 'electron';
import type {DesktopAuth} from './auth.cjs';

export type VoiceEvent=
 |{type:'ready'}
 |{type:'partial';text:string}
 |{type:'committed';text:string}
 |{type:'error';code:string}
 |{type:'closed'}
 |{type:'wake';audio:ArrayBuffer[]}
 |{type:'wake-error';code:string}
 |{type:'model';phase:'start'|'progress'|'done'|'failed';received?:number;total:number};
type Result<T>={ok:true;data:T}|{ok:false;code:string};
type TranscriptionSession={token?:unknown;model?:unknown;language?:unknown;sampleRate?:unknown;url?:unknown};

const MAX_SPEECH_BYTES=12*1024*1024;
/**
 * Version of the kept phrases on disk: change it when the voice or the model of the backend changes, so the phrases are
 * made again with the new one.
 */
const KEPT_VERSION='marianne-multilingual_v2-seed-1';
/** Seconds of silence that end a sentence; long enough for a pause to think without cutting the person off. */
const SILENCE_SECONDS=1.2;

/**
 * Voice conversation of the Sophia in the main process: the realtime transcription socket (opened with a single-use
 * token from the backend, never the ElevenLabs key) and the speech of the replies. The page only sends microphone
 * audio and receives text events.
 */
export class VoiceBridge {
 private socket:WebSocket|null=null;
 private generation=0;
 private sampleRate=16000;
 constructor(private readonly auth:DesktopAuth,private readonly window:()=>BrowserWindow|null,private readonly appDirectory?:string){}
 private keptPath(text:string){return this.appDirectory?join(this.appDirectory,'.cache','voice','phrases',createHash('sha256').update(KEPT_VERSION+'\n'+text).digest('hex')+'.mp3'):null;}

 emit(event:VoiceEvent){const owner=this.window();if(owner&&!owner.isDestroyed())owner.webContents.send('voice:event',event);}

 private ready:{session:Promise<TranscriptionSession|null>;until:number}|null=null;
 /** A single-use transcription token (valid 15 minutes) requested in advance, so a call by name connects sooner. */
 prepare(){
  if(this.ready&&Date.now()<this.ready.until)return;
  const session=this.requestSession();
  this.ready={session,until:Date.now()+12*60*1000};
  void session.then(value=>{if(!value&&this.ready?.session===session)this.ready=null;});
 }
 private async requestSession():Promise<TranscriptionSession|null>{
  try{
   const response=await this.auth.backendFetch('/v1/voice/transcription-token',{method:'POST'});
   if(!response?.ok)return null;
   return await response.json() as TranscriptionSession;
  }catch{return null;}
 }

 async start():Promise<Result<null>>{
  this.stop();
  const generation=++this.generation;
  try{
   // A prepared token is used once; otherwise one is requested now.
   const prepared=this.ready&&Date.now()<this.ready.until?this.ready.session:null;this.ready=null;
   const session=(prepared?await prepared:null)??await this.requestSession();
   if(!session)return {ok:false,code:'unavailable'};
   if(typeof session.token!=='string'||typeof session.model!=='string'||typeof session.language!=='string'||typeof session.url!=='string'
    ||!session.url.startsWith('wss://api.elevenlabs.io/')||!Number.isInteger(session.sampleRate))return {ok:false,code:'unavailable'};
   if(generation!==this.generation)return {ok:false,code:'cancelled'};
   this.sampleRate=session.sampleRate as number;
   const url=new URL(session.url);
   for(const [key,value] of Object.entries({model_id:session.model,token:session.token,audio_format:'pcm_'+this.sampleRate,language_code:session.language,
    commit_strategy:'vad',vad_silence_threshold_secs:String(SILENCE_SECONDS)}))url.searchParams.set(key,value);
   const socket=new WebSocket(url);this.socket=socket;
   return await new Promise<Result<null>>(resolve=>{
    let started=false;
    socket.onmessage=message=>{
     if(generation!==this.generation)return;
     let event:{message_type?:string;text?:unknown;error?:unknown};
     try{event=JSON.parse(String(message.data));}catch{return;}
     if(event.message_type==='session_started'){started=true;this.emit({type:'ready'});resolve({ok:true,data:null});return;}
     if(event.message_type==='partial_transcript'&&typeof event.text==='string'){this.emit({type:'partial',text:event.text});return;}
     if(event.message_type==='committed_transcript'&&typeof event.text==='string'){if(event.text.trim())this.emit({type:'committed',text:event.text.trim()});return;}
     // Error events carry only a code to the page; their messages stay out.
     if(event.message_type&&typeof event.error==='string'){this.emit({type:'error',code:event.message_type});if(!started)resolve({ok:false,code:event.message_type});}
    };
    socket.onerror=()=>{if(generation!==this.generation)return;if(!started)resolve({ok:false,code:'unavailable'});else this.emit({type:'error',code:'connection'});};
    socket.onclose=()=>{if(generation!==this.generation)return;this.socket=null;if(!started)resolve({ok:false,code:'unavailable'});this.emit({type:'closed'});};
   });
  }catch{return {ok:false,code:'unavailable'};}
 }

 /** One chunk of 16-bit mono PCM from the microphone; dropped when no session is open. */
 audio(chunk:unknown){
  const socket=this.socket;
  if(!socket||socket.readyState!==WebSocket.OPEN||!(chunk instanceof Uint8Array||chunk instanceof ArrayBuffer))return;
  const bytes=Buffer.from(chunk instanceof ArrayBuffer?new Uint8Array(chunk):chunk);
  if(!bytes.length||bytes.length>256*1024)return;
  socket.send(JSON.stringify({message_type:'input_audio_chunk',audio_base_64:bytes.toString('base64'),commit:false,sample_rate:this.sampleRate}));
 }

 stop(){
  this.generation++;
  const socket=this.socket;this.socket=null;
  if(socket&&socket.readyState<=WebSocket.OPEN)socket.close();
 }

 /**
  * The audio of one reply (or one part of it), as MP3 bytes. `keep` marks the short fixed phrases (greetings, waiting,
  * farewells): they are made once and kept on this computer, so they sound the same every time and cost nothing again.
  */
 async speak(input:unknown):Promise<Result<Uint8Array>>{
  const value=(input&&typeof input==='object'?input:{}) as {text?:unknown;voice?:unknown;previous?:unknown;next?:unknown;expressive?:unknown;keep?:unknown};
  const kept=value.keep===true&&typeof value.text==='string'&&value.text.length<=200&&value.voice===undefined?this.keptPath(value.text):null;
  if(kept){const bytes=await readFile(kept).catch(()=>null);if(bytes?.length)return {ok:true,data:new Uint8Array(bytes)};}
  const result=await this.fetchSpeech(value);
  if(kept&&result.ok){
   // Written to a temporary name first, so a half-written file is never read as a phrase.
   const partial=kept+'.'+process.pid+'.part';
   await mkdir(join(kept,'..'),{recursive:true}).then(()=>writeFile(partial,result.data)).then(()=>rename(partial,kept)).catch(()=>{});
  }
  return result;
 }
 private async fetchSpeech(value:{text?:unknown;voice?:unknown;previous?:unknown;next?:unknown;expressive?:unknown}):Promise<Result<Uint8Array>>{
  const neighbour=(item:unknown)=>item===undefined||typeof item==='string'&&item.length<=2500;
  if(typeof value.text!=='string'||!value.text.trim()||value.text.length>2500||value.voice!==undefined&&(typeof value.voice!=='string'||!/^[a-z]{2,20}$/.test(value.voice))||!neighbour(value.previous)||!neighbour(value.next)||value.expressive!==undefined&&typeof value.expressive!=='boolean')return {ok:false,code:'validation'};
  try{
   const response=await this.auth.backendFetch('/v1/voice/speech',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({text:value.text,...(value.voice?{voice:value.voice}:{}),...(value.previous?{previous:value.previous}:{}),...(value.next?{next:value.next}:{}),...(value.expressive?{expressive:true}:{})}),signal:AbortSignal.timeout(60000)});
   if(!response)return {ok:false,code:'denied'};
   if(!response.ok||!response.body)return {ok:false,code:'unavailable'};
   const chunks:Uint8Array[]=[];let size=0;
   for await(const chunk of response.body){size+=chunk.length;if(size>MAX_SPEECH_BYTES)return {ok:false,code:'too_large'};chunks.push(chunk);}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
   return {ok:true,data:bytes};
  }catch{return {ok:false,code:'unavailable'};}
 }
}
