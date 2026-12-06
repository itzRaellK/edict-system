/** Voice conversation of the Sophia: events of the realtime transcription and the speech of replies (main process). */
export type VoiceEvent=
 |{type:'ready'}
 |{type:'partial';text:string}
 |{type:'committed';text:string}
 |{type:'error';code:string}
 |{type:'closed'}
 /** An activation phrase was heard; `audio` is the last seconds before it (16 kHz PCM), for the transcription. */
 |{type:'wake';audio:ArrayBuffer[]}
 |{type:'wake-error';code:string}
 /** Download of the local activation model, the first time the activation is turned on. */
 |{type:'model';phase:'start'|'progress'|'done'|'failed';received?:number;total:number};
export type VoiceResult<T>={ok:true;data:T}|{ok:false;code:string};
export interface VoiceBridge {
 /** Opens a realtime transcription session (single-use token from the backend; the API key never reaches the page). */
 start():Promise<VoiceResult<null>>;
 stop():Promise<void>;
 /** 16-bit mono PCM at 16 kHz from the microphone. */
 audio(chunk:ArrayBuffer):void;
 /** MP3 audio of one part of a reply. */
 speak(input:{text:string;voice?:string;previous?:string;next?:string}):Promise<VoiceResult<Uint8Array>>;
 onEvent(callback:(event:VoiceEvent)=>void):()=>void;
 /** Starts the local activation by voice, in an isolated window of the main process. */
 wakeStart():Promise<VoiceResult<null>>;
 /** Stops listening for the activation; `release` also frees the local model. */
 wakeStop(release?:boolean):Promise<void>;
}

/**
 * Activation phrases: any of them opens the voice conversation. `grammar` is how the local model knows the words
 * (it spells the name "sofia"); the list can grow without training anything.
 */
export const WAKE_PHRASES:readonly {label:string;grammar:string}[]=[
 {label:'Sophia',grammar:'sofia'},{label:'Ei Sophia',grammar:'ei sofia'},{label:'Oi Sophia',grammar:'oi sofia'},
 {label:'Olá Sophia',grammar:'olá sofia'},{label:'Ô Sophia',grammar:'ô sofia'},{label:'E aí Sophia',grammar:'e aí sofia'},
];
/**
 * The activation phrase at the start of a transcription, removed before the text goes to the Sophia. Accents and case
 * are ignored ("Sofía", "Olá, Sophia"), and the rest of the text keeps its original spelling.
 */
export function withoutWakePhrase(text:string){
 const original=text.normalize('NFC');
 // One plain character per original character, so a match length cuts the original text at the same place.
 const plain=[...original].map(character=>character.normalize('NFD')[0]!.toLowerCase()).join('');
 const match=/^\s*(?:(?:ei|hei|oi|ola|o|e ai|ai|hey|opa)[\s,!.]*)?(?:sophia|sofia)\b[\s,!.?…-]*/.exec(plain);
 return (match?[...original].slice([...match[0]].length).join(''):original).trim();
}
