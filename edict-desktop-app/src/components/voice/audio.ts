/**
 * Audio of the voice conversation: the microphone as 16-bit mono PCM at 16 kHz (what the realtime transcription
 * expects) and the playback of the Sophia's speech, part by part, fetching the next part while one is playing.
 */
export const VOICE_SAMPLE_RATE=16000;
export {speechParts,speechText} from '../../../shared/voice-text';

export interface Microphone {stop():void}
/** Starts the microphone with echo cancellation; each chunk (about 128 ms) goes to `onChunk`. */
export async function startMicrophone(onChunk:(chunk:ArrayBuffer)=>void):Promise<Microphone>{
 const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
 const context=new AudioContext({sampleRate:VOICE_SAMPLE_RATE});
 const source=context.createMediaStreamSource(stream);
 // ScriptProcessor keeps everything inside the page (no worklet file to load under the CSP); 2048 samples ≈ 128 ms.
 const processor=context.createScriptProcessor(2048,1,1),silent=context.createGain();
 silent.gain.value=0;
 processor.onaudioprocess=event=>{
  const input=event.inputBuffer.getChannelData(0),pcm=new Int16Array(input.length);
  for(let index=0;index<input.length;index++){const sample=Math.max(-1,Math.min(1,input[index]!));pcm[index]=sample<0?sample*0x8000:sample*0x7fff;}
  onChunk(pcm.buffer);
 };
 source.connect(processor);processor.connect(silent);silent.connect(context.destination);
 return {stop(){processor.onaudioprocess=null;source.disconnect();processor.disconnect();stream.getTracks().forEach(track=>track.stop());void context.close();}};
}

export interface SpeechPlayback {done:Promise<void>;stop():void}
/** Plays the parts in order; the audio of the next part is requested while the current one plays. */
/** Each part is requested with its neighbours (`previous`, `next`), so the voice keeps one intonation across parts. */
export function playSpeech(parts:string[],fetchAudio:(text:string,previous?:string,next?:string)=>Promise<Uint8Array|null>):SpeechPlayback{
 const context=new AudioContext();let stopped=false,current:AudioBufferSourceNode|null=null;
 // Every phrase at the same level: each is brought to a common peak, and a gentle compressor keeps peaks from clipping.
 const compressor=context.createDynamicsCompressor();
 compressor.threshold.value=-12;compressor.knee.value=8;compressor.ratio.value=4;compressor.attack.value=0.003;compressor.release.value=0.25;
 compressor.connect(context.destination);
 const done=(async()=>{
  const request=(index:number)=>fetchAudio(parts[index]!,parts[index-1],parts[index+1]);
  let next=parts.length?request(0):null;
  for(let index=0;index<parts.length&&!stopped;index++){
   const bytes=await next;
   next=index+1<parts.length?request(index+1):null;
   if(stopped||!bytes)continue;
   const buffer=await context.decodeAudioData(bytes.slice().buffer).catch(()=>null);
   if(stopped||!buffer)continue;
   let peak=0;
   for(let channel=0;channel<buffer.numberOfChannels;channel++){const data=buffer.getChannelData(channel);for(let index=0;index<data.length;index++){const value=Math.abs(data[index]!);if(value>peak)peak=value;}}
   const level=context.createGain();level.gain.value=peak>0.01?Math.min(2,0.8/peak):1;level.connect(compressor);
   await new Promise<void>(resolve=>{current=context.createBufferSource();current.buffer=buffer;current.connect(level);current.onended=()=>resolve();current.start();});
  }
 })().finally(()=>{void context.close();});
 return {done,stop(){stopped=true;try{current?.stop();}catch{ /* Already ended. */ }}};
}
