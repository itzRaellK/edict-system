import {Readable} from 'node:stream';
import type {ReadableStream as WebReadableStream} from 'node:stream/web';
import {ServiceError,billingError} from './errors.js';

/** ElevenLabs without credit or with an unpaid invoice answers 402, or 401 with quota_exceeded or payment_issue: a billing failure, not an unavailable service. */
async function voiceFailure(response:Response|null|undefined):Promise<ServiceError>{
  if(response?.status===402)return billingError('elevenlabs');
  if(response?.status===401){
    const body=await response.clone().json().catch(()=>null) as {detail?:{status?:string;type?:string}}|null;
    if(['quota_exceeded','payment_issue'].includes(body?.detail?.status??'')||body?.detail?.type==='payment_required')return billingError('elevenlabs');
  }
  return new ServiceError('voice_unavailable',502);
}
import {executionSettings} from './settings.js';
import type {VaultSecrets} from './integrations/vault.js';

/**
 * Voice of the Sophia through ElevenLabs. The API key stays here: the desktop receives only a single-use token for the
 * realtime transcription and the synthesized audio, never the key.
 */
export class Voice {
 constructor(private readonly vault:Pick<VaultSecrets,'elevenLabs'>,private readonly request:typeof fetch=fetch){}

 /** Single-use token for one realtime transcription session (expires in 15 minutes, closes the session at the limit). */
 async transcriptionToken(){
  const settings=executionSettings.voice;
  const response=await this.request(`${settings.apiUrl}/v1/single-use-token/realtime_scribe?max_session_duration_seconds=${settings.sessionSeconds}`,{
   method:'POST',headers:{'xi-api-key':await this.vault.elevenLabs()},signal:AbortSignal.timeout(15000),
  }).catch(()=>null);
  if(!response?.ok)throw await voiceFailure(response);
  const body=await response.json().catch(()=>null) as {token?:unknown}|null;
  if(typeof body?.token!=='string'||!body.token)throw new ServiceError('voice_unavailable',502);
  return {token:body.token,model:settings.transcriptionModel,language:settings.language,sampleRate:settings.sampleRate,url:settings.realtimeUrl};
 }

 /** Speech of a short text with the chosen voice, streamed as MP3 while ElevenLabs produces it. */
 /** `previous` and `next` are the neighbouring parts, so the intonation flows across parts instead of restarting. */
 /** `expressive` uses the most expressive model (Eleven v3, no streaming nor neighbours): the spoken replies and the kept short phrases. */
 async speech(text:string,voiceName?:string,context:{previous?:string;next?:string;expressive?:boolean}={}){
  const settings=executionSettings.voice;
  const content=text.trim();
  if(!content||content.length>settings.maxSpeechCharacters)throw new ServiceError('invalid_request',400);
  const voiceId=settings.voices[(voiceName??settings.defaultVoice) as keyof typeof settings.voices];
  if(!voiceId)throw new ServiceError('invalid_request',400);
  const expressive=context.expressive===true&&content.length<=settings.expressiveMaxCharacters;
  const response=await this.request(`${settings.apiUrl}/v1/text-to-speech/${voiceId}${expressive?'':'/stream'}?output_format=${settings.outputFormat}`,{
   method:'POST',headers:{'xi-api-key':await this.vault.elevenLabs(),'content-type':'application/json'},
   body:JSON.stringify({text:content,seed:settings.seed,model_id:expressive?settings.expressiveModel:settings.speechModel,language_code:settings.language,voice_settings:expressive?settings.expressiveSettings:settings.speechSettings,
    ...(!expressive&&context.previous?.trim()?{previous_text:context.previous.trim().slice(-1000)}:{}),...(!expressive&&context.next?.trim()?{next_text:context.next.trim().slice(0,1000)}:{})}),signal:AbortSignal.timeout(60000),
  }).catch(()=>null);
  if(!response?.ok||!response.body){
   // Only the status (such as 429 for too many requests at once): no text or key reaches the log.
   console.warn(JSON.stringify({event:'voice.speech_failed',status:response?.status??null,expressive}));
   throw await voiceFailure(response);
  }
  return Readable.fromWeb(response.body as unknown as WebReadableStream<Uint8Array>);
 }
}
