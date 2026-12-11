import {execFile} from 'node:child_process';
import {mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import OpenAI from 'openai';
import {zodTextFormat} from 'openai/helpers/zod';
import type {RunResult} from '../contracts.js';
import type {VaultSecrets} from '../integrations/vault.js';
import {executionSettings,localModelUrl,resolveModel} from '../settings.js';
import type {RunPodControl} from '../integrations/runpod.js';
import {ServiceError} from '../errors.js';
import type {ModelCall,ModelProvider} from './provider.js';
import {neutralMessages,type NeutralPart} from './model-input.js';

const run=promisify(execFile);
type ChatPart={type:'text';text:string}|{type:'image_url';image_url:{url:string}};
/** The text ends in a short unit repeated many times (a loop): the rest of the answer would be the same. */
export function looping(text:string):boolean{
  const tail=text.slice(-240);
  if(tail.length<240)return false;
  for(let size=1;size<=16;size++){
    const unit=tail.slice(-size);
    if(unit.trim()&&unit.repeat(Math.ceil(240/size)).slice(-240)===tail)return true;
    if(!unit.trim()&&tail.trim()==='')return true;
  }
  return false;
}
type ClientFactory=(apiKey:string,baseURL:string)=>Pick<OpenAI,'chat'>;

/** An image no larger than the reading needs: fewer tokens per page, so several pages fit one request. */
async function sized(bytes:Buffer,signal:AbortSignal):Promise<Buffer>{
  const side=executionSettings.integrations.local.imageMaxSide;
  const dir=await mkdtemp(join(tmpdir(),'edict-local-'));
  try{
    await writeFile(join(dir,'source'),bytes);
    await run('ffmpeg',['-v','error','-i',join(dir,'source'),'-frames:v','1','-vf',`scale='min(${side},iw)':'min(${side},ih)':force_original_aspect_ratio=decrease`,join(dir,'out.png')],{signal,timeout:60000});
    return await readFile(join(dir,'out.png'));
  }finally{await rm(dir,{recursive:true,force:true});}
}
/** PDF pages as images (the vLLM server reads images, not PDF files). */
async function pdfPages(data:Buffer,signal:AbortSignal):Promise<Buffer[]>{
  const settings=executionSettings.integrations.local;
  const dir=await mkdtemp(join(tmpdir(),'edict-local-'));
  try{
    await writeFile(join(dir,'source.pdf'),data);
    await run('pdftoppm',['-r',String(settings.pdfDpi),'-scale-to',String(settings.imageMaxSide),'-png',join(dir,'source.pdf'),join(dir,'page')],{signal,timeout:120000});
    const names=(await readdir(dir)).filter(name=>name.startsWith('page')&&name.endsWith('.png')).sort();
    return Promise.all(names.map(name=>readFile(join(dir,name))));
  }finally{await rm(dir,{recursive:true,force:true});}
}

/**
 * Our own vision model (docs/plans/modelo-local-em-gpu.md): a vLLM server with an OpenAI-compatible chat API, rented by
 * the hour. It reads document images and pages that must not leave for the cloud providers, so text and images go as
 * they are (no markers): the reading it returns is what the other providers later receive, pseudonymized. Structured
 * answers are guided by the call's schema on the server and checked here again with the same Zod schema.
 */
export class LocalProvider implements ModelProvider {
  constructor(
    private readonly vault:Pick<VaultSecrets,'local'>,
    private readonly createClient:ClientFactory=(apiKey,baseURL)=>new OpenAI({apiKey,baseURL,maxRetries:0,timeout:executionSettings.agents.requestTimeoutMs}),
    /** The pod of our own models (runpod.pods): its address, the start when stopped and the automatic stop while in use. */
    private readonly pod:Pick<RunPodControl,'ensure'|'touch'|'main'>,
  ){}
  private async parts(part:NeutralPart,signal:AbortSignal):Promise<ChatPart[]>{
    if(part.kind==='text')return [{type:'text',text:part.text}];
    const images=part.kind==='pdf'?await pdfPages(Buffer.from(part.data,'base64'),signal):[await sized(Buffer.from(part.data,'base64'),signal)];
    return images.map(image=>({type:'image_url',image_url:{url:'data:image/png;base64,'+image.toString('base64')}}));
  }
  async respond(call:ModelCall):Promise<RunResult>{
    const model=resolveModel(call.model);
    if(model?.provider!=='local')throw new ServiceError('model_not_configured');
    const url=localModelUrl(model.id,(await this.pod.main()).podId);
    const client=this.createClient(await this.vault.local(),url);
    this.pod.touch();
    const started=performance.now();
    const messages:OpenAI.ChatCompletionMessageParam[]=[{role:'system',content:call.instructions}];
    for(const message of neutralMessages(call.input)){
      const content=(await Promise.all(message.parts.map(part=>this.parts(part,call.signal)))).flat();
      messages.push(message.role==='assistant'?{role:'assistant',content:content.map(part=>part.type==='text'?part.text:'').join('\n')}:{role:'user',content});
    }
    const format=call.schema?zodTextFormat(call.schema,call.schemaName??'local_response'):undefined;
    const limit=call.maxOutputTokens??executionSettings.agents.maxOutputTokens;
    const once=async():Promise<RunResult>=>{try{
      // Streamed: the RunPod proxy closes a request that sends nothing for ~100 s (524), and a dense page takes longer.
      const generate=async(penalty:number)=>{
        const stream=await client.chat.completions.create({
          model:model.id,messages,temperature:0,max_tokens:limit,stream:true,frequency_penalty:penalty,stream_options:{include_usage:true},
          ...(format?{response_format:{type:'json_schema',json_schema:{name:format.name,schema:format.schema as Record<string,unknown>,strict:true}}}:{}),
        },{signal:call.signal,...(call.timeoutMs?{timeout:call.timeoutMs}:{})});
        const result={text:'',finish:null as string|null,served:model.id,inputTokens:0,outputTokens:0,loop:false};
        for await(const chunk of stream){
          result.served=chunk.model||result.served;
          const choice=chunk.choices[0];
          if(choice?.delta?.content){
            result.text+=choice.delta.content;
            if(looping(result.text)){stream.controller.abort();return {...result,loop:true};}
          }
          if(choice?.finish_reason)result.finish=choice.finish_reason;
          if(chunk.usage){result.inputTokens=chunk.usage.prompt_tokens;result.outputTokens=chunk.usage.completion_tokens;}
        }
        return result;
      };
      // A loop is stopped as soon as it shows; one new attempt goes with the stronger penalty, which ends it.
      const local=executionSettings.integrations.local;
      let result=await generate(local.frequencyPenalty);
      if(result.loop){
        console.warn(JSON.stringify({event:'provider.repetition',model:model.id,retry:local.loopPenalty}));
        result=await generate(local.loopPenalty);
        if(result.loop){
          console.warn(JSON.stringify({event:'provider.incomplete',model:model.id,status:'repetition',outputTokens:null,limit}));
          throw new ServiceError('model_incomplete',502);
        }
      }
      const {text,finish,served,inputTokens,outputTokens}=result;
      if(finish==='length'||!text.trim()){
        console.warn(JSON.stringify({event:'provider.incomplete',model:model.id,status:finish,outputTokens,limit}));
        throw new ServiceError('model_incomplete',502);
      }
      if(call.schema){
        let parsed:unknown;try{parsed=JSON.parse(text);}catch{parsed=undefined;}
        if(!call.schema.safeParse(parsed).success){
          console.warn(JSON.stringify({event:'provider.incomplete',model:model.id,status:'schema_mismatch',outputTokens,limit}));
          throw new ServiceError('model_incomplete',502);
        }
      }
      console.info(JSON.stringify({event:'provider.completed',model:model.id,ms:Math.round(performance.now()-started),inputTokens,outputTokens}));
      return {text,model:served,inputTokens,outputTokens};
    }catch(error){
      if(error instanceof ServiceError)throw error;
      if(call.signal.aborted)throw new ServiceError('run_timeout',504);
      const status=error instanceof OpenAI.APIError?error.status??null:null;
      const reason=status===400&&error instanceof Error?error.message.replace(/\d{4,}/g,'#').slice(0,400):undefined;
      console.warn(JSON.stringify({event:'provider.failed',model:model.id,kind:error instanceof Error?error.constructor.name:'unknown',status,...(reason?{reason}:{})}));
      if(status===401||status===403)throw new ServiceError('integration_unavailable');
      if(status===429)throw new ServiceError('provider_limit',429);
      if(status&&status>=400&&status<500&&status!==408)throw new ServiceError('provider_request_invalid',502);
      // Pod stopped or still loading the model (502/503/connection refused).
      throw new ServiceError('provider_unavailable',502);
    }};
    try{return await once();}
    catch(error){
      // A stopped pod is started (a few minutes with the model loading) and the call goes once more.
      if(!(error instanceof ServiceError)||error.code!=='provider_unavailable')throw error;
      // Without the RunPod key (or with the start refused), the reading keeps failing as the provider unavailable.
      try{await this.pod.ensure(url,call.signal);}
      catch(failure){if(failure instanceof ServiceError&&failure.code==='run_timeout')throw failure;throw error;}
      return once();
    }
  }
}
