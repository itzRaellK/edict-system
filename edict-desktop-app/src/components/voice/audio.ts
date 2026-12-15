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

export interface SpeechPlayback {done:Promise<void>;readonly played?:boolean;stop():void}
type AudioLevelSource = () => number;

/** Plays the parts in order and requests the next part, with its neighbours, while the current one plays. */
export function playSpeech(parts:string[],fetchAudio:(text:string,previous?:string,next?:string)=>Promise<Uint8Array|null>,
 onAudible?:(source:AudioLevelSource|null)=>void):SpeechPlayback{
 const context=new AudioContext();let stopped=false,current:AudioBufferSourceNode|null=null,completed=0;
 // Every phrase at the same level: each is brought to a common peak, and a gentle compressor keeps peaks from clipping.
 const compressor=context.createDynamicsCompressor();
 compressor.threshold.value=-12;compressor.knee.value=8;compressor.ratio.value=4;compressor.attack.value=0.003;compressor.release.value=0.25;
 const analyser=onAudible?context.createAnalyser():null;
 const samples=new Float32Array(256);
 if(analyser){
  analyser.fftSize=samples.length;
  compressor.connect(analyser);
  analyser.connect(context.destination);
 }else compressor.connect(context.destination);
 const readLevel=()=>{
  if(!analyser)return 0;
  analyser.getFloatTimeDomainData(samples);
  let energy=0;
  for(const sample of samples)energy+=sample*sample;
  return Math.min(1,Math.sqrt(energy/samples.length)*5);
 };
 const updateAudible=()=>onAudible?.(current&&!stopped&&context.state==='running'?readLevel:null);
 if(onAudible)context.addEventListener('statechange',updateAudible);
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
   await new Promise<void>(resolve=>{
    const source=context.createBufferSource();
    current=source;source.buffer=buffer;source.connect(level);
    source.onended=()=>{current=null;source.disconnect();level.disconnect();updateAudible();resolve();};
    source.start();updateAudible();
   });
   if(!stopped)completed++;
  }
 })().finally(()=>{context.removeEventListener('statechange',updateAudible);onAudible?.(null);void context.close();});
 return {done,get played(){return !stopped&&completed===parts.length;},stop(){stopped=true;updateAudible();try{current?.stop();}catch{ /* Already ended. */ }}};
}
